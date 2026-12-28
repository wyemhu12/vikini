// /lib/core/modelRegistry.ts
// Shared model registry for UI + backend.

import { MODEL_IDS, STRATA_DEFAULTS } from "@/lib/utils/constants";
import type { TranslationKey } from "@/lib/utils/translations";

export const DEFAULT_MODEL = MODEL_IDS.GROQ_GPT_OSS_120B;
export const DEFAULT_GEMINI_UTILITY_MODEL = "gemini-3.5-flash-lite" as const;

export const GLM_MAX_OUTPUT_TOKENS = 65536 as const;
export const OPENUNCENSORED_MAX_OUTPUT_TOKENS = 65536 as const;
export const VENICE_MAX_OUTPUT_TOKENS = 8192 as const;

export type GeminiThinkingLevel = "minimal" | "low" | "medium" | "high" | "xhigh";
export type ThinkingLevel = "off" | GeminiThinkingLevel;

export type ModelUiGroup =
  | "gemini"
  | "anthropic"
  | "deepseek"
  | "kimi"
  | "qwen"
  | "mimo"
  | "mistral"
  | "grok"
  | "glm"
  | "groq"
  | "local";

export interface SelectableModel {
  id: string;
  descKey: TranslationKey;
  name?: string;
  tokenLimit: number;
  contextWindow: number;
  maxOutputTokens?: number;
  category: "reasoning" | "low-latency" | "local";
  supportedThinkingLevels?: readonly GeminiThinkingLevel[];
  providerId:
    | "gemini"
    | "grok"
    | "anthropic"
    | "openrouter-free"
    | "openrouter-pay"
    | "openuncensored"
    | "venice"
    | "openai"
    | "deepseek"
    | "groq"
    | "local";
  /** Brand-based grouping in Model Picker UI */
  uiGroup: ModelUiGroup;
  /** True only for Free Tier / Local models (Groq Free Tier + Strata Local) */
  isFree: boolean;
}

