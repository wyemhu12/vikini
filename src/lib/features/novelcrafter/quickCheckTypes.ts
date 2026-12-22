// /lib/features/novelcrafter/quickCheckTypes.ts
// Request/response contracts and pure readiness calculation for Novelcrafter Quick Check.

import { z } from "zod";
import { MODEL_IDS } from "@/lib/utils/constants";
import { MAX_CHAPTER_PROSE_CHARS, StoryBibleSchema } from "./types";

export const MIN_QUICK_CHECK_PROSE_CHARS = 50 as const;
export const QUICK_CHECK_MAX_SCORE = 3 as const;

export const QUICK_CHECK_INHERIT_MODEL_VALUE = "inherit" as const;
export const QUICK_CHECK_DECISIONS_MODEL_ID = MODEL_IDS.GEMINI_DECISION_1;
export const QUICK_CHECK_MAX_CHAPTERS_DECISIONS = 20 as const;
export const QUICK_CHECK_MAX_CHAPTERS_LLM = 10 as const;

export type QuickCheckEvaluationMode = "decisions" | "llm";
export type QuickCheckScopeMode = "current" | "range" | "all";

export const ChapterQuickCheckRequestSchema = z.object({
  conversationId: z.string().uuid("Invalid conversationId"),
  chapterId: z.string().min(1).max(120),
  chapterTitle: z.string().max(240).default(""),
  chapterContent: z
    .string()
    .max(
      MAX_CHAPTER_PROSE_CHARS,
      `Chapter content exceeds ${MAX_CHAPTER_PROSE_CHARS} character limit`
    )
    .refine((val) => val.trim().length >= MIN_QUICK_CHECK_PROSE_CHARS, {
      message: `Chapter content must contain at least ${MIN_QUICK_CHECK_PROSE_CHARS} non-whitespace characters`,
    }),
  storyBible: StoryBibleSchema,
  model: z.string().trim().min(1).max(100).optional(),
});

export type ChapterQuickCheckRequest = z.infer<typeof ChapterQuickCheckRequestSchema>;

export interface QuickCheckNoulItem {
  type: "noul";
  probability: number; // 0..1
  confidence: number; // 0..1
  skipped?: boolean;
}

export interface QuickCheckScoreItem {
  type: "score";
  score: number; // 0..3
  maxScore: 3;
  confidence: number; // 0..1
}

export type QuickCheckOverallReadiness = "ready" | "needs_polish" | "needs_revision";

export interface ChapterQuickCheckChecks {
  codexConsistency: QuickCheckNoulItem;
  povConsistency: QuickCheckNoulItem;
  settingContinuity: QuickCheckNoulItem;
  pacingTension: QuickCheckScoreItem;
  dialogueClarity: QuickCheckScoreItem;
  editReadiness: QuickCheckScoreItem;
}

export interface ChapterQuickCheckResult {
  overallReadiness: QuickCheckOverallReadiness;
  hasStoryBible: boolean;
  latencyMs: number;
  evaluatedAt: number;
  model: string;
  routedModel?: string;
  evaluationMode: QuickCheckEvaluationMode;
  checks: ChapterQuickCheckChecks;
}

export const NOUL_PASS_THRESHOLD = 0.65 as const;
export const LOW_CONFIDENCE_THRESHOLD = 0.65 as const;

/**
 * Computes overall chapter readiness from the 6 calibrated decision signals.
 */
export function computeOverallReadiness(
  checks: ChapterQuickCheckChecks
): QuickCheckOverallReadiness {
  const activeNoulChecks = [
    checks.codexConsistency,
    checks.povConsistency,
    checks.settingContinuity,
  ].filter((c) => !c.skipped);

  const severeConsistencyIssue = activeNoulChecks.some(
    (c) => c.probability < 0.45 && c.confidence >= LOW_CONFIDENCE_THRESHOLD
  );
  const mildConsistencyIssue = activeNoulChecks.some((c) => c.probability < NOUL_PASS_THRESHOLD);

  const avgScore =
    (checks.pacingTension.score + checks.dialogueClarity.score + checks.editReadiness.score) / 3;

  if (severeConsistencyIssue || checks.editReadiness.score < 1.2 || avgScore < 1.3) {
    return "needs_revision";
  }
  if (mildConsistencyIssue || checks.editReadiness.score < 2.1 || avgScore < 2.1) {
    return "needs_polish";
  }
  return "ready";
}
