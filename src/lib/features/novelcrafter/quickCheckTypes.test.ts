import { describe, it, expect } from "vitest";
import { createDefaultStoryState, MAX_CHAPTER_PROSE_CHARS } from "./types";
import {
  ChapterQuickCheckRequestSchema,
  QUICK_CHECK_DECISIONS_MODEL_ID,
  QUICK_CHECK_INHERIT_MODEL_VALUE,
  QUICK_CHECK_MAX_CHAPTERS_DECISIONS,
  QUICK_CHECK_MAX_CHAPTERS_LLM,
  computeOverallReadiness,
  type ChapterQuickCheckChecks,
} from "./quickCheckTypes";

function makeValidRequest(overrides: Record<string, unknown> = {}) {
  return {
    conversationId: "550e8400-e29b-41d4-a716-446655440000",
    chapterId: "ch-1",
    chapterTitle: "Chapter 1",
    chapterContent: "A".repeat(80),
    storyBible: createDefaultStoryState().storyBible,
    ...overrides,
  };
}

function makeChecks(overrides: Partial<ChapterQuickCheckChecks> = {}): ChapterQuickCheckChecks {
  return {
    codexConsistency: { type: "noul", probability: 0.9, confidence: 0.9 },
    povConsistency: { type: "noul", probability: 0.88, confidence: 0.88 },
    settingContinuity: { type: "noul", probability: 0.85, confidence: 0.85 },
    pacingTension: { type: "score", score: 2.5, maxScore: 3, confidence: 0.8 },
    dialogueClarity: { type: "score", score: 2.4, maxScore: 3, confidence: 0.8 },
    editReadiness: { type: "score", score: 2.6, maxScore: 3, confidence: 0.85 },
    ...overrides,
  };
}

describe("quickCheckTypes", () => {
  it("validates valid chapter content up to MAX_CHAPTER_PROSE_CHARS and rejects < 50 trimmed chars or > MAX_CHAPTER_PROSE_CHARS (NP-08)", () => {
    expect(ChapterQuickCheckRequestSchema.safeParse(makeValidRequest()).success).toBe(true);
    expect(
      ChapterQuickCheckRequestSchema.safeParse(
        makeValidRequest({ chapterContent: "x".repeat(MAX_CHAPTER_PROSE_CHARS) })
      ).success
    ).toBe(true);

    expect(
      ChapterQuickCheckRequestSchema.safeParse(makeValidRequest({ chapterContent: "   short   " }))
        .success
    ).toBe(false);
    expect(
      ChapterQuickCheckRequestSchema.safeParse(
        makeValidRequest({ chapterContent: "x".repeat(MAX_CHAPTER_PROSE_CHARS + 1) })
      ).success
    ).toBe(false);
    expect(
      ChapterQuickCheckRequestSchema.safeParse(makeValidRequest({ conversationId: "not-a-uuid" }))
        .success
    ).toBe(false);
  });

  it("computes ready, needs_polish, and needs_revision accurately and ignores skipped codex check", () => {
    expect(computeOverallReadiness(makeChecks())).toBe("ready");

    // Skipped codexConsistency with low dummy probability should not penalize readiness
    expect(
      computeOverallReadiness(
        makeChecks({
          codexConsistency: { type: "noul", probability: 0, confidence: 1, skipped: true },
        })
      )
    ).toBe("ready");

    // Mild consistency or mid score -> needs_polish
    expect(
      computeOverallReadiness(
        makeChecks({
          povConsistency: { type: "noul", probability: 0.55, confidence: 0.7 },
        })
      )
    ).toBe("needs_polish");

    // Severe confident consistency break -> needs_revision
    expect(
      computeOverallReadiness(
        makeChecks({
          settingContinuity: { type: "noul", probability: 0.25, confidence: 0.85 },
        })
      )
    ).toBe("needs_revision");

    // Very low edit readiness -> needs_revision
    expect(
      computeOverallReadiness(
        makeChecks({
          editReadiness: { type: "score", score: 1.0, maxScore: 3, confidence: 0.8 },
        })
      )
    ).toBe("needs_revision");
  });

  it("trims optional model, rejects whitespace-only model, and exports cap constants", () => {
    expect(QUICK_CHECK_INHERIT_MODEL_VALUE).toBe("inherit");
    expect(QUICK_CHECK_DECISIONS_MODEL_ID).toBe("gemini-decision-1");
    expect(QUICK_CHECK_MAX_CHAPTERS_DECISIONS).toBe(20);
    expect(QUICK_CHECK_MAX_CHAPTERS_LLM).toBe(10);

    const parsedTrimmed = ChapterQuickCheckRequestSchema.safeParse(
      makeValidRequest({ model: "  gemini-decision-1  " })
    );
    expect(parsedTrimmed.success).toBe(true);
    if (parsedTrimmed.success) {
      expect(parsedTrimmed.data.model).toBe("gemini-decision-1");
    }

    expect(
      ChapterQuickCheckRequestSchema.safeParse(makeValidRequest({ model: "   " })).success
    ).toBe(false);
    expect(
      ChapterQuickCheckRequestSchema.safeParse(makeValidRequest({ model: "x".repeat(101) })).success
    ).toBe(false);
  });
});