// Models shown in the UI selector (store these IDs in DB)
// Updated November 2026 — ordered by brand priority (Gemini first)
export const SELECTABLE_MODELS: readonly SelectableModel[] = [
  // ═══════════════════════════════════════════════════════════
  // GEMINI MODELS (Google AI — Primary)
  // ═══════════════════════════════════════════════════════════
  {
    id: "gemini-3.5-flash-lite",
    descKey: "modelDescFlashLite35",
    name: "Gemini 3.5 Flash-Lite",
    tokenLimit: 1048576,
    contextWindow: 1048576,
    maxOutputTokens: 65536,
    category: "low-latency",
    supportedThinkingLevels: ["minimal", "low", "medium", "high"],
    providerId: "gemini",
    uiGroup: "gemini",
    isFree: false,
  },
  {
    id: MODEL_IDS.GEMINI_4_HYDROGEN,
    descKey: "modelDescHydrogen4",
    name: "Gemini 4 Hydrogen",
    tokenLimit: 1048576,
    contextWindow: 1048576,
    maxOutputTokens: 65536,
    category: "low-latency",
    supportedThinkingLevels: ["low", "medium", "high", "xhigh"],
    providerId: "gemini",
    uiGroup: "gemini",
    isFree: false,
  },
  {
    id: MODEL_IDS.GEMINI_4_NEON,
    descKey: "modelDescNeon4",
    name: "Gemini 4 Neon",
    tokenLimit: 1048576,
    contextWindow: 1048576,
    maxOutputTokens: 65536,
    category: "reasoning",
    supportedThinkingLevels: ["low", "medium", "high", "xhigh"],
    providerId: "gemini",
    uiGroup: "gemini",
    isFree: false,
  },

  // ═══════════════════════════════════════════════════════════
  // CLAUDE 5.5 MODELS (Anthropic Direct / OpenRouter Fallback)
  // ═══════════════════════════════════════════════════════════
  {
    id: MODEL_IDS.CLAUDE_HAIKU_55,
    name: "Claude 5.5 Haiku",
    descKey: "modelDescClaudeHaiku",
    tokenLimit: 1000000,
    contextWindow: 1000000,
    maxOutputTokens: 128000,
    category: "low-latency",
    providerId: "anthropic",
    uiGroup: "anthropic",
    isFree: false,
  },
  {
    id: MODEL_IDS.CLAUDE_SONNET_55,
    name: "Claude 5.5 Sonnet",
    descKey: "modelDescClaudeSonnet",
    tokenLimit: 1000000,
    contextWindow: 1000000,
    maxOutputTokens: 128000,
    category: "reasoning",
    providerId: "anthropic",
    uiGroup: "anthropic",
    isFree: false,
  },

  // ═══════════════════════════════════════════════════════════
  // DEEPSEEK MODELS (via OpenUncensored)
  // ═══════════════════════════════════════════════════════════
  {
    id: MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED,
    name: "DeepSeek V4.1 Flash Uncensored (Thinking)",
    descKey: "modelDescDeepSeekV41FlashUncensored",
    tokenLimit: 1048576,
    contextWindow: 1048576,
    maxOutputTokens: OPENUNCENSORED_MAX_OUTPUT_TOKENS,
    category: "reasoning",
    providerId: "openuncensored",
    uiGroup: "deepseek",
    isFree: false,
  },

  // ═══════════════════════════════════════════════════════════
  // KIMI MODELS (via OpenUncensored)
  // ═══════════════════════════════════════════════════════════
  {
    id: MODEL_IDS.KIMI_K31_PRO_UNCENSORED,
    name: "Kimi K3.1 Pro Uncensored",
    descKey: "modelDescKimiK31ProUncensored",
    tokenLimit: 1048576,
    contextWindow: 1048576,
    maxOutputTokens: OPENUNCENSORED_MAX_OUTPUT_TOKENS,
    category: "reasoning",
    providerId: "openuncensored",
    uiGroup: "kimi",
    isFree: false,
  },

  // ═══════════════════════════════════════════════════════════
  // QWEN MODELS (via OpenUncensored)
  // ═══════════════════════════════════════════════════════════
  {
    id: MODEL_IDS.QWEN4_35B_A3B_UNCENSORED,
    name: "Qwen4 35B A3B Uncensored",
    descKey: "modelDescQwen435bA3bUncensored",
    tokenLimit: 1048576,
    contextWindow: 1048576,
    maxOutputTokens: OPENUNCENSORED_MAX_OUTPUT_TOKENS,
    category: "low-latency",
    providerId: "openuncensored",
    uiGroup: "qwen",
    isFree: false,
  },

  // ═══════════════════════════════════════════════════════════
  // MIMO MODELS (via OpenUncensored)
  // ═══════════════════════════════════════════════════════════
  {
    id: MODEL_IDS.MIMO_V26_FLASH_UNCENSORED,
    name: "MiMo V2.6 Flash Uncensored (Thinking)",
    descKey: "modelDescMimoV26FlashUncensored",
    tokenLimit: 1048576,
    contextWindow: 1048576,
    maxOutputTokens: OPENUNCENSORED_MAX_OUTPUT_TOKENS,
    category: "reasoning",
    providerId: "openuncensored",
    uiGroup: "mimo",
    isFree: false,
  },

  // ═══════════════════════════════════════════════════════════
  // MISTRAL MODELS (via Venice AI Direct)
  // ═══════════════════════════════════════════════════════════
  {
    id: MODEL_IDS.VENICE_MISTRAL_UNCENSORED_1_2,
    name: "Mistral Uncensored 1.2",
    descKey: "modelDescMistralUncensored12",
    tokenLimit: 128000,
    contextWindow: 128000,
    maxOutputTokens: VENICE_MAX_OUTPUT_TOKENS,
    category: "low-latency",
    providerId: "venice",
    uiGroup: "mistral",
    isFree: false,
  },

  // ═══════════════════════════════════════════════════════════
  // GROK MODELS (xAI via OpenRouter)
  // ═══════════════════════════════════════════════════════════
  {
    id: MODEL_IDS.GROK_47,
    descKey: "modelDescGrok47",
    name: "Grok 4.7",
    tokenLimit: 500000,
    contextWindow: 500000,
    category: "reasoning",
    providerId: "grok",
    uiGroup: "grok",
    isFree: false,
  },

  // ═══════════════════════════════════════════════════════════
  // Z.AI / GLM MODELS (5.2 via OpenRouter CoreWeave FP4, 5.3 via OpenUncensored)
  // ═══════════════════════════════════════════════════════════
  {
    id: MODEL_IDS.GLM_52,
    name: "GLM 5.2",
    descKey: "modelDescGlm52",
    tokenLimit: 1048576,
    contextWindow: 1048576,
    maxOutputTokens: GLM_MAX_OUTPUT_TOKENS,
    category: "reasoning",
    providerId: "openrouter-pay",
    uiGroup: "glm",
    isFree: false,
  },
  {
    id: MODEL_IDS.GLM_53_UNCENSORED,
    name: "GLM 5.3 Uncensored",
    descKey: "modelDescGlm53Uncensored",
    tokenLimit: 1048576,
    contextWindow: 1048576,
    maxOutputTokens: OPENUNCENSORED_MAX_OUTPUT_TOKENS,
    category: "reasoning",
    providerId: "openuncensored",
    uiGroup: "glm",
    isFree: false,
  },

  // ═══════════════════════════════════════════════════════════
  // GROQ MODELS (Groq Cloud Free Tier)
  // ═══════════════════════════════════════════════════════════
  {
    id: MODEL_IDS.GROQ_GPT_OSS_120B,
    descKey: "modelDescGptOss120b",
    name: "GPT-OSS 120B",
    tokenLimit: 131072,
    contextWindow: 131072,
    maxOutputTokens: 8192,
    category: "reasoning",
    providerId: "groq",
    uiGroup: "groq",
    isFree: true,
  },

  // ═══════════════════════════════════════════════════════════
  // LOCAL MODELS (Strata Local Inference Engine)
  // ═══════════════════════════════════════════════════════════
  {
    id: MODEL_IDS.STRATA_LOCAL,
    name: STRATA_DEFAULTS.DISPLAY_NAME,
    descKey: "modelDescStrataLocal",
    tokenLimit: STRATA_DEFAULTS.CONTEXT_WINDOW,
    contextWindow: STRATA_DEFAULTS.CONTEXT_WINDOW,
    maxOutputTokens: 16384,
    category: "local",
    providerId: "local",
    uiGroup: "local",
    isFree: true,
  },
] as const;

