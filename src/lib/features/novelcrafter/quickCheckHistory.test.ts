// /lib/features/novelcrafter/quickCheckHistory.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChapterQuickCheckResult } from "./quickCheckTypes";
import {
  buildQuickCheckHistoryRecord,
  getLatestQuickCheckForChapter,
  loadQuickCheckHistory,
  MAX_QUICK_CHECK_HISTORY,
  saveQuickCheckHistoryEntry,
} from "./quickCheckHistory";

const SAMPLE_RESULT: ChapterQuickCheckResult = {
  overallReadiness: "needs_polish",
  hasStoryBible: true,
  latencyMs: 180,
  evaluatedAt: 1000,
  model: "gemini-decision-1",
  evaluationMode: "decisions",
  checks: {
    codexConsistency: { type: "noul", probability: 0.9, confidence: 0.85, skipped: false },
    povConsistency: { type: "noul", probability: 0.8, confidence: 0.8, skipped: false },
    settingContinuity: { type: "noul", probability: 0.4, confidence: 0.75, skipped: false },
    pacingTension: { type: "score", score: 2, maxScore: 3, confidence: 0.8 },
    dialogueClarity: { type: "score", score: 3, maxScore: 3, confidence: 0.9 },
    editReadiness: { type: "score", score: 2, maxScore: 3, confidence: 0.7 },
  },
};

describe("quickCheckHistory", () => {
  const store = new Map<string, string>();

  beforeEach(() => {
    store.clear();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("saves newest-first capped at MAX_QUICK_CHECK_HISTORY and retrieves latest by chapter", () => {
    for (let i = 0; i < MAX_QUICK_CHECK_HISTORY + 3; i += 1) {
      const rec = buildQuickCheckHistoryRecord({
        chapterId: `ch-${i}`,
        chapterTitle: `Chapter ${i}`,
        modelLabel: "Gemini Decisions",
        result: SAMPLE_RESULT,
        nowMs: 1000 + i,
      });
      saveQuickCheckHistoryEntry("story-1", rec);
    }

    const loaded = loadQuickCheckHistory("story-1");
    expect(loaded).toHaveLength(MAX_QUICK_CHECK_HISTORY);
    expect(loaded[0].chapterId).toBe(`ch-${MAX_QUICK_CHECK_HISTORY + 2}`);
    expect(loaded[0].passCount).toBe(2);
    expect(loaded[0].avgScore).toBe(2.3);

    const hit = getLatestQuickCheckForChapter("story-1", `ch-${MAX_QUICK_CHECK_HISTORY + 2}`);
    expect(hit?.chapterTitle).toBe(`Chapter ${MAX_QUICK_CHECK_HISTORY + 2}`);
    expect(getLatestQuickCheckForChapter("story-1", "ch-0")).toBeNull();
  });
});
