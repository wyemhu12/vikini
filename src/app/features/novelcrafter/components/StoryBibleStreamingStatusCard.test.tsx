// /app/features/novelcrafter/components/StoryBibleStreamingStatusCard.test.tsx
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useNovelcrafterStreamStore } from "@/lib/features/novelcrafter/novelcrafterStreamStore";
import { StoryBibleStreamingStatusCard } from "./StoryBibleStreamingStatusCard";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "en",
    setLanguage: vi.fn(),
    t: (key: string) => key,
    langs: ["vi", "en"] as const,
  }),
}));

describe("StoryBibleStreamingStatusCard", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useNovelcrafterStreamStore.getState().resetStreamStore();
  });

  afterEach(() => {
    vi.useRealTimers();
    useNovelcrafterStreamStore.getState().resetStreamStore();
  });

  it("renders nothing when idle or when another bibleTarget is streaming", () => {
    const { rerender } = render(<StoryBibleStreamingStatusCard target="synopsis" />);
    expect(screen.queryByTestId("bible-streaming-card-synopsis")).toBeNull();

    act(() => {
      useNovelcrafterStreamStore.getState().beginStreamRun("run-outline", {
        feature: "bible",
        bibleTarget: "outline",
        actionMode: "rewrite",
        subLabel: "Rewrite: Outline",
        model: "gemini-2.5-pro",
        gemName: null,
        personaName: null,
      });
    });

    rerender(<StoryBibleStreamingStatusCard target="synopsis" />);
    expect(screen.queryByTestId("bible-streaming-card-synopsis")).toBeNull();
  });

  it("shows connecting -> thinking -> writing phases, elapsed timer, and inline Stop action", () => {
    const onStopStream = vi.fn();
    vi.setSystemTime(new Date("2026-12-23T10:00:00Z"));

    act(() => {
      useNovelcrafterStreamStore.getState().beginStreamRun("run-syn", {
        feature: "bible",
        bibleTarget: "synopsis",
        actionMode: "rewrite",
        subLabel: "Rewrite: Synopsis",
        model: "gemini-2.5-pro",
        gemName: "Editor Gem",
        personaName: null,
        startedAtMs: Date.now(),
      });
    });

    render(<StoryBibleStreamingStatusCard target="synopsis" onStopStream={onStopStream} />);

    expect(screen.getByTestId("bible-streaming-card-synopsis")).toBeInTheDocument();
    expect(screen.getByText("Rewrite: Synopsis")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("novelcrafterBibleStreamConnecting");
    expect(screen.getByTestId("bible-stream-elapsed-synopsis")).toHaveTextContent("0:00");

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByTestId("bible-stream-elapsed-synopsis")).toHaveTextContent("0:03");

    act(() => {
      useNovelcrafterStreamStore
        .getState()
        .flushStreamSnapshot("run-syn", "", "Analyzing chapter 1-6 events...");
    });
    expect(screen.getByRole("status")).toHaveTextContent("novelcrafterBibleStreamThinking");
    expect(screen.getByText("Analyzing chapter 1-6 events...")).toBeInTheDocument();

    act(() => {
      useNovelcrafterStreamStore
        .getState()
        .flushStreamSnapshot("run-syn", "Ben discovers the watch.", "Done planning");
    });
    expect(screen.getByRole("status")).toHaveTextContent("novelcrafterBibleStreamWriting");

    fireEvent.click(screen.getByRole("button", { name: /stopBtn/i }));
    expect(onStopStream).toHaveBeenCalledTimes(1);
  });
});