export const UI_GROUP_LABELS: Record<ModelUiGroup, string> = {
  gemini: "Gemini",
  anthropic: "Claude",
  deepseek: "DeepSeek",
  kimi: "Kimi",
  qwen: "Qwen",
  mimo: "MiMo",
  mistral: "Mistral",
  grok: "Grok",
  glm: "GLM",
  groq: "Groq",
  local: "Local Models",
};

export const PROVIDER_LABELS: Record<string, string> = {
  gemini: "Gemini",
  grok: "Grok", // xAI / OpenRouter
  deepseek: "DeepSeek",
  openai: "GPT",
  anthropic: "Claude",
  groq: "Groq", // Groq Cloud
  "openrouter-free": "OpenRouter (Free)",
  "openrouter-pay": "OpenRouter (Pay)",
  openuncensored: "OpenUncensored",
  venice: "Venice AI",
  local: "Local Models",
};

const SELECTABLE_SET = new Set(SELECTABLE_MODELS.map((m) => m.id));

// Canonical IDs that are safe to send to respective APIs
const API_ALLOWED = new Set([
  // Gemini 3.5 & Image
  "gemini-3.5-flash-lite",

  // Gemini 4 (11/2026)
  MODEL_IDS.GEMINI_4_HYDROGEN,
  MODEL_IDS.GEMINI_4_NEON,

  // Claude 5.5 (Anthropic Direct / OpenRouter)
  MODEL_IDS.CLAUDE_HAIKU_55,
  MODEL_IDS.CLAUDE_SONNET_55,

  // OpenUncensored (DeepSeek V4.1 Flash Thinking, Kimi K3.1 Pro, Qwen4 35B A3B, MiMo V2.6 Flash Thinking, GLM 5.3)
  MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED,
  MODEL_IDS.KIMI_K31_PRO_UNCENSORED,
  MODEL_IDS.QWEN4_35B_A3B_UNCENSORED,
  MODEL_IDS.MIMO_V26_FLASH_UNCENSORED,
  MODEL_IDS.GLM_53_UNCENSORED,

  // Venice AI (Mistral Uncensored 1.2)
  MODEL_IDS.VENICE_MISTRAL_UNCENSORED_1_2,

  // Grok via OpenRouter
  MODEL_IDS.GROK_47,

  // Z.ai / GLM 5.2 via OpenRouter
  MODEL_IDS.GLM_52,

  // Groq Free Tier
  MODEL_IDS.GROQ_GPT_OSS_120B,

  // Local LLM (Strata Engine)
  MODEL_IDS.STRATA_LOCAL,
]);

