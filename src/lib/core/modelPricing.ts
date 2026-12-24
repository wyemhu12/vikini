// /lib/core/modelPricing.ts
// Single Source of Truth for 2026 API pricing, capability derivation, and comparison filters/sorting.

import { MODEL_IDS } from "@/lib/utils/constants";
import type { TranslationKey } from "@/lib/utils/config";
import {
  SELECTABLE_MODELS,
  UI_GROUP_LABELS,
  getModelPdfCapability,
  getSupportedGeminiThinkingLevels,
  isGLMModel,
  isGemini4Model,
  isOpenUncensoredModel,
  isStrataLocalModel,
  isVeniceModel,
  modelSupportsClaudeThinking,
  modelSupportsOpenUncensoredReasoningEffort,
  modelSupportsVision,
  modelSupportsWebSearch,
  type SelectableModel,
} from "@/lib/core/modelRegistry";

export const PRICING_LAST_UPDATED = "2026-12-24" as const;

export type ModelPriceTier = "free" | "budget" | "standard" | "premium";

export type ModelComparisonFilter =
  | "all"
  | "free"
  | "reasoning"
  | "vision"
  | "webSearch"
  | "uncensored";

export type ModelComparisonSort = "default" | "input-asc" | "output-asc" | "context-desc";

export const MODEL_COMPARISON_FILTERS: readonly ModelComparisonFilter[] = [
  "all",
  "free",
  "reasoning",
  "vision",
  "webSearch",
  "uncensored",
] as const;

export const MODEL_COMPARISON_SORTS: readonly ModelComparisonSort[] = [
  "default",
  "input-asc",
  "output-asc",
  "context-desc",
] as const;

export interface ModelLongContextPricing {
  thresholdTokens: number;
  inputPer1M: number;
  outputPer1M: number;
  cacheReadPer1M: number | null;
}

export interface ModelPricingSpec {
  inputPer1M: number;
  outputPer1M: number;
  cacheReadPer1M: number | null;
  longContext?: ModelLongContextPricing;
  isStartingRate?: boolean;
  providerRouteKey: TranslationKey;
  bestForKey: TranslationKey;
  noteKey?: TranslationKey;
}

export interface ModelThinkingCapability {
  mode: "always-on" | "configurable" | "built-in" | "none";
  levels: readonly string[];
  defaultLevel: string | null;
}

export interface ModelComparisonCapabilities {
  thinking: ModelThinkingCapability;
  supportsWebSearch: boolean;
  supportsVision: boolean;
  supportsNativePdf: boolean;
  isUncensored: boolean;
}

export interface ModelComparisonEntry {
  model: SelectableModel;
  pricing: ModelPricingSpec;
  priceTier: ModelPriceTier;
  capabilities: ModelComparisonCapabilities;
  defaultOrder: number;
}

export interface FilterComparisonOptions {
  query: string;
  filter: ModelComparisonFilter;
  sort: ModelComparisonSort;
  isLocalVisible: boolean;
  describe: (entry: ModelComparisonEntry) => string;
}

/**
 * Verified 2026 indicative API pricing (USD per 1M tokens) mapped 1:1 with SELECTABLE_MODELS.
 * Sources: Google AI Studio / Gemini API, Anthropic Claude Docs, OpenUncensored, OpenRouter, Groq Cloud.
 */
