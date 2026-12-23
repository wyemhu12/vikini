// /app/features/novelcrafter/components/BeatProgressStrip.test.tsx
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import BeatProgressStrip from "./BeatProgressStrip";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    t: (k: string) => k,
  }),
}));

describe("BeatProgressStrip", () => {
  it("renders beat pills, progress actions, and triggers draft next / auto draft all", () => {
    const onDraftBeat = vi.fn();
    const onDraftAll = vi.fn();
    const onToggleAutoSum = vi.fn();
    render(
      <BeatProgressStrip
        beats={["Beat 1", "Beat 2", "Beat 3"]}
        wordCount={1200}
        targetChapterWords={3000}
        completedCountOverride={1}
        activeBeatIndex={null}
        isRunning={false}
        isAutoSummarizing={false}
        autoSummarize={true}
        onToggleAutoSummarize={onToggleAutoSum}
        onDraftBeat={onDraftBeat}
        onDraftAllRemaining={onDraftAll}
        onStop={vi.fn()}
        onOpenBeats={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /ncBeatDraftNextBtn/i }));
    expect(onDraftBeat).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByRole("button", { name: /ncBeatAutoDraftAllBtn/i }));
    expect(onDraftAll).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByRole("button", { name: /ncBeatAutoSummarizeToggle/i }));
    expect(onToggleAutoSum).toHaveBeenCalledTimes(1);
  });

  it("shows Create Beats CTA when empty and Pause button when running", () => {
    const onOpenBeats = vi.fn();
    const onStop = vi.fn();
    const { rerender } = render(
      <BeatProgressStrip
        beats={[]}
        wordCount={0}
        targetChapterWords={3500}
        activeBeatIndex={null}
        isRunning={false}
        isAutoSummarizing={false}
        autoSummarize={true}
        onToggleAutoSummarize={vi.fn()}
        onDraftBeat={vi.fn()}
        onDraftAllRemaining={vi.fn()}
        onStop={onStop}
        onOpenBeats={onOpenBeats}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /ncBeatCreateFirstBtn/i }));
    expect(onOpenBeats).toHaveBeenCalledTimes(1);

    rerender(
      <BeatProgressStrip
        beats={["Beat 1", "Beat 2"]}
        wordCount={500}
        targetChapterWords={3500}
        activeBeatIndex={0}
        isRunning={true}
        isAutoSummarizing={false}
        autoSummarize={true}
        onToggleAutoSummarize={vi.fn()}
        onDraftBeat={vi.fn()}
        onDraftAllRemaining={vi.fn()}
        onStop={onStop}
        onOpenBeats={onOpenBeats}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /ncBeatPauseBtn/i }));
    expect(onStop).toHaveBeenCalledTimes(1);
  });
});