// Back-compat aliases and deprecations.
export const MODEL_ALIASES: Record<string, string> = {
  // Deprecated Gemini Flash-Lite / legacy models → Default
  "gemini-2.0-flash": DEFAULT_MODEL,
  "gemini-2.0-flash-exp": DEFAULT_MODEL,
  "gemini-1.5-pro": DEFAULT_MODEL,
  "gemini-1.5-flash": DEFAULT_MODEL,
  "gemini-2.5-flash": DEFAULT_GEMINI_UTILITY_MODEL,
  "gemini-3.1-flash-lite-preview": DEFAULT_GEMINI_UTILITY_MODEL,
  "gemini-3.1-flash-lite": DEFAULT_GEMINI_UTILITY_MODEL,

  // Gemini 3 / 3.8 / 2.5 Pro deprecations → Gemini 4 Hydrogen
  "gemini-2.5-pro": MODEL_IDS.GEMINI_4_HYDROGEN,
  "gemini-3-flash": MODEL_IDS.GEMINI_4_HYDROGEN,
  "gemini-3-flash-preview": MODEL_IDS.GEMINI_4_HYDROGEN,
  "gemini-3.8-flash": MODEL_IDS.GEMINI_4_HYDROGEN,
  "gemini-3.1-pro-preview": MODEL_IDS.GEMINI_4_HYDROGEN,
  "gemini-3.1-pro": MODEL_IDS.GEMINI_4_HYDROGEN,
  "gemini-3-pro": MODEL_IDS.GEMINI_4_HYDROGEN,
  "gemini-3-pro-preview": MODEL_IDS.GEMINI_4_HYDROGEN,

  // Gemini 4 Argon → Gemini 4 Neon
  "gemini-4-argon": MODEL_IDS.GEMINI_4_NEON,
  "gemini-4-argon-preview": MODEL_IDS.GEMINI_4_NEON,

  // Claude 4.5 → Claude 5.5
  "claude-haiku-4.5": MODEL_IDS.CLAUDE_HAIKU_55,
  "claude-sonnet-4.5": MODEL_IDS.CLAUDE_SONNET_55,

  // DeepSeek legacy aliases → OpenUncensored DeepSeek V4.1 Flash Uncensored (Thinking) / Kimi K3.1 Pro Uncensored
  "deepseek-v4.1-flash-1017-uncensored-thinking": MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED,
  "deepseek-chat": MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED,
  "deepseek-reasoner": MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED,
  "deepseek-v4-flash": MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED,
  "deepseek-v4.1-flash": MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED,
  "deepseek/deepseek-v4.1-flash": MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED,
  "deepseek/deepseek-v3.2:floor": MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED,
  "deepseek/deepseek-v3.2": MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED,
  "deepseek-v4-pro": MODEL_IDS.KIMI_K31_PRO_UNCENSORED,
  "deepseek/deepseek-v4-pro": MODEL_IDS.KIMI_K31_PRO_UNCENSORED,

  // Grok legacy aliases → Grok 4.7
  "x-ai/grok-4.3": MODEL_IDS.GROK_47,

  // Legacy Groq Llama models → GPT-OSS 120B (Groq Free Tier)
  "llama-3.3-70b-versatile": MODEL_IDS.GROQ_GPT_OSS_120B,
  "llama-3.1-8b-instant": MODEL_IDS.GROQ_GPT_OSS_120B,
  "llama3-70b-8192": MODEL_IDS.GROQ_GPT_OSS_120B,
  "llama3-8b-8192": MODEL_IDS.GROQ_GPT_OSS_120B,
  "llama-3.1-70b-versatile": MODEL_IDS.GROQ_GPT_OSS_120B,
  "llama-3.1-70b-specdec": MODEL_IDS.GROQ_GPT_OSS_120B,

  // Z.ai / GLM aliases
  "z-ai/glm-5.2-20260616": MODEL_IDS.GLM_52,
  "glm-5.2": MODEL_IDS.GLM_52,

  // Venice AI Mistral Uncensored 1.2 alias (AnonRouter compatibility)
  "mistralai/mistral-uncensored-1.2": MODEL_IDS.VENICE_MISTRAL_UNCENSORED_1_2,
} as const;

