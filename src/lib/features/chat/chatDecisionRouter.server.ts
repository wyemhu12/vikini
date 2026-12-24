// /lib/features/chat/chatDecisionRouter.server.ts
// Single-pass Gemini Decisions API router for Chat: Auto Model/Thinking Router + Smart Web Search.

import {
  evaluateDecisions,
  getChoiceAnswer,
  getNoulAnswer,
  getScoreAnswer,
  isDecisionsApiEnabled,
  type DecisionQuestionSpec,
} from "@/lib/core/decisionsClient";
import {
  SELECTABLE_MODELS,
  clampGeminiThinkingLevel,
  coerceStoredModel,
  getModelPdfCapability,
  getModelTokenLimit,
  isGLMModel,
  isOpenRouterReasoningModel,
  isOpenUncensoredModel,
  isStrataLocalModel,
  isVeniceModel,
  modelSupportsClaudeThinking,
  modelSupportsOpenUncensoredReasoningEffort,
  modelSupportsOpenUncensoredVision,
  modelSupportsThinking,
  modelSupportsVision,
  normalizeModelForApi,
  type SelectableModel,
} from "@/lib/core/modelRegistry";
import { DECISIONS_DEFAULTS, MODEL_IDS } from "@/lib/utils/constants";
import type {
  AutoRouteMeta,
  AutoRouteTier,
  ThinkingLevel,
  WebSearchConfig,
} from "@/lib/features/chat/streamProtocolTypes";
import type { FileRow } from "@/types/files";
import type { ParsedGoogleWorkspaceLink } from "@/lib/features/chat/googleDocsUrl";

export interface TurnMediaRequirements {
  hasAudioOrVideo: boolean;
  hasPdfOrGoogleDocPdf: boolean;
  hasImage: boolean;
}

export interface ResolveChatTurnDecisionsParams {
  content: string;
  currentModel: string;
  currentModelLimitTokens: number;
  requestedThinkingLevel: ThinkingLevel | undefined;
  autoRouteEnabled: boolean;
  isLocalModel: boolean;
  allowedModels: string[];
  webSearchConfig: WebSearchConfig;
  mediaRequirements?: TurnMediaRequirements;
  signal?: AbortSignal;
}

export interface ChatTurnDecisionResult {
  effectiveModel: string;
  effectiveModelLimitTokens: number;
  effectiveThinkingLevel: ThinkingLevel | undefined;
  effectiveWebSearch: boolean;
  webSearchSmartSuppressed: boolean;
  autoRouteMeta?: AutoRouteMeta;
}

const VALID_TIERS: readonly AutoRouteTier[] = [
  "fast",
  "balanced",
  "deep_reasoning",
  "coding",
  "creative",
];

const TIER_PREFERENCES: Record<AutoRouteTier, readonly string[]> = {
  fast: [
    MODEL_IDS.GROQ_GPT_OSS_120B,
    "gemini-3.5-flash-lite",
    MODEL_IDS.CLAUDE_HAIKU_55,
    MODEL_IDS.QWEN4_35B_A3B_UNCENSORED,
  ],
  balanced: [
    MODEL_IDS.GEMINI_4_HYDROGEN,
    "gemini-3.5-flash-lite",
    MODEL_IDS.CLAUDE_HAIKU_55,
    MODEL_IDS.GROQ_GPT_OSS_120B,
  ],
  deep_reasoning: [
    MODEL_IDS.GEMINI_4_NEON,
    MODEL_IDS.CLAUDE_SONNET_55,
    MODEL_IDS.GROK_47,
    MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED,
    MODEL_IDS.GEMINI_4_HYDROGEN,
    "gemini-3.5-flash-lite",
  ],
  coding: [
    MODEL_IDS.CLAUDE_SONNET_55,
    MODEL_IDS.GEMINI_4_NEON,
    MODEL_IDS.GEMINI_4_HYDROGEN,
    MODEL_IDS.GLM_52,
    MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED,
    "gemini-3.5-flash-lite",
  ],
  creative: [
    MODEL_IDS.CLAUDE_SONNET_55,
    MODEL_IDS.KIMI_K31_PRO_UNCENSORED,
    MODEL_IDS.GEMINI_4_NEON,
    MODEL_IDS.GEMINI_4_HYDROGEN,
    "gemini-3.5-flash-lite",
  ],
};

