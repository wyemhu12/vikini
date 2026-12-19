"use client";

import {
  COMPARE_MODEL_B_STORAGE_KEY,
  computeRemainingDailyQuota,
  type CompareCandidateSide,
  type CompareCandidateState,
} from "@/lib/features/chat/compareChat";
import type { ChatFrontendMessage } from "@/lib/features/chat/streamProtocol";
import { logger } from "@/lib/utils/logger";
import type { CompareCandidateStreamCallbacks } from "./useCompareCandidateStream";

export function readStoredModelB(): string | null {
  try {
    return localStorage.getItem(COMPARE_MODEL_B_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function writeStoredModelB(modelId: string): void {
  try {
    localStorage.setItem(COMPARE_MODEL_B_STORAGE_KEY, modelId);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export async function checkQuotaForDualCompare(): Promise<"ok" | "insufficient"> {
  try {
    const res = await fetch("/api/features/limits", { cache: "no-store" });
    if (!res.ok) return "ok"; // fail-open (server enforces quota)
    const json: unknown = await res.json();
    const remaining = computeRemainingDailyQuota(json);
    return remaining !== null && remaining < 2 ? "insufficient" : "ok";
  } catch (err: unknown) {
    logger.warn("[compareChat] Quota pre-check failed (fail-open):", err);
    return "ok";
  }
}

export async function postCompareMessage(
  payload: Record<string, unknown>,
  fallbackErrorMessage: string
): Promise<ChatFrontendMessage> {
  const res = await fetch("/api/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => null)) as {
    success?: boolean;
    data?: { message?: ChatFrontendMessage };
    error?: { message?: string };
  } | null;
  if (!res.ok || !json?.success || !json.data?.message) {
    throw new Error(json?.error?.message || fallbackErrorMessage);
  }
  return json.data.message;
}

export function buildCandidateStreamCallbacks(
  epoch: number,
  side: CompareCandidateSide,
  patchCandidate: (
    epoch: number,
    side: CompareCandidateSide,
    updater: (c: CompareCandidateState) => CompareCandidateState
  ) => void
): CompareCandidateStreamCallbacks {
  return {
    onToken: (chunk) => patchCandidate(epoch, side, (c) => ({ ...c, content: c.content + chunk })),
    onThinking: (chunk) =>
      patchCandidate(epoch, side, (c) => ({ ...c, reasoning: c.reasoning + chunk })),
    onModel: (resolvedModel) => patchCandidate(epoch, side, (c) => ({ ...c, resolvedModel })),
    onSources: (sources) => patchCandidate(epoch, side, (c) => ({ ...c, sources })),
    onRagSources: (ragSources) => patchCandidate(epoch, side, (c) => ({ ...c, ragSources })),
    onUrlContext: (urlContext) => patchCandidate(epoch, side, (c) => ({ ...c, urlContext })),
    onThoughtSignatures: (thoughtSignatures) =>
      patchCandidate(epoch, side, (c) => ({ ...c, thoughtSignatures })),
    onUsage: (usage) => patchCandidate(epoch, side, (c) => ({ ...c, usage })),
    onEmptyAnswerNotice: (reason) =>
      patchCandidate(epoch, side, (c) => ({ ...c, emptyAnswerReason: reason })),
    onError: (error) => patchCandidate(epoch, side, (c) => ({ ...c, status: "error", error })),
    onComplete: (latencyMs) =>
      patchCandidate(epoch, side, (c) => ({ ...c, status: "complete", latencyMs })),
    onAborted: (latencyMs) =>
      patchCandidate(epoch, side, (c) => ({ ...c, status: "aborted", latencyMs })),
  };
}