export function isSelectableModelId(modelId: unknown): boolean {
  const m = String(modelId || "").trim();
  if (m === MODEL_IDS.IMAGE_STUDIO || m === MODEL_IDS.NOVELCRAFTER) return true;
  return Boolean(m) && SELECTABLE_SET.has(m);
}

/**
 * Strict check for user-selectable chat models only (excludes virtual studio IDs and legacy aliases).
 */
export function isSelectableChatModelId(modelId: unknown): boolean {
  const m = String(modelId || "").trim();
  return Boolean(m) && SELECTABLE_SET.has(m);
}

/**
 * Normalize a model id for Gemini API calls.
 * - Apply alias mapping
 * - Fallback to DEFAULT_MODEL if unknown
 */
export function normalizeModelForApi(modelId: unknown): string {
  const raw = String(modelId || "").trim();
  if (!raw) return DEFAULT_MODEL;

  if (raw === MODEL_IDS.IMAGE_STUDIO || raw === MODEL_IDS.NOVELCRAFTER) return raw;

  // Check aliases first (own keys only — inherited keys like "constructor" must not match)
  if (Object.hasOwn(MODEL_ALIASES, raw)) {
    const aliased = MODEL_ALIASES[raw];
    if (aliased !== undefined) {
      return aliased;
    }
  }

  // If it's already in API_ALLOWED, use it
  if (API_ALLOWED.has(raw)) {
    return raw;
  }

  // Fallback to default
  return DEFAULT_MODEL;
}

/**
 * Coerce a stored model ID to a valid selectable model.
 * Used when reading from DB/UI.
 */
export function coerceStoredModel(modelId: unknown): string {
  const normalized = normalizeModelForApi(modelId);
  // If normalized is selectable, use it; otherwise fallback to default
  return isSelectableModelId(normalized) ? normalized : DEFAULT_MODEL;
}

/**
 * Get token limit for a model.
 */
export function getModelTokenLimit(modelId: unknown): number {
  const model = SELECTABLE_MODELS.find((m) => m.id === coerceStoredModel(modelId));
  return model?.tokenLimit || SELECTABLE_MODELS[0]?.tokenLimit || 1000000;
}

/**
 * Get max output token limit for a model.
 */
export function getModelMaxOutputTokens(modelId: unknown): number | undefined {
  const model = SELECTABLE_MODELS.find((m) => m.id === coerceStoredModel(modelId));
  return model?.maxOutputTokens;
}

/**
 * Check if a model belongs to the Gemini 4 family (where thinking cannot be disabled)
 */
export function isGemini4Model(modelId: unknown): boolean {
  const normalized = normalizeModelForApi(modelId);
  return normalized.startsWith("gemini-4");
}

/**
 * Check if a model supports thinking mode (thinkingConfig with thinkingLevel).
 *
 * IMPORTANT: Gemini 3+ and Gemini 4+ models support the `thinkingLevel` parameter.
 * Legacy Gemini 2.5 IDs normalize to Gemini 3.5/3.8 via MODEL_ALIASES.
 */
export function modelSupportsThinking(modelId: unknown): boolean {
  const normalized = normalizeModelForApi(modelId);
  // Hỗ trợ ThinkingConfig (thinkingLevel) cho các mô hình Gemini 3 và Gemini 4
  return normalized.startsWith("gemini-3") || normalized.startsWith("gemini-4");
}

/**
 * Get supported thinking levels for a Gemini model.
 * Single source of truth derived from SELECTABLE_MODELS with fallback for non-selectable Gemini 3/4 models.
 */