const TEXT_ONLY_IMAGE_MODELS = new Set<string>([MODEL_IDS.GROQ_GPT_OSS_120B, MODEL_IDS.GLM_52]);

const SMART_SEARCH_MAX_PROB = 0.35;
const SMART_SEARCH_MIN_CONFIDENCE = 0.65;

function hasEnv(key: string): boolean {
  const value = process.env[key];
  return typeof value === "string" && value.trim().length > 0;
}

export function hasProviderCredentials(providerId: SelectableModel["providerId"]): boolean {
  switch (providerId) {
    case "gemini":
      return hasEnv("GEMINI_API_KEY") || hasEnv("GOOGLE_API_KEY");
    case "anthropic":
      return hasEnv("ANTHROPIC_API_KEY") || hasEnv("OPENROUTER_API_KEY");
    case "openuncensored":
      return hasEnv("OPENUNCENSORED_API_KEY");
    case "venice":
      return hasEnv("VENICE_API_KEY");
    case "groq":
      return hasEnv("GROQ_API_KEY") || hasEnv("LLAMA3_API_KEY");
    case "grok":
    case "openrouter-pay":
    case "openrouter-free":
      return hasEnv("OPENROUTER_API_KEY");
    case "openai":
      return hasEnv("OPENAI_API_KEY");
    case "deepseek":
      return hasEnv("DEEPSEEK_API_KEY");
    case "local":
      return false;
  }
}

/**
 * Returns true only for models that actually execute a server-side web search tool
 * (Gemini native googleSearch or Direct Anthropic web_search_20250305 when ANTHROPIC_API_KEY is set).
 */
export function modelExecutesServerWebSearch(modelId: string): boolean {
  const normalized = normalizeModelForApi(modelId).toLowerCase();
  if (!normalized || isStrataLocalModel(normalized) || isOpenUncensoredModel(normalized)) {
    return false;
  }
  if (normalized.startsWith("gemini-")) return true;
  if (normalized.startsWith("claude-") && hasEnv("ANTHROPIC_API_KEY")) return true;
  if (isVeniceModel(normalized) && hasEnv("VENICE_API_KEY")) return true;
  return false;
}

export function deriveTurnMediaRequirements(
  files: Pick<FileRow, "mime_type" | "kind">[],
  googleLinks: Pick<ParsedGoogleWorkspaceLink, "kind">[]
): TurnMediaRequirements {
  let hasAudioOrVideo = false;
  let hasPdfOrGoogleDocPdf = false;
  let hasImage = false;

  for (const file of files) {
    const mime = (file.mime_type || "").toLowerCase();
    const fileKind = (file.kind || "").toLowerCase();
    if (
      fileKind === "audio" ||
      fileKind === "video" ||
      mime.startsWith("audio/") ||
      mime.startsWith("video/")
    ) {
      hasAudioOrVideo = true;
    } else if (mime === "application/pdf") {
      hasPdfOrGoogleDocPdf = true;
    } else if (fileKind === "image" || mime.startsWith("image/")) {
      hasImage = true;
    }
  }

  for (const link of googleLinks) {
    if (link.kind === "document" || link.kind === "presentation") {
      hasPdfOrGoogleDocPdf = true;
    }
  }

  return { hasAudioOrVideo, hasPdfOrGoogleDocPdf, hasImage };
}

function modelSupportsImageInput(model: SelectableModel): boolean {
  if (model.providerId === "openuncensored") {
    return modelSupportsOpenUncensoredVision(model.id);
  }
  if (model.providerId === "venice") {
    return modelSupportsVision(model.id);
  }
  return !TEXT_ONLY_IMAGE_MODELS.has(model.id);
}

function buildEligibleModels(
  allowedModels: string[],
  media: TurnMediaRequirements | undefined
): SelectableModel[] {
  if (allowedModels.length === 0) return [];
  const allowedNormalized = new Set(allowedModels.map((m) => normalizeModelForApi(m)));
  const allowedCoerced = new Set(allowedModels.map((m) => coerceStoredModel(m)));

  return SELECTABLE_MODELS.filter((m) => {
    if (m.category === "local" || m.providerId === "local") return false;
    const isAllowed =
      allowedModels.includes(m.id) ||
      allowedNormalized.has(normalizeModelForApi(m.id)) ||
      allowedCoerced.has(coerceStoredModel(m.id));
    if (!isAllowed || !hasProviderCredentials(m.providerId)) return false;
    if (media?.hasAudioOrVideo && m.providerId !== "gemini") return false;
    if (media?.hasPdfOrGoogleDocPdf && getModelPdfCapability(m.id) === "text-only") return false;
    if (media?.hasImage && !modelSupportsImageInput(m)) return false;
    return true;
  });
}

