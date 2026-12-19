// lib/features/chat/compareChat.ts
// Pure helpers and shared types for Side-by-Side Dual-Model Compare Chat.

import {
  coerceStoredModel,
  isSelectableChatModelId,
  SELECTABLE_MODELS,
} from "@/lib/core/modelRegistry";

export function getCompareModelLabel(modelId: string): string {
  const canonical = coerceStoredModel(modelId);
  const found = SELECTABLE_MODELS.find((m) => m.id === canonical);
  return found?.name || modelId;
}

export type CompareCandidateSide = "a" | "b";
export type CompareCandidateStatus = "streaming" | "complete" | "aborted" | "error";

export interface CompareMeta {
  mode: "dual";
  partnerModel: string;
  side: CompareCandidateSide;
  latencyMs?: number;
}

export interface CompareUsageStats {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  cachedContentTokenCount?: number;
  totalTokenCount?: number;
}

export interface CompareCandidateError {
  message: string;
  code?: string;
  status?: number;
}

export interface CompareCandidateState {
  side: CompareCandidateSide;
  requestedModel: string;
  resolvedModel: string;
  clientMessageId: string;
  status: CompareCandidateStatus;
  content: string;
  reasoning: string;
  sources: unknown[];
  ragSources: unknown[];
  urlContext: unknown[];
  thoughtSignatures: string[];
  usage?: CompareUsageStats;
  emptyAnswerReason?: "length" | "no_content";
  error?: CompareCandidateError;
  startedAt: number;
  latencyMs?: number;
}

export interface CompareTurnState {
  epoch: number;
  conversationId: string;
  prompt: string;
  userClientMessageId: string;
  candidates: { a: CompareCandidateState; b: CompareCandidateState };
  committingSide: CompareCandidateSide | null;
}

export const COMPARE_MODEL_B_STORAGE_KEY = "vikini.compareModelB";

export function pickDefaultCompareModelB(
  modelA: string,
  allowedModelIds: readonly string[],
  preferredModelB?: string | null
): string | null {
  const validCandidates = allowedModelIds.filter((id) => isSelectableChatModelId(id));
  if (preferredModelB && preferredModelB !== modelA && validCandidates.includes(preferredModelB)) {
    return preferredModelB;
  }
  const fallback = validCandidates.find((id) => id !== modelA);
  return fallback ?? null;
}

export type ComparePairValidation =
  | { ok: true; modelA: string; modelB: string }
  | { ok: false; reason: "invalid_model_a" | "invalid_model_b" | "duplicate_models" };

export function validateComparePair(
  modelA: string | null | undefined,
  modelB: string | null | undefined
): ComparePairValidation {
  if (!modelA || !isSelectableChatModelId(modelA)) {
    return { ok: false, reason: "invalid_model_a" };
  }
  if (!modelB || !isSelectableChatModelId(modelB)) {
    return { ok: false, reason: "invalid_model_b" };
  }
  if (modelA === modelB) {
    return { ok: false, reason: "duplicate_models" };
  }
  return { ok: true, modelA, modelB };
}

export function createInitialCandidateState(
  side: CompareCandidateSide,
  model: string,
  clientMessageId: string,
  startedAt: number
): CompareCandidateState {
  return {
    side,
    requestedModel: model,
    resolvedModel: model,
    clientMessageId,
    status: "streaming",
    content: "",
    reasoning: "",
    sources: [],
    ragSources: [],
    urlContext: [],
    thoughtSignatures: [],
    startedAt,
  };
}

export function canChooseCandidate(candidate: CompareCandidateState): boolean {
  if (candidate.status === "error") return false;
  return candidate.content.trim().length > 0 || candidate.reasoning.trim().length > 0;
}

export function buildUserPromptPayload(params: {
  conversationId: string;
  content: string;
  clientMessageId: string;
  fileIds?: string[];
}): Record<string, unknown> {
  return {
    conversationId: params.conversationId,
    role: "user",
    content: params.content,
    clientMessageId: params.clientMessageId,
    ...(params.fileIds && params.fileIds.length > 0 ? { fileIds: params.fileIds } : {}),
  };
}

export function buildWinnerMessagePayload(params: {
  conversationId: string;
  winner: CompareCandidateState;
  partner: CompareCandidateState;
}): Record<string, unknown> {
  const { conversationId, winner, partner } = params;
  const isPartial = winner.status === "aborted";
  const meta: Record<string, unknown> = {
    model: winner.resolvedModel || winner.requestedModel,
    status: isPartial ? "aborted" : "complete",
    ...(isPartial ? { isPartial: true, aborted: true } : {}),
    ...(winner.reasoning.trim().length > 0 ? { reasoning: winner.reasoning } : {}),
    ...(winner.emptyAnswerReason ? { emptyAnswerReason: winner.emptyAnswerReason } : {}),
    ...(winner.sources.length > 0 ? { sources: winner.sources } : {}),
    ...(winner.urlContext.length > 0 ? { urlContext: winner.urlContext } : {}),
    ...(winner.ragSources.length > 0 ? { ragSources: winner.ragSources } : {}),
    ...(winner.thoughtSignatures.length > 0
      ? { thoughtSignatures: winner.thoughtSignatures.slice(0, 20) }
      : {}),
    ...(winner.usage?.promptTokenCount !== undefined
      ? { promptTokenCount: winner.usage.promptTokenCount }
      : {}),
    ...(winner.usage?.candidatesTokenCount !== undefined
      ? { candidatesTokenCount: winner.usage.candidatesTokenCount }
      : {}),
    ...(winner.usage?.thoughtsTokenCount !== undefined
      ? { thoughtsTokenCount: winner.usage.thoughtsTokenCount }
      : {}),
    ...(winner.usage?.cachedContentTokenCount !== undefined
      ? { cachedContentTokenCount: winner.usage.cachedContentTokenCount }
      : {}),
    ...(winner.usage?.totalTokenCount !== undefined
      ? { totalTokenCount: winner.usage.totalTokenCount }
      : {}),
    compare: {
      mode: "dual",
      partnerModel: partner.resolvedModel || partner.requestedModel,
      side: winner.side,
      ...(winner.latencyMs !== undefined ? { latencyMs: winner.latencyMs } : {}),
    } satisfies CompareMeta,
  };

  return {
    conversationId,
    role: "assistant",
    content: winner.content,
    clientMessageId: winner.clientMessageId,
    meta,
  };
}

export function computeRemainingDailyQuota(payload: unknown): number | null {
  if (typeof payload !== "object" || payload === null) return null;
  const data = (payload as { data?: unknown }).data;
  if (typeof data !== "object" || data === null) return null;

  const currentUser = (data as { currentUser?: unknown }).currentUser;
  const ranks = (data as { ranks?: unknown }).ranks;
  if (typeof currentUser !== "object" || currentUser === null || !Array.isArray(ranks)) {
    return null;
  }

  const rank = (currentUser as { rank?: unknown }).rank;
  const used = (currentUser as { dailyMessagesUsed?: unknown }).dailyMessagesUsed;
  if (typeof rank !== "string" || typeof used !== "number" || !Number.isFinite(used)) {
    return null;
  }

  const matched = ranks.find(
    (entry) =>
      typeof entry === "object" && entry !== null && (entry as { rank?: unknown }).rank === rank
  ) as { dailyMessageLimit?: unknown } | undefined;

  if (!matched || typeof matched.dailyMessageLimit !== "number") return null;
  if (matched.dailyMessageLimit < 0) return null; // unlimited
  return Math.max(0, matched.dailyMessageLimit - used);
}