export function getSupportedGeminiThinkingLevels(modelId: unknown): readonly GeminiThinkingLevel[] {
  const normalized = normalizeModelForApi(modelId);
  const found = SELECTABLE_MODELS.find((m) => m.id === normalized);
  if (found?.supportedThinkingLevels) {
    return found.supportedThinkingLevels;
  }
  // Fallback cho các mô hình Gemini 3/4 có trong API_ALLOWED nhưng không nằm trong SELECTABLE_MODELS (ví dụ: gemini-3-pro-image)
  if (normalized.startsWith("gemini-3") || normalized.startsWith("gemini-4")) {
    if (normalized.includes("flash")) {
      return ["minimal", "low", "medium", "high"];
    }
    return ["low", "medium", "high"];
  }
  return [];
}

const GEMINI_LEVEL_RANK: Record<GeminiThinkingLevel, number> = {
  minimal: 1,
  low: 2,
  medium: 3,
  high: 4,
  xhigh: 5,
};

/**
 * Clamp requested thinking level to supported range for a Gemini model.
 * If requested level is supported, returns it directly.
 * Otherwise, clamps directionally (e.g. xhigh -> high on 3.5-flash-lite; off/minimal -> low on gemini-4-*).
 */
export function clampGeminiThinkingLevel(
  modelId: unknown,
  requestedLevel: string
): GeminiThinkingLevel {
  const supported = getSupportedGeminiThinkingLevels(modelId);
  const minSupported = supported[0];
  const maxSupported = supported[supported.length - 1];
  if (minSupported === undefined || maxSupported === undefined) return "low";
  if (supported.includes(requestedLevel as GeminiThinkingLevel)) {
    return requestedLevel as GeminiThinkingLevel;
  }
  const reqRank = Object.hasOwn(GEMINI_LEVEL_RANK, requestedLevel)
    ? GEMINI_LEVEL_RANK[requestedLevel as GeminiThinkingLevel]
    : undefined;
  if (reqRank !== undefined && reqRank > GEMINI_LEVEL_RANK[maxSupported]) {
    return maxSupported;
  }
  return minSupported;
}

/**
 * Fail-closed check for whether a model routes via Google Gemini (`providerId === "gemini"`).
 * Inspects known aliases and API_ALLOWED before normalizeModelForApi() so unknown or empty IDs
 * never fall back to DEFAULT_MODEL.
 */
export function isGeminiProviderModel(modelId: unknown): boolean {
  if (typeof modelId !== "string") return false;
  const raw = modelId.trim();
  if (!raw) return false;
  if (!Object.hasOwn(MODEL_ALIASES, raw) && !API_ALLOWED.has(raw)) {
    return false;
  }
  const normalized = normalizeModelForApi(raw);
  const found = SELECTABLE_MODELS.find((m) => m.id === normalized);
  return found?.providerId === "gemini";
}

/**
 * Check if a model routes via Groq Cloud (based on providerId, safe for IDs containing "/").
 */
export function isGroqModel(modelId: unknown): boolean {
  const raw = String(modelId || "").trim();
  if (!raw) return false;
  if (!Object.hasOwn(MODEL_ALIASES, raw) && !API_ALLOWED.has(raw)) {
    return false;
  }
  const normalized = normalizeModelForApi(raw);
  const found = SELECTABLE_MODELS.find((m) => m.id === normalized);
  return found?.providerId === "groq";
}

/**
 * Check if a model belongs to the Claude 5.5 family (uses Adaptive Thinking without budget_tokens).
 * Checks raw string alongside normalized ID so snapshot IDs don't fallback to DEFAULT_MODEL.
 */
export function isClaude55Model(modelId: unknown): boolean {
  const raw = String(modelId || "")
    .trim()
    .toLowerCase();
  if (!raw) return false;
  const normalized = normalizeModelForApi(raw).toLowerCase();
  return (
    raw.includes("claude-sonnet-5") ||
    raw.includes("claude-haiku-5") ||
    normalized === MODEL_IDS.CLAUDE_SONNET_55 ||
    normalized === MODEL_IDS.CLAUDE_HAIKU_55
  );
}

/**
 * Check if a Claude model supports thinking mode.
 * Claude Sonnet/Opus and Claude 5.5 Haiku support thinking (5.5 uses Adaptive Thinking).
 */
