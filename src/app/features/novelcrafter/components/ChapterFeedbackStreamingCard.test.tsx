// /app/features/novelcrafter/components/ChapterFeedbackStreamingCard.test.tsx
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useNovelcrafterStreamStore } from "@/lib/features/novelcrafter/novelcrafterStreamStore";
import { ChapterFeedbackStreamingCard } from "./ChapterFeedbackStreamingCard";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => key,
    langs: ["vi", "en"] as const,
  }),
}));

describe("ChapterFeedbackStreamingCard", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    vi.setSystemTime(new Date("2026-12-22T10:00:00.000Z"));
    useNovelcrafterStreamStore.getState().resetStreamStore();
  });

  afterEach(() => {
    useNovelcrafterStreamStore.getState().resetStreamStore();
    vi.useRealTimers();
  });

  it("renders null when idle, running non-feedback streams, or running cross_chapter feedback", () => {
    const { rerender } = render(<ChapterFeedbackStreamingCard />);
    expect(screen.queryByTestId("feedback-streaming-card")).toBeNull();

    act(() => {
      useNovelcrafterStreamStore.getState().beginStreamRun("r-write", {
        feature: "write",
        model: "gemini-2.5-flash",
        gemName: null,
        personaName: null,
      });
    });
    rerender(<ChapterFeedbackStreamingCard />);
    expect(screen.queryByTestId("feedback-streaming-card")).toBeNull();

    act(() => {
      useNovelcrafterStreamStore.getState().beginStreamRun("r-cross", {
        feature: "feedback",
        feedbackMode: "cross_chapter",
        model: "gemini-2.5-flash",
        gemName: null,
        personaName: null,
      });
    });
    rerender(<ChapterFeedbackStreamingCard />);
    expect(screen.queryByTestId("feedback-streaming-card")).toBeNull();
  });

  it("tracks all streaming phases, elapsed timer, thinking disclosure, XML-free preview, and Stop callback", () => {
    const onStopStream = vi.fn();
    act(() => {
      useNovelcrafterStreamStore.getState().beginStreamRun("r-fb", {
        feature: "feedback",
        feedbackMode: "developmental",
        subLabel: "Feedback · Developmental",
        model: "gemini-2.5-pro",
        gemName: "Editor Gem",
        personaName: null,
        startedAtMs: Date.now(),
      });
    });

    render(<ChapterFeedbackStreamingCard onStopStream={onStopStream} />);

    // Phase 1: Connecting
    expect(screen.getByTestId("feedback-streaming-card")).toBeInTheDocument();
    expect(screen.getByText("Feedback · Developmental")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("novelcrafterFeedbackStreamConnecting");
    expect(screen.getByTestId("feedback-stream-elapsed")).toHaveTextContent("0:00");

    // Advance elapsed timer by 65s -> 1:05
    act(() => {
      vi.advanceTimersByTime(65_000);
    });
    expect(screen.getByTestId("feedback-stream-elapsed")).toHaveTextContent("1:05");

    // Phase 2: Thinking
    act(() => {
      useNovelcrafterStreamStore
        .getState()
        .flushStreamSnapshot("r-fb", "", "Đang rà soát mạch truyện chương 1.");
    });
    expect(screen.getByRole("status")).toHaveTextContent("novelcrafterFeedbackStreamThinking");
    expect(screen.getByText("Đang rà soát mạch truyện chương 1.")).toBeInTheDocument();

    // Phase 3: Drafting item #1 with clean XML-free preview
    act(() => {
      useNovelcrafterStreamStore
        .getState()
        .flushStreamSnapshot(
          "r-fb",
          "<feedback_item><category>pacing</category><comment>Mở đầu hơi chậm</com",
          "Đang rà soát mạch truyện chương 1."
        );
    });
    expect(screen.getByRole("status")).toHaveTextContent("novelcrafterFeedbackStreamDraftingFirst");
    const preview = screen.getByTestId("feedback-in-flight-preview");
    expect(preview).toHaveTextContent("PACING");
    expect(preview).toHaveTextContent("Mở đầu hơi chậm");
    expect(preview.textContent).not.toContain("<");

    // Phase 4: Completed 1 item, waiting for next
    const oneDone =
      "<feedback_item><category>PACING</category><quote>A</quote><comment>C1</comment><suggestion>S1</suggestion></feedback_item>";
    act(() => {
      useNovelcrafterStreamStore.getState().flushStreamSnapshot("r-fb", oneDone, "");
    });
    expect(screen.getByRole("status")).toHaveTextContent("novelcrafterFeedbackStreamFoundSoFar");

    // Phase 5: Completed 1 item and drafting item #2
    act(() => {
      useNovelcrafterStreamStore
        .getState()
        .flushStreamSnapshot(
          "r-fb",
          `${oneDone}<feedback_item><category>DIALOGUE</category><comment>Câu thoại còn cứng`,
          ""
        );
    });
    expect(screen.getByRole("status")).toHaveTextContent("novelcrafterFeedbackStreamWritingNext");

    // Phase 6: Finalizing NO_ISSUES
    act(() => {
      useNovelcrafterStreamStore
        .getState()
        .flushStreamSnapshot("r-fb", "<feedback_ok>Chương mạch lạc", "");
    });
    expect(screen.getByRole("status")).toHaveTextContent("novelcrafterFeedbackStreamCheckingOk");

    // Phase 7: Generic non-XML character progress
    act(() => {
      useNovelcrafterStreamStore
        .getState()
        .flushStreamSnapshot("r-fb", "Đang soạn đoạn nhận xét", "");
    });
    expect(screen.getByRole("status")).toHaveTextContent("novelcrafterFeedbackStreamWritingChars");

    // Stop button triggers callback
    fireEvent.click(screen.getByRole("button", { name: "stopBtn" }));
    expect(onStopStream).toHaveBeenCalledTimes(1);
  });
});
