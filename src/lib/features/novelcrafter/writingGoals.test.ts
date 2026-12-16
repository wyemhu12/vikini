import { describe, expect, it } from "vitest";
import {
  computeGoalProgress,
  computeSprintSummary,
  createDefaultWritingGoalsSettings,
  MAX_DAILY_GOAL_HISTORY_DAYS,
  recordDailyWordDelta,
  sanitizeWritingGoalsSettings,
} from "./writingGoals";

describe("writingGoals (TC-P3-08)", () => {
  it("tracks daily word delta across edits, prunes to 30 days, and computes goal progress + Sprint WPM", () => {
    let settings = { ...createDefaultWritingGoalsSettings(), dailyGoalWords: 500 };
    settings = recordDailyWordDelta(settings, 120, "2026-12-16");
    expect(settings.dailyProgressByDate["2026-12-16"]).toBe(120);

    const progress = computeGoalProgress(
      settings.dailyProgressByDate["2026-12-16"],
      settings.dailyGoalWords
    );
    expect(progress).toEqual({ current: 120, target: 500, ratio: 0.24, reached: false });

    settings = recordDailyWordDelta(settings, 400, "2026-12-16");
    expect(computeGoalProgress(settings.dailyProgressByDate["2026-12-16"], 500)).toEqual({
      current: 520,
      target: 500,
      ratio: 1,
      reached: true,
    });

    const summary = computeSprintSummary({
      startWords: 200,
      currentWords: 350,
      elapsedSeconds: 300,
    });
    expect(summary).toEqual({ wordsAdded: 150, elapsedMinutes: 5, wpm: 30 });
  });

  it("prunes >30 days and sanitizes corrupted inputs safely", () => {
    expect(sanitizeWritingGoalsSettings(null)).toEqual(createDefaultWritingGoalsSettings());
    let settings = createDefaultWritingGoalsSettings();
    for (let i = 1; i <= 35; i += 1) {
      const day = String(i).padStart(2, "0");
      settings = recordDailyWordDelta(settings, 10, `2026-11-${day}`);
    }
    expect(Object.keys(settings.dailyProgressByDate)).toHaveLength(MAX_DAILY_GOAL_HISTORY_DAYS);
  });
});
