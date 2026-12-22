// /lib/features/novelcrafter/quickCheckScope.ts
// Pure helpers for Quick Check model resolution, multi-chapter scope planning, and LLM JSON validation/clamping.

import { z } from "zod";
import { isModelAllowedById } from "@/lib/core/modelAccess";
import { coerceStoredModel, isSelectableModelId } from "@/lib/core/modelRegistry";
import {
  MIN_QUICK_CHECK_PROSE_CHARS,
  QUICK_CHECK_DECISIONS_MODEL_ID,
  QUICK_CHECK_INHERIT_MODEL_VALUE,
  QUICK_CHECK_MAX_CHAPTERS_DECISIONS,
  QUICK_CHECK_MAX_CHAPTERS_LLM,
  QUICK_CHECK_MAX_SCORE,
  type ChapterQuickCheckChecks,
  type QuickCheckEvaluationMode,
  type QuickCheckScopeMode,
} from "./quickCheckTypes";
import type { NovelcrafterChapter } from "./types";

export interface ResolvedQuickCheckModel {
  selection: string;
  effectiveModelId: string;
  evaluationMode: QuickCheckEvaluationMode;
  maxChapters: number;
}

export interface QuickCheckChapterTarget {
  chapterId: string;
  chapterIndex: number; // 1-based
  chapterTitle: string;
  isShort: boolean;
}

export interface QuickCheckScopePlan {
  targets: QuickCheckChapterTarget[];
  runnableCount: number;
  skippedShortCount: number;
  totalInScope: number;
  maxChapters: number;
  exceedsCap: boolean;
  canRun: boolean;
}

export function getQuickCheckMaxChapters(evaluationMode: QuickCheckEvaluationMode): number {
  return evaluationMode === "decisions"
    ? QUICK_CHECK_MAX_CHAPTERS_DECISIONS
    : QUICK_CHECK_MAX_CHAPTERS_LLM;
}

export function resolveQuickCheckModelSelection(params: {
  selection: string;
  masterSelectedModel: string;
  allowedModelIds?: ReadonlySet<string>;
}): ResolvedQuickCheckModel {
  const rawSelection = params.selection.trim() || QUICK_CHECK_INHERIT_MODEL_VALUE;

  if (rawSelection === QUICK_CHECK_DECISIONS_MODEL_ID) {
    return {
      selection: QUICK_CHECK_DECISIONS_MODEL_ID,
      effectiveModelId: QUICK_CHECK_DECISIONS_MODEL_ID,
      evaluationMode: "decisions",
      maxChapters: QUICK_CHECK_MAX_CHAPTERS_DECISIONS,
    };
  }

  if (rawSelection !== QUICK_CHECK_INHERIT_MODEL_VALUE) {
    const coerced = coerceStoredModel(rawSelection);
    if (
      isSelectableModelId(coerced) &&
      (!params.allowedModelIds || isModelAllowedById(coerced, params.allowedModelIds))
    ) {
      return {
        selection: coerced,
        effectiveModelId: coerced,
        evaluationMode: "llm",
        maxChapters: QUICK_CHECK_MAX_CHAPTERS_LLM,
      };
    }
  }

  const fallbackMaster = coerceStoredModel(params.masterSelectedModel);
  const effectiveModelId = isSelectableModelId(fallbackMaster)
    ? fallbackMaster
    : QUICK_CHECK_DECISIONS_MODEL_ID;
  const evaluationMode: QuickCheckEvaluationMode =
    effectiveModelId === QUICK_CHECK_DECISIONS_MODEL_ID ? "decisions" : "llm";

  return {
    selection: QUICK_CHECK_INHERIT_MODEL_VALUE,
    effectiveModelId,
    evaluationMode,
    maxChapters: getQuickCheckMaxChapters(evaluationMode),
  };
}

function clampIndex(value: number, total: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(1, Math.min(total, Math.floor(value)));
}