export function modelSupportsClaudeThinking(modelId: unknown): boolean {
  const raw = String(modelId || "")
    .trim()
    .toLowerCase();
  if (!raw) return false;
  const normalized = normalizeModelForApi(raw).toLowerCase();
  return (
    raw.includes("claude-sonnet") ||
    raw.includes("claude-opus") ||
    raw.includes("claude-haiku-5") ||
    normalized.includes("claude-sonnet") ||
    normalized.includes("claude-opus") ||
    normalized.includes("claude-haiku-5")
  );
}

/**
 * Check if a model routes via OpenUncensored (`providerId === "openuncensored"`).
 */
export function isOpenUncensoredModel(modelId: unknown): boolean {
  const raw = String(modelId || "").trim();
  if (!raw) return false;
  const normalized = normalizeModelForApi(raw);
  const found = SELECTABLE_MODELS.find((m) => m.id === normalized);
  return found?.providerId === "openuncensored";
}

/**
 * Check if a model routes via Venice AI (`providerId === "venice"`).
 * Fail-closed for empty or unknown IDs so they never fall back to DEFAULT_MODEL.
 */
export function isVeniceModel(modelId: unknown): boolean {
  if (typeof modelId !== "string") return false;
  const raw = modelId.trim();
  if (!raw) return false;
  if (!Object.hasOwn(MODEL_ALIASES, raw) && !API_ALLOWED.has(raw)) {
    return false;
  }
  const normalized = normalizeModelForApi(raw);
  const found = SELECTABLE_MODELS.find((m) => m.id === normalized);
  return found?.providerId === "venice";
}

/**
 * Check if an OpenUncensored model supports configurable `reasoning_effort` (`off`/`low`/`high`/`xhigh`).
 * Supported by DeepSeek V4.1 Flash Uncensored (Thinking) and Qwen4 35B A3B Uncensored.
 */
export function modelSupportsOpenUncensoredReasoningEffort(modelId: unknown): boolean {
  const raw = String(modelId || "").trim();
  if (!raw) return false;
  const normalized = normalizeModelForApi(raw);
  return (
    normalized === MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED ||
    normalized === MODEL_IDS.QWEN4_35B_A3B_UNCENSORED
  );
}

/**
 * Check if a model supports multimodal image input (vision) — SSOT.
 * Inspects known aliases and API_ALLOWED before normalizeModelForApi() so empty
 * or unknown IDs never fall back to DEFAULT_MODEL.
 * Vision-enabled (9): Gemini 3.5/4 (3), Claude 5.5 (2), DeepSeek V4.1 Flash Uncensored,
 * Qwen4 35B A3B Uncensored, Mistral Uncensored 1.2 (Venice), Grok 4.7.
 * Text-only (6): Kimi K3.1 Pro Uncensored, MiMo V2.6 Flash Uncensored (Thinking), GLM 5.2,
 * GLM 5.3 Uncensored, GPT-OSS 120B, Strata Local.
 */
export function modelSupportsVision(modelId: unknown): boolean {
  const raw = String(modelId || "").trim();
  if (!raw) return false;
  if (!Object.hasOwn(MODEL_ALIASES, raw) && !API_ALLOWED.has(raw)) {
    return false;
  }
  const normalized = normalizeModelForApi(raw);
  if (normalized.startsWith("gemini-")) return true;
  if (normalized === MODEL_IDS.CLAUDE_HAIKU_55 || normalized === MODEL_IDS.CLAUDE_SONNET_55) {
    return true;
  }
  if (normalized === MODEL_IDS.GROK_47) return true;
  if (normalized === MODEL_IDS.VENICE_MISTRAL_UNCENSORED_1_2) return true;
  return modelSupportsOpenUncensoredVision(normalized);
}

/**
 * Check if an OpenUncensored model supports multimodal image input.
 * DeepSeek V4.1 Flash Uncensored (Thinking) and Qwen4 35B A3B Uncensored support vision;
 * MiMo V2.6 Flash Uncensored (Thinking), GLM 5.3 Uncensored, and Kimi K3.1 Pro Uncensored are text-only.
 */
export function modelSupportsOpenUncensoredVision(modelId: unknown): boolean {
  const raw = String(modelId || "").trim();
  if (!raw) return false;
  const normalized = normalizeModelForApi(raw);
  return (
    normalized === MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED ||
    normalized === MODEL_IDS.QWEN4_35B_A3B_UNCENSORED
  );
}