export const MODEL_PRICING_MAP: Readonly<Record<string, ModelPricingSpec>> = {
  "gemini-3.5-flash-lite": {
    inputPer1M: 0.3,
    outputPer1M: 2.5,
    cacheReadPer1M: 0.03,
    providerRouteKey: "modelCompareRouteGeminiDirect",
    bestForKey: "modelCompareBestForFlashLite35",
  },
  [MODEL_IDS.GEMINI_4_HYDROGEN]: {
    inputPer1M: 1.5,
    outputPer1M: 7.5,
    cacheReadPer1M: 0.075,
    providerRouteKey: "modelCompareRouteGeminiDirect",
    bestForKey: "modelCompareBestForHydrogen4",
    noteKey: "modelCompareNoteGemini4Cache",
  },
  [MODEL_IDS.GEMINI_4_NEON]: {
    inputPer1M: 3.0,
    outputPer1M: 15.0,
    cacheReadPer1M: 0.15,
    providerRouteKey: "modelCompareRouteGeminiDirect",
    bestForKey: "modelCompareBestForNeon4",
    noteKey: "modelCompareNoteGemini4Cache",
  },
  [MODEL_IDS.CLAUDE_HAIKU_55]: {
    inputPer1M: 0.1,
    outputPer1M: 0.5,
    cacheReadPer1M: 0.01,
    longContext: {
      thresholdTokens: 100_000,
      inputPer1M: 0.5,
      outputPer1M: 2.5,
      cacheReadPer1M: 0.05,
    },
    providerRouteKey: "modelCompareRouteAnthropic",
    bestForKey: "modelCompareBestForClaudeHaiku",
    noteKey: "modelCompareNoteClaudeHaikuTiered",
  },
  [MODEL_IDS.CLAUDE_SONNET_55]: {
    inputPer1M: 2.0,
    outputPer1M: 10.0,
    cacheReadPer1M: 0.1,
    providerRouteKey: "modelCompareRouteAnthropic",
    bestForKey: "modelCompareBestForClaudeSonnet",
  },
  [MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED]: {
    inputPer1M: 0.33,
    outputPer1M: 1.32,
    cacheReadPer1M: 0.015,
    providerRouteKey: "modelCompareRouteOpenUncensored",
    bestForKey: "modelCompareBestForDeepSeekV41Uncensored",
  },
  [MODEL_IDS.KIMI_K31_PRO_UNCENSORED]: {
    inputPer1M: 1.5,
    outputPer1M: 3.0,
    cacheReadPer1M: 0.15,
    isStartingRate: true,
    providerRouteKey: "modelCompareRouteOpenUncensored",
    bestForKey: "modelCompareBestForKimiK31Uncensored",
    noteKey: "modelCompareNoteOpenUncensoredStarting",
  },
  [MODEL_IDS.QWEN4_35B_A3B_UNCENSORED]: {
    inputPer1M: 0.12,
    outputPer1M: 0.6,
    cacheReadPer1M: 0.024,
    providerRouteKey: "modelCompareRouteOpenUncensored",
    bestForKey: "modelCompareBestForQwen4Uncensored",
  },
  [MODEL_IDS.MIMO_V26_FLASH_UNCENSORED]: {
    inputPer1M: 0.462,
    outputPer1M: 1.5,
    cacheReadPer1M: 0.15,
    isStartingRate: true,
    providerRouteKey: "modelCompareRouteOpenUncensored",
    bestForKey: "modelCompareBestForMimoV26FlashUncensored",
    noteKey: "modelCompareNoteOpenUncensoredStarting",
  },
  [MODEL_IDS.VENICE_MISTRAL_UNCENSORED_1_2]: {
    inputPer1M: 0.2,
    outputPer1M: 0.9,
    cacheReadPer1M: null,
    providerRouteKey: "modelCompareRouteVenice",
    bestForKey: "modelCompareBestForMistralUncensored12",
  },
  [MODEL_IDS.GROK_47]: {
    inputPer1M: 2.0,
    outputPer1M: 6.0,
    cacheReadPer1M: 0.5,
    providerRouteKey: "modelCompareRouteOpenRouter",
    bestForKey: "modelCompareBestForGrok47",
  },
  [MODEL_IDS.GLM_52]: {
    inputPer1M: 0.76,
    outputPer1M: 2.42,
    cacheReadPer1M: 0.14,
    providerRouteKey: "modelCompareRouteOpenRouterCoreWeave",
    bestForKey: "modelCompareBestForGlm52",
  },
  [MODEL_IDS.GLM_53_UNCENSORED]: {
    inputPer1M: 0.39,
    outputPer1M: 1.32,
    cacheReadPer1M: 0.15,
    isStartingRate: true,
    providerRouteKey: "modelCompareRouteOpenUncensored",
    bestForKey: "modelCompareBestForGlm53Uncensored",
    noteKey: "modelCompareNoteOpenUncensoredStarting",
  },
  [MODEL_IDS.GROQ_GPT_OSS_120B]: {
    inputPer1M: 0,
    outputPer1M: 0,
    cacheReadPer1M: null,
    providerRouteKey: "modelCompareRouteGroqFree",
    bestForKey: "modelCompareBestForGptOss120b",
    noteKey: "modelCompareNoteGroqFreeLimits",
  },
  [MODEL_IDS.STRATA_LOCAL]: {
    inputPer1M: 0,
    outputPer1M: 0,
    cacheReadPer1M: null,
    providerRouteKey: "modelCompareRouteStrataLocal",
    bestForKey: "modelCompareBestForStrataLocal",
    noteKey: "modelCompareNoteStrataLocal",
  },
};

export function deriveModelPriceTier(
  model: SelectableModel,
  pricing: ModelPricingSpec
): ModelPriceTier {
  if (model.isFree || (pricing.inputPer1M === 0 && pricing.outputPer1M === 0)) {
    return "free";
  }
  if (pricing.inputPer1M <= 0.4 && pricing.outputPer1M <= 2.5) {
    return "budget";
  }
  if (pricing.inputPer1M <= 1.5 && pricing.outputPer1M <= 7.5) {
    return "standard";
  }
  return "premium";
}

