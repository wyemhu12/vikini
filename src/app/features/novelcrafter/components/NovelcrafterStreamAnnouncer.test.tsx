import React from "react";
import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useNovelcrafterStreamStore } from "@/lib/features/novelcrafter/novelcrafterStreamStore";
import { NovelcrafterStreamAnnouncer } from "./NovelcrafterStreamAnnouncer";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "en",
    setLanguage: vi.fn(),
    t: (key: string) => {
      const dict: Record<string, string> = {
        a11yStreamSent: "Prompt sent.",
        a11yStreamThinking: "AI is thinking.",
        a11yStreamResponding: "AI is responding.",
        a11yStreamCompleted: "Response completed.",
        a11yStreamStopped: "Response stopped.",
        a11yStreamError: "Response failed.",
      };
      return dict[key] ?? key;
    },
    langs: ["vi", "en"] as const,
  }),
}));

describe("NovelcrafterStreamAnnouncer (D6-F01)", () => {
  beforeEach(() => {
    useNovelcrafterStreamStore.getState().resetStreamStore();
  });

  it("announces sent, thinking, responding, and completed milestones without token churn", () => {
    render(<NovelcrafterStreamAnnouncer />);
    const region = screen.getByTestId("novelcrafter-stream-announcer");
    expect(region).toHaveAttribute("role", "status");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveAttribute("aria-atomic", "true");
    expect(region).toHaveClass("sr-only");
    expect(region).toHaveTextContent("");

    act(() => {
      useNovelcrafterStreamStore.getState().beginStreamRun("run-1", {
        feature: "write",
        model: "gemini-3.8-flash",
        gemName: null,
        personaName: null,
      });
    });
    expect(region).toHaveTextContent("Prompt sent.");

    act(() => {
      useNovelcrafterStreamStore.getState().flushStreamSnapshot("run-1", "", "Thinking step");
    });
    expect(region).toHaveTextContent("AI is thinking.");

    act(() => {
      useNovelcrafterStreamStore.getState().flushStreamSnapshot("run-1", "First", "Thinking step");
    });
    expect(region).toHaveTextContent("AI is responding.");

    for (let i = 0; i < 50; i += 1) {
      act(() => {
        useNovelcrafterStreamStore
          .getState()
          .flushStreamSnapshot("run-1", `First chunk-${i}`, "Thinking step");
      });
      expect(region).toHaveTextContent("AI is responding.");
    }

    act(() => {
      useNovelcrafterStreamStore.getState().finishStreamRun("run-1", "completed");
    });
    expect(region).toHaveTextContent("Response completed.");

    act(() => {
      useNovelcrafterStreamStore.getState().resetStreamStore();
    });
    expect(region).toHaveTextContent("");
  });

  it("announces stopped and error run outcomes distinctly", () => {
    render(<NovelcrafterStreamAnnouncer />);
    const region = screen.getByTestId("novelcrafter-stream-announcer");

    act(() => {
      useNovelcrafterStreamStore.getState().beginStreamRun("run-2", {
        feature: "write",
        model: "gemini-3.8-flash",
        gemName: null,
        personaName: null,
      });
      useNovelcrafterStreamStore.getState().finishStreamRun("run-2", "stopped");
    });
    expect(region).toHaveTextContent("Response stopped.");

    act(() => {
      useNovelcrafterStreamStore.getState().beginStreamRun("run-3", {
        feature: "write",
        model: "gemini-3.8-flash",
        gemName: null,
        personaName: null,
      });
      useNovelcrafterStreamStore.getState().finishStreamRun("run-3", "error");
    });
    expect(region).toHaveTextContent("Response failed.");
  });
});