function filterByWebSearchConstraint(
  candidates: SelectableModel[],
  alwaysSearch: boolean,
  requiresServerWebSearch: boolean
): SelectableModel[] {
  if (alwaysSearch) {
    return candidates.filter((m) => m.providerId === "gemini");
  }
  if (requiresServerWebSearch) {
    return candidates.filter((m) => modelExecutesServerWebSearch(m.id));
  }
  return candidates;
}

function pickModelForTier(
  tier: AutoRouteTier,
  candidates: SelectableModel[]
): SelectableModel | null {
  if (candidates.length === 0) return null;
  const byId = new Map(candidates.map((m) => [m.id, m]));
  for (const preferredId of TIER_PREFERENCES[tier]) {
    const match = byId.get(preferredId);
    if (match) return match;
  }
  if (tier === "fast" || tier === "balanced") {
    return candidates.find((m) => m.category === "low-latency") ?? candidates[0];
  }
  return candidates.find((m) => m.category === "reasoning") ?? candidates[0];
}

function mapComplexityToThinkingLevel(
  modelId: string,
  tier: AutoRouteTier,
  complexityScore: number
): ThinkingLevel | undefined {
  const target: ThinkingLevel =
    complexityScore < 0.8
      ? "minimal"
      : complexityScore < 1.6
        ? "low"
        : complexityScore < 2.4
          ? "medium"
          : complexityScore >= 2.85 && tier === "deep_reasoning"
            ? "xhigh"
            : "high";

  if (modelSupportsThinking(modelId)) return clampGeminiThinkingLevel(modelId, target);
  if (modelSupportsClaudeThinking(modelId)) {
    return target === "minimal" ? "off" : target === "xhigh" ? "high" : target;
  }
  if (modelSupportsOpenUncensoredReasoningEffort(modelId)) {
    return target === "minimal" ? "off" : target === "medium" ? "high" : target;
  }
  if (isOpenRouterReasoningModel(modelId)) {
    if (isGLMModel(modelId)) return target === "minimal" ? "off" : "high";
    return target === "minimal" ? "off" : target === "xhigh" ? "high" : target;
  }
  return undefined;
}

function buildDecisionQuestions(
  shouldAutoRoute: boolean,
  shouldEvaluateWebSearch: boolean
): Record<string, DecisionQuestionSpec> {
  const questions: Record<string, DecisionQuestionSpec> = {};

  if (shouldAutoRoute) {
    questions.task_tier = {
      type: "choice",
      instructions: "Choose the single best capability tier for this user chat request.",
      criteria: {
        fast: "Short greeting, simple Q&A, quick translation, or basic reformatting.",
        balanced:
          "General explanation, moderate writing, everyday brainstorming, or standard summary.",
        deep_reasoning:
          "Hard math, logic proof, multi-step analysis, architecture tradeoff, or research synthesis.",
        coding:
          "Writing, debugging, refactoring, or explaining source code, SQL, scripts, or APIs.",
        creative: "Fiction writing, storytelling, character dialogue, poetry, or stylistic prose.",
      },
    };
    questions.complexity = {
      type: "score",
      instructions:
        "Rate the reasoning depth and cognitive complexity required to answer accurately.",
      criteria: [
        "0 - Trivial lookup, greeting, or single-step reply",
        "1 - Straightforward task requiring light structure",
        "2 - Multi-part problem needing careful planning or synthesis",
        "3 - Hard multi-step reasoning, deep debugging, or rigorous proof",
      ],
    };
  }

  if (shouldEvaluateWebSearch) {
    questions.needs_web_search = {
      type: "noul",
      instructions: "Does answering this message accurately require live or recent web search?",
      criteria: {
        true_description:
          "Current events, live prices/weather/scores, recent releases, latest library docs, or fact verification of time-sensitive claims.",
        false_description:
          "Timeless general knowledge, creative writing, translation, summarizing/editing user-provided text, or self-contained programming questions.",
      },
    };
  }

  return questions;
}

function isValidTier(value: string): value is AutoRouteTier {
  return (VALID_TIERS as readonly string[]).includes(value);
}