function deriveThinkingCapability(model: SelectableModel): ModelThinkingCapability {
  if (isGemini4Model(model.id)) {
    return {
      mode: "always-on",
      levels: [...getSupportedGeminiThinkingLevels(model.id)],
      defaultLevel: "high",
    };
  }
  const geminiLevels = getSupportedGeminiThinkingLevels(model.id);
  if (geminiLevels.length > 0) {
    return {
      mode: "configurable",
      levels: ["off", ...geminiLevels],
      defaultLevel: "off",
    };
  }
  if (modelSupportsClaudeThinking(model.id) || isGLMModel(model.id)) {
    return {
      mode: "configurable",
      levels: ["off", "high"],
      defaultLevel: "off",
    };
  }
  if (modelSupportsOpenUncensoredReasoningEffort(model.id)) {
    const isDefaultHigh = model.id === MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED;
    return {
      mode: "configurable",
      levels: ["off", "low", "high", "xhigh"],
      defaultLevel: isDefaultHigh ? "high" : "off",
    };
  }
  if (isStrataLocalModel(model.id)) {
    return {
      mode: "configurable",
      levels: ["off", "low", "medium", "high"],
      defaultLevel: "off",
    };
  }
  if (model.category === "reasoning") {
    return {
      mode: "built-in",
      levels: [],
      defaultLevel: null,
    };
  }
  return {
    mode: "none",
    levels: [],
    defaultLevel: null,
  };
}

export function deriveModelCapabilities(model: SelectableModel): ModelComparisonCapabilities {
  return {
    thinking: deriveThinkingCapability(model),
    supportsWebSearch: modelSupportsWebSearch(model.id),
    supportsVision: modelSupportsVision(model.id),
    supportsNativePdf: getModelPdfCapability(model.id) !== "text-only",
    isUncensored:
      isOpenUncensoredModel(model.id) || isVeniceModel(model.id) || isStrataLocalModel(model.id),
  };
}

export function resolveModelComparisonEntries(
  models: readonly SelectableModel[] = SELECTABLE_MODELS
): ModelComparisonEntry[] {
  return models.map((model, index) => {
    const pricing = MODEL_PRICING_MAP[model.id];
    if (!pricing) {
      throw new Error(`Missing pricing spec in MODEL_PRICING_MAP for model: ${model.id}`);
    }
    return {
      model,
      pricing,
      priceTier: deriveModelPriceTier(model, pricing),
      capabilities: deriveModelCapabilities(model),
      defaultOrder: index,
    };
  });
}

function normalizeSearchText(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .trim();
}

function matchesComparisonFilter(
  entry: ModelComparisonEntry,
  filter: ModelComparisonFilter
): boolean {
  switch (filter) {
    case "all":
      return true;
    case "free":
      return entry.model.isFree;
    case "reasoning":
      return entry.model.category === "reasoning";
    case "vision":
      return entry.capabilities.supportsVision;
    case "webSearch":
      return entry.capabilities.supportsWebSearch;
    case "uncensored":
      return entry.capabilities.isUncensored;
  }
}

export function filterAndSortComparisonModels(
  entries: readonly ModelComparisonEntry[],
  options: FilterComparisonOptions
): ModelComparisonEntry[] {
  const normalizedQuery = normalizeSearchText(options.query);

  const filtered = entries.filter((entry) => {
    if (!options.isLocalVisible && isStrataLocalModel(entry.model.id)) {
      return false;
    }
    if (!matchesComparisonFilter(entry, options.filter)) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }
    const haystack = normalizeSearchText(
      [
        entry.model.name ?? entry.model.id,
        entry.model.id,
        UI_GROUP_LABELS[entry.model.uiGroup],
        options.describe(entry),
      ].join(" ")
    );
    return haystack.includes(normalizedQuery);
  });

  if (options.sort === "default") {
    return filtered.toSorted((a, b) => a.defaultOrder - b.defaultOrder);
  }
  if (options.sort === "input-asc") {
    return filtered.toSorted(
      (a, b) =>
        a.pricing.inputPer1M - b.pricing.inputPer1M ||
        a.pricing.outputPer1M - b.pricing.outputPer1M ||
        a.defaultOrder - b.defaultOrder
    );
  }
  if (options.sort === "output-asc") {
    return filtered.toSorted(
      (a, b) =>
        a.pricing.outputPer1M - b.pricing.outputPer1M ||
        a.pricing.inputPer1M - b.pricing.inputPer1M ||
        a.defaultOrder - b.defaultOrder
    );
  }
  return filtered.toSorted(
    (a, b) =>
      b.model.contextWindow - a.model.contextWindow ||
      (b.model.maxOutputTokens ?? 0) - (a.model.maxOutputTokens ?? 0) ||
      a.defaultOrder - b.defaultOrder
  );
}

/**
 * Formats USD per 1M tokens. Uses 3 decimals when fractional part is finer than 1 cent
 * (e.g. $0.007, $0.024, $0.075); otherwise 2 decimals (e.g. $0.10, $15.00).
 */
export function formatUsdPerMillion(value: number | null, freeLabel: string): string {
  if (value === null) return "—";
  if (value === 0) return freeLabel;
  const hasSubCentFraction = Math.abs(value * 100 - Math.round(value * 100)) > 1e-9;
  const decimals = hasSubCentFraction ? 3 : 2;
  return `$${value.toFixed(decimals)}`;
}