/**
 * Check if a model is the local Strata LLM model.
 */
export function isStrataLocalModel(modelId: unknown): boolean {
  const raw = String(modelId || "").trim();
  if (!raw) return false;
  return normalizeModelForApi(raw) === MODEL_IDS.STRATA_LOCAL;
}

/**
 * Check if a model supports web search (grounding).
 * Strata Local and OpenUncensored models have no built-in web search tool.
 * Gemini uses googleSearch, Claude uses web_search, Venice uses venice_parameters.enable_web_search.
 */
export function modelSupportsWebSearch(modelId: unknown): boolean {
  const raw = String(modelId || "").trim();
  if (!raw) return false;
  if (!Object.hasOwn(MODEL_ALIASES, raw) && !API_ALLOWED.has(raw)) {
    return false;
  }
  const normalized = normalizeModelForApi(raw).toLowerCase();
  const found = SELECTABLE_MODELS.find((m) => m.id === normalized);
  return (
    found?.providerId === "gemini" ||
    found?.providerId === "anthropic" ||
    found?.providerId === "venice"
  );
}

/**
 * Check if a model is an OpenRouter Z.ai / GLM model (e.g. GLM 5.2 via CoreWeave FP4).
 * Explicitly excludes OpenUncensored GLM models (e.g. `glm-5.3-uncensored`) to prevent
 * leaking OpenRouter provider/reasoning params onto OpenUncensored requests.
 */
export function isGLMModel(modelId: unknown): boolean {
  const id = String(modelId || "")
    .trim()
    .toLowerCase();
  if (!id || isOpenUncensoredModel(id)) return false;
  return id === MODEL_IDS.GLM_52 || id.startsWith("z-ai/glm") || id.startsWith("glm-");
}

/**
 * Check if a model is an OpenRouter reasoning model (e.g. Grok 4.7, GLM 5.2).
 * Explicitly excludes OpenUncensored models.
 */
export function isOpenRouterReasoningModel(modelId: unknown): boolean {
  const id = String(modelId || "")
    .trim()
    .toLowerCase();
  if (!id || isOpenUncensoredModel(id)) return false;
  return id.includes("x-ai/grok") || id.includes("o1") || id.includes("o3") || isGLMModel(id);
}

export type PdfCapability = "gemini" | "anthropic-direct" | "openrouter-claude" | "text-only";

/**
 * Determine native PDF capability for a model ID (SSOT).
 * Inspects the raw lowercased string BEFORE normalizeModelForApi() so unknown or
 * OpenRouter/legacy Claude IDs never fall back to DEFAULT_MODEL ("gemini-3.5-flash-lite").
 */
export function getModelPdfCapability(
  modelId: unknown,
  options?: { hasAnthropicApiKey?: boolean }
): PdfCapability {
  const raw = String(modelId || "")
    .trim()
    .toLowerCase();
  if (!raw) return "text-only";

  // 1. OpenRouter-prefixed Claude IDs always route via OpenRouter (15 MB cap)
  if (raw.startsWith("anthropic/claude")) {
    return "openrouter-claude";
  }

  // 2. Direct/canonical/legacy Claude IDs (e.g. claude-haiku-5-5, claude-sonnet-5-5, claude-3-7-sonnet)
  if (raw.startsWith("claude-")) {
    const hasAnthropicKey =
      options?.hasAnthropicApiKey ??
      (typeof process !== "undefined" ? Boolean(process.env?.ANTHROPIC_API_KEY) : false);
    return hasAnthropicKey ? "anthropic-direct" : "openrouter-claude";
  }

  // 3. Gemini chat models (excluding image-generation models)
  const isImageGenerationModel =
    raw.startsWith("gemini-nano-banana-") ||
    raw === "gemini-3.1-flash-image" ||
    raw === "gemini-3-pro-image" ||
    raw === "gemini-3-pro-image-preview";
  if (raw.startsWith("gemini-") && !isImageGenerationModel) {
    return "gemini";
  }

  // 4. DeepSeek, Grok, GLM, Groq GPT-OSS, Strata Local, and unknown IDs -> text-only
  return "text-only";
}