function resolveWebSearchDecision(
  answers: Parameters<typeof getNoulAnswer>[0],
  enableWebSearch: boolean,
  shouldEvaluateWebSearch: boolean
): { effectiveWebSearch: boolean; webSearchSmartSuppressed: boolean } {
  if (!shouldEvaluateWebSearch) {
    return { effectiveWebSearch: enableWebSearch, webSearchSmartSuppressed: false };
  }
  const ans = getNoulAnswer(answers, "needs_web_search");
  if (ans && ans.noul < SMART_SEARCH_MAX_PROB && ans.confidence >= SMART_SEARCH_MIN_CONFIDENCE) {
    return { effectiveWebSearch: false, webSearchSmartSuppressed: true };
  }
  return { effectiveWebSearch: enableWebSearch, webSearchSmartSuppressed: false };
}

/**
 * Resolves Auto Model/Thinking Router and Smart Web Search in a single Decisions API pass.
 * Strictly fail-open: preserves caller defaults when disabled, errored, timed out, or uneligible.
 */
export async function resolveChatTurnDecisions(
  params: ResolveChatTurnDecisionsParams
): Promise<ChatTurnDecisionResult> {
  const fallback: ChatTurnDecisionResult = {
    effectiveModel: params.currentModel,
    effectiveModelLimitTokens: params.currentModelLimitTokens,
    effectiveThinkingLevel: params.requestedThinkingLevel,
    effectiveWebSearch: params.webSearchConfig.enableWebSearch,
    webSearchSmartSuppressed: false,
  };
  if (params.isLocalModel || isStrataLocalModel(params.currentModel) || !isDecisionsApiEnabled()) {
    return fallback;
  }

  const eligibleBase = params.autoRouteEnabled
    ? buildEligibleModels(params.allowedModels, params.mediaRequirements)
    : [];
  const shouldAutoRoute = params.autoRouteEnabled && eligibleBase.length > 0;
  const shouldEvaluateWebSearch =
    params.webSearchConfig.enableWebSearch &&
    !params.webSearchConfig.alwaysSearch &&
    params.webSearchConfig.WEB_SEARCH_AVAILABLE &&
    (shouldAutoRoute || modelExecutesServerWebSearch(params.currentModel));
  if (!shouldAutoRoute && !shouldEvaluateWebSearch) return fallback;

  const evaluated = await evaluateDecisions({
    input: params.content.trim().slice(0, DECISIONS_DEFAULTS.CHAT_INPUT_MAX_CHARS),
    questions: buildDecisionQuestions(shouldAutoRoute, shouldEvaluateWebSearch),
    signal: params.signal,
  });
  if (!evaluated) return fallback;

  const searchState = resolveWebSearchDecision(
    evaluated.answers,
    params.webSearchConfig.enableWebSearch,
    shouldEvaluateWebSearch
  );
  const tierAns = shouldAutoRoute ? getChoiceAnswer(evaluated.answers, "task_tier") : null;
  if (!tierAns || !isValidTier(tierAns.choice)) {
    return { ...fallback, ...searchState };
  }

  const requiresServerWebSearch =
    searchState.effectiveWebSearch &&
    shouldEvaluateWebSearch &&
    !searchState.webSearchSmartSuppressed;
  const finalCandidates = filterByWebSearchConstraint(
    eligibleBase,
    params.webSearchConfig.alwaysSearch,
    requiresServerWebSearch
  );
  const selected = pickModelForTier(tierAns.choice, finalCandidates);
  if (!selected) return { ...fallback, ...searchState };

  const complexityScore = getScoreAnswer(evaluated.answers, "complexity")?.score ?? 1.5;
  const effectiveThinkingLevel = mapComplexityToThinkingLevel(
    selected.id,
    tierAns.choice,
    complexityScore
  );

  return {
    effectiveModel: selected.id,
    effectiveModelLimitTokens: getModelTokenLimit(selected.id),
    effectiveThinkingLevel,
    ...searchState,
    autoRouteMeta: {
      routedModel: selected.id,
      originalModel: coerceStoredModel(params.currentModel),
      ...(effectiveThinkingLevel ? { thinkingLevel: effectiveThinkingLevel } : {}),
      tier: tierAns.choice,
      complexityScore: Math.round(complexityScore * 100) / 100,
      confidence: Math.round(tierAns.confidence * 100) / 100,
    },
  };
}