export function buildQuickCheckScopePlan(params: {
  chapters: readonly Pick<NovelcrafterChapter, "id" | "title" | "content">[];
  activeChapterId: string;
  scope: QuickCheckScopeMode;
  rangeStart: number;
  rangeEnd: number;
  evaluationMode: QuickCheckEvaluationMode;
}): QuickCheckScopePlan {
  const maxChapters = getQuickCheckMaxChapters(params.evaluationMode);
  const totalChapters = params.chapters.length;

  if (totalChapters === 0) {
    return {
      targets: [],
      runnableCount: 0,
      skippedShortCount: 0,
      totalInScope: 0,
      maxChapters,
      exceedsCap: false,
      canRun: false,
    };
  }

  let startIdx = 0;
  let endIdx = totalChapters - 1;

  if (params.scope === "current") {
    const activeIdx = params.chapters.findIndex((c) => c.id === params.activeChapterId);
    const resolvedIdx = activeIdx >= 0 ? activeIdx : 0;
    startIdx = resolvedIdx;
    endIdx = resolvedIdx;
  } else if (params.scope === "range") {
    const clampedA = clampIndex(params.rangeStart, totalChapters);
    const clampedB = clampIndex(params.rangeEnd, totalChapters);
    startIdx = Math.min(clampedA, clampedB) - 1;
    endIdx = Math.max(clampedA, clampedB) - 1;
  }

  const targets: QuickCheckChapterTarget[] = [];
  let runnableCount = 0;
  let skippedShortCount = 0;

  for (let i = startIdx; i <= endIdx; i += 1) {
    const ch = params.chapters[i];
    const isShort = ch.content.trim().length < MIN_QUICK_CHECK_PROSE_CHARS;
    if (isShort) {
      skippedShortCount += 1;
    } else {
      runnableCount += 1;
    }
    targets.push({
      chapterId: ch.id,
      chapterIndex: i + 1,
      chapterTitle: ch.title,
      isShort,
    });
  }

  const totalInScope = targets.length;
  const exceedsCap = params.scope !== "current" && totalInScope > maxChapters;

  return {
    targets,
    runnableCount,
    skippedShortCount,
    totalInScope,
    maxChapters,
    exceedsCap,
    canRun: !exceedsCap && runnableCount > 0,
  };
}

const RawNoulSchema = z.object({
  probability: z.number().finite(),
  confidence: z.number().finite(),
});

const RawScoreSchema = z.object({
  score: z.number().finite(),
  confidence: z.number().finite(),
});

const RawLlmQuickCheckResponseSchema = z.object({
  codexConsistency: RawNoulSchema.optional(),
  povConsistency: RawNoulSchema,
  settingContinuity: RawNoulSchema,
  pacingTension: RawScoreSchema,
  dialogueClarity: RawScoreSchema,
  editReadiness: RawScoreSchema,
});

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function clampUnit(value: number): number {
  return round2(Math.max(0, Math.min(1, value)));
}

function clampScore(value: number): number {
  return round2(Math.max(0, Math.min(QUICK_CHECK_MAX_SCORE, value)));
}

export function parseAndClampLlmQuickCheckChecks(
  rawJson: unknown,
  hasStoryBible: boolean
): ChapterQuickCheckChecks | null {
  const parsed = RawLlmQuickCheckResponseSchema.safeParse(rawJson);
  if (!parsed.success) {
    return null;
  }

  const data = parsed.data;
  if (hasStoryBible && !data.codexConsistency) {
    return null;
  }

  return {
    codexConsistency: hasStoryBible
      ? {
          type: "noul",
          probability: clampUnit(data.codexConsistency!.probability),
          confidence: clampUnit(data.codexConsistency!.confidence),
        }
      : { type: "noul", probability: 1, confidence: 0, skipped: true },
    povConsistency: {
      type: "noul",
      probability: clampUnit(data.povConsistency.probability),
      confidence: clampUnit(data.povConsistency.confidence),
    },
    settingContinuity: {
      type: "noul",
      probability: clampUnit(data.settingContinuity.probability),
      confidence: clampUnit(data.settingContinuity.confidence),
    },
    pacingTension: {
      type: "score",
      score: clampScore(data.pacingTension.score),
      maxScore: QUICK_CHECK_MAX_SCORE,
      confidence: clampUnit(data.pacingTension.confidence),
    },
    dialogueClarity: {
      type: "score",
      score: clampScore(data.dialogueClarity.score),
      maxScore: QUICK_CHECK_MAX_SCORE,
      confidence: clampUnit(data.dialogueClarity.confidence),
    },
    editReadiness: {
      type: "score",
      score: clampScore(data.editReadiness.score),
      maxScore: QUICK_CHECK_MAX_SCORE,
      confidence: clampUnit(data.editReadiness.confidence),
    },
  };
}
