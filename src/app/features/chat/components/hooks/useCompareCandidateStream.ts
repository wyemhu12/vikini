"use client";

import {
  extractStreamHttpError,
  parseSSEEvent,
  requestChatStream,
  splitSSEFrames,
} from "@/lib/features/chat/streamProtocol";
import type { CompareCandidateError, CompareUsageStats } from "@/lib/features/chat/compareChat";

export interface CompareCandidateStreamCallbacks {
  onToken: (chunk: string) => void;
  onThinking: (chunk: string) => void;
  onModel: (resolvedModel: string) => void;
  onSources: (sources: unknown[]) => void;
  onRagSources: (sources: unknown[]) => void;
  onUrlContext: (urls: unknown[]) => void;
  onThoughtSignatures: (signatures: string[]) => void;
  onUsage: (usage: CompareUsageStats) => void;
  onEmptyAnswerNotice: (reason: "length" | "no_content") => void;
  onError: (err: CompareCandidateError) => void;
  onComplete: (latencyMs: number) => void;
  onAborted: (latencyMs: number) => void;
}

export interface RunCompareCandidateStreamParams {
  conversationId: string;
  content: string;
  clientMessageId: string;
  modelOverride: string;
  thinkingLevel?: string;
  strataSampling?: unknown;
  fileIds?: string[];
  signal: AbortSignal;
  isStale: () => boolean;
  callbacks: CompareCandidateStreamCallbacks;
}

function handleMetaEvent(
  data: NonNullable<ReturnType<typeof parseSSEEvent>>["data"],
  callbacks: CompareCandidateStreamCallbacks
): void {
  switch (data.type) {
    case "model": {
      const resolved =
        (typeof data.model === "string" && data.model) ||
        (typeof data.apiModel === "string" && data.apiModel) ||
        "";
      if (resolved) callbacks.onModel(resolved);
      break;
    }
    case "sources":
      if (Array.isArray(data.sources)) callbacks.onSources(data.sources);
      break;
    case "ragSources":
      if (Array.isArray(data.sources)) callbacks.onRagSources(data.sources);
      break;
    case "urlContext":
      if (Array.isArray(data.urls)) callbacks.onUrlContext(data.urls);
      break;
    case "thoughtSignatures":
      if (Array.isArray(data.thoughtSignatures)) {
        const clean = data.thoughtSignatures.filter(
          (item): item is string => typeof item === "string" && item.length > 0
        );
        if (clean.length > 0) callbacks.onThoughtSignatures(clean);
      }
      break;
    case "usageMetadata":
      callbacks.onUsage({
        ...(typeof data.promptTokenCount === "number"
          ? { promptTokenCount: data.promptTokenCount }
          : {}),
        ...(typeof data.candidatesTokenCount === "number"
          ? { candidatesTokenCount: data.candidatesTokenCount }
          : {}),
        ...(typeof data.thoughtsTokenCount === "number"
          ? { thoughtsTokenCount: data.thoughtsTokenCount }
          : {}),
        ...(typeof data.cachedContentTokenCount === "number"
          ? { cachedContentTokenCount: data.cachedContentTokenCount }
          : {}),
        ...(typeof data.totalTokenCount === "number"
          ? { totalTokenCount: data.totalTokenCount }
          : {}),
      });
      break;
    case "emptyAnswerNotice":
      if (data.reason === "length" || data.reason === "no_content") {
        callbacks.onEmptyAnswerNotice(data.reason);
      }
      break;
    default:
      break;
  }
}

export async function runCompareCandidateStream(
  params: RunCompareCandidateStreamParams
): Promise<void> {
  const startedAt = Date.now();
  const { callbacks, signal, isStale } = params;
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  let finished = false;
  let hadError = false;

  try {
    const fetchResult = await requestChatStream({
      conversationId: params.conversationId,
      content: params.content,
      clientMessageId: params.clientMessageId,
      regenerate: false,
      skipSaveUserMessage: true,
      skipTitleGeneration: true,
      ephemeral: true,
      modelOverride: params.modelOverride,
      thinkingLevel: params.thinkingLevel,
      strataSampling: params.strataSampling,
      fileIds: params.fileIds,
      autoRoute: false,
      signal,
    });

    if (isStale()) return;

    if (!fetchResult.ok) {
      hadError = true;
      callbacks.onError({
        message: fetchResult.error.message,
        code: fetchResult.error.code,
        status: fetchResult.error.status,
      });
      return;
    }

    reader = fetchResult.reader;
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      if (signal.aborted || isStale()) {
        if (!isStale()) callbacks.onAborted(Date.now() - startedAt);
        finished = true;
        return;
      }

      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      buffer += decoder.decode(value, { stream: true });
      const { frames, remainder } = splitSSEFrames(buffer);
      buffer = remainder;

      for (const frame of frames) {
        if (isStale()) return;
        const parsed = parseSSEEvent(frame);
        if (!parsed) continue;

        if (parsed.event === "token" && typeof parsed.data.t === "string") {
          callbacks.onToken(parsed.data.t);
        } else if (parsed.event === "thinking" && typeof parsed.data.thinking === "string") {
          callbacks.onThinking(parsed.data.thinking);
        } else if (parsed.event === "meta") {
          handleMetaEvent(parsed.data, callbacks);
        } else if (parsed.event === "error") {
          hadError = true;
          callbacks.onError({
            message:
              (typeof parsed.data.message === "string" && parsed.data.message) ||
              (typeof parsed.data.error === "string" && parsed.data.error) ||
              "Stream error",
            code: typeof parsed.data.code === "string" ? parsed.data.code : undefined,
            status: typeof parsed.data.status === "number" ? parsed.data.status : undefined,
          });
        } else if (parsed.event === "done") {
          finished = true;
          if (!hadError) {
            if (parsed.data.ok === false && signal.aborted) {
              callbacks.onAborted(Date.now() - startedAt);
            } else {
              callbacks.onComplete(Date.now() - startedAt);
            }
          }
        }
      }
    }

    if (!isStale() && !finished && !hadError) {
      if (signal.aborted) {
        callbacks.onAborted(Date.now() - startedAt);
      } else {
        callbacks.onComplete(Date.now() - startedAt);
      }
    }
  } catch (err: unknown) {
    if (isStale()) return;
    if (signal.aborted || (err instanceof Error && err.name === "AbortError")) {
      callbacks.onAborted(Date.now() - startedAt);
      return;
    }
    if (err instanceof Response) {
      const httpErr = await extractStreamHttpError(err);
      callbacks.onError({ message: httpErr.message, code: httpErr.code, status: httpErr.status });
      return;
    }
    callbacks.onError({
      message: err instanceof Error ? err.message : "Compare stream failed",
    });
  } finally {
    if (reader) {
      try {
        await reader.cancel();
      } catch {
        // Ignore cancel errors on already-closed streams
      }
      try {
        reader.releaseLock();
      } catch {
        // Ignore release errors
      }
    }
  }
}
