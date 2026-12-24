// /lib/features/novelcrafter/contextBudget.ts
// Model-aware dynamic context window budget tiers and routing max-window resolver.

import {
  coerceStoredModel,
  DEFAULT_MODEL,
  normalizeModelForApi,
  SELECTABLE_MODELS,
} from "@/lib/core/modelRegistry";
import {
  MAX_CHAPTER_CONTEXT_CHARS,
  MAX_PREVIOUS_CHAPTER_TAIL_CHARS,
  MAX_STORY_SO_FAR_CHARS,
  type NovelcrafterRoutingConfig,
  type NovelcrafterStoryFormat,
} from "./types";

export type ContextBudgetTier = "small" | "medium" | "large" | "xl";

export interface DynamicContextBudget {
  tier: ContextBudgetTier;
  contextWindowTokens: number;
  chapterProseChars: number;
  previousChapterTailChars: number;
  storySoFarChars: number;
  crossChapterSummariesChars: number;
  bibleMaxChars: number;
}

const SMALL_TIER_LIMIT = 32_768;
const MEDIUM_TIER_LIMIT = 200_000;
const LARGE_TIER_LIMIT = 600_000;

const TIER_BUDGETS: Record<
  ContextBudgetTier,
  Omit<DynamicContextBudget, "tier" | "contextWindowTokens">
> = {
  small: {
    chapterProseChars: MAX_CHAPTER_CONTEXT_CHARS,
    previousChapterTailChars: MAX_PREVIOUS_CHAPTER_TAIL_CHARS,
    storySoFarChars: MAX_STORY_SO_FAR_CHARS,
    crossChapterSummariesChars: 12_000,
    bibleMaxChars: 16_000,
  },
  medium: {
    chapterProseChars: 24_000,
    previousChapterTailChars: 6_000,
    storySoFarChars: 16_000,
    crossChapterSummariesChars: 36_000,
    bibleMaxChars: 36_000,
  },
  large: {
    chapterProseChars: 48_000,
    previousChapterTailChars: 10_000,
    storySoFarChars: 28_000,
    crossChapterSummariesChars: 64_000,
    bibleMaxChars: 56_000,
  },
  xl: {
    chapterProseChars: 80_000,
    previousChapterTailChars: 12_000,
    storySoFarChars: 36_000,
    crossChapterSummariesChars: 100_000,
    bibleMaxChars: 80_000,
  },
};

export function resolveModelContextWindowTokens(modelId?: string): number {
  const trimmed = typeof modelId === "string" ? modelId.trim() : "";
  const lookupIds = trimmed
    ? [trimmed, normalizeModelForApi(trimmed), coerceStoredModel(trimmed), DEFAULT_MODEL]
    : [DEFAULT_MODEL];

  for (const candidateId of lookupIds) {
    const found = SELECTABLE_MODELS.find((m) => m.id === candidateId);
    if (found && Number.isFinite(found.contextWindow) && found.contextWindow > 0) {
      return found.contextWindow;
    }
  }
  return 131_072;
}

export function resolveBudgetTier(contextWindowTokens: number): ContextBudgetTier {
  if (!Number.isFinite(contextWindowTokens) || contextWindowTokens <= SMALL_TIER_LIMIT) {
    return "small";
  }
  if (contextWindowTokens <= MEDIUM_TIER_LIMIT) return "medium";
  if (contextWindowTokens <= LARGE_TIER_LIMIT) return "large";
  return "xl";
}

const SHORT_STORY_PREVIOUS_CHAPTER_TAIL_BY_TIER: Partial<Record<ContextBudgetTier, number>> = {
  medium: 12_000,
  large: 20_000,
  xl: 28_000,
};

export function computeDynamicContextBudget(
  modelId?: string,
  storyFormat?: NovelcrafterStoryFormat
): DynamicContextBudget {
  const contextWindowTokens = resolveModelContextWindowTokens(modelId);
  const tier = resolveBudgetTier(contextWindowTokens);
  const base = TIER_BUDGETS[tier];
  const isShortStory = storyFormat === "one_shot" || storyFormat === "short_series";
  const boostedTail = isShortStory ? SHORT_STORY_PREVIOUS_CHAPTER_TAIL_BY_TIER[tier] : undefined;
  return {
    tier,
    contextWindowTokens,
    ...base,
    ...(boostedTail !== undefined ? { previousChapterTailChars: boostedTail } : {}),
  };
}

export function resolveMaxStoryContextBudget(
  selectedModel: string,
  routing?: Pick<NovelcrafterRoutingConfig, "featureModels"> | null,
  storyFormat?: NovelcrafterStoryFormat
): DynamicContextBudget {
  const candidates: string[] = [selectedModel];
  if (routing?.featureModels) {
    for (const slotModel of Object.values(routing.featureModels)) {
      if (slotModel && slotModel !== "inherit") {
        candidates.push(slotModel);
      }
    }
  }

  let bestBudget = computeDynamicContextBudget(candidates[0], storyFormat);
  for (let i = 1; i < candidates.length; i += 1) {
    const budget = computeDynamicContextBudget(candidates[i], storyFormat);
    if (budget.contextWindowTokens > bestBudget.contextWindowTokens) {
      bestBudget = budget;
    }
  }
  return bestBudget;
}

export interface BibleDependencyFields {
  braindump?: string;
  genre?: string;
  style?: string;
  styleExemplar?: string;
  synopsis?: string;
  characters?: string;
  worldbuilding?: string;
  outline?: string;
}

export function capBibleDependenciesToBudget<T extends BibleDependencyFields>(
  deps: T,
  bibleMaxChars: number
): T {
  const keys = [
    "characters",
    "worldbuilding",
    "outline",
    "synopsis",
    "braindump",
    "style",
    "styleExemplar",
    "genre",
  ] as const;
  const totalChars = keys.reduce((sum, k) => sum + (deps[k]?.length ?? 0), 0);
  if (totalChars <= bibleMaxChars) return deps;

  const result: T = { ...deps };
  let remainingExcess = totalChars - bibleMaxChars;

  // Drop optional style exemplar completely first rather than slicing mid-sentence
  // or starving plot/character continuity on small-window models.
  if (result.styleExemplar) {
    remainingExcess -= result.styleExemplar.length;
    (result as BibleDependencyFields).styleExemplar = undefined;
  }

  for (const field of [
    "characters",
    "worldbuilding",
    "outline",
    "synopsis",
    "braindump",
  ] as const) {
    if (remainingExcess <= 0) break;
    const text = result[field];
    if (!text) continue;
    const minKeep = Math.min(text.length, 400);
    const reducible = text.length - minKeep;
    if (reducible <= 0) continue;
    const cut = Math.min(reducible, remainingExcess);
    (result as BibleDependencyFields)[field] = text.slice(0, text.length - cut);
    remainingExcess -= cut;
  }
  return result;
}
