// /app/features/novelcrafter/hooks/useWritingGoalsAndSprint.test.ts
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useWritingGoalsAndSprint } from "./useWritingGoalsAndSprint";

describe("useWritingGoalsAndSprint (TC-P3-08)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("persists daily/chapter/story goals, records word delta, and runs sprint countdown with WPM summary", () => {
    vi.useFakeTimers();

    const { result, rerender } = renderHook(
      ({ chapterWordCount, storyWordCount }) =>
        useWritingGoalsAndSprint({
          storyId: "story-1",
          chapterId: "ch-1",
          chapterWordCount,
          storyWordCount,
        }),
      { initialProps: { chapterWordCount: 200, storyWordCount: 500 } }
    );

    act(() => {
      result.current.setDailyGoal(1000);
      result.current.setChapterGoal("ch-1", 1500);
      result.current.recordWordsDelta(250);
    });

    expect(result.current.dailyProgress.current).toBe(250);
    expect(result.current.dailyProgress.target).toBe(1000);
    expect(result.current.chapterProgress.target).toBe(1500);

    act(() => {
      result.current.startSprint(15);
    });
    expect(result.current.sprintStatus).toBe("running");

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    rerender({ chapterWordCount: 300, storyWordCount: 600 });
    expect(result.current.sprintSummary.wordsAdded).toBe(100);
    expect(result.current.sprintSummary.wpm).toBe(100);

    act(() => {
      result.current.pauseSprint();
    });
    expect(result.current.sprintStatus).toBe("paused");

    act(() => {
      result.current.resetSprint(25);
    });
    expect(result.current.sprintStatus).toBe("idle");
    expect(result.current.remainingSeconds).toBe(25 * 60);

    vi.useRealTimers();
  });
});
