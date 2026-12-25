// /lib/features/novelcrafter/novelcrafterStreamRunner.server.ts
// Standalone multi-provider SSE stream orchestrator for Novelcrafter Studio.

import { normalizeModelForApi, SELECTABLE_MODELS } from "@/lib/core/modelRegistry";
import { CLAUDE_API_MODELS, MODEL_IDS } from "@/lib/utils/constants";
import { logger } from "@/lib/utils/logger";
import { streamStrataProvider } from "./novelcrafterStrataProvider.server";
import { buildNovelcrafterUserPrompt } from "./promptBuilder";
import {
  consumeOpenAICompatibleChunks,
  resolveNovelcrafterExecutionProfile,
  streamAnthropicProvider,
  streamGeminiProvider,
  streamOpenAICompatibleProvider,
} from "./streamProviders.server";
import {
  createStreamTimeoutGuard,
  formatNovelcrafterStreamErrorPayload,
  formatRedactedStreamLogError,
  formatSseEvent,
  normalizeFinishReason,
  raceWithAbortSignal,
  resolveNovelcrafterRouting,
  resolveNovelcrafterStreamTimeouts,
  type EmitModelOutputFn,
  type NovelcrafterSseEventType,
  type NovelcrafterStreamFinishReason,
  type ResolvedNovelcrafterRouting,
} from "./streamRouting.server";
import type { NovelcrafterStreamRequest } from "./types";

export {
  consumeOpenAICompatibleChunks,
  formatSseEvent,
  normalizeFinishReason,
  resolveNovelcrafterRouting,
  type EmitModelOutputFn,
  type NovelcrafterSseEventType,
  type NovelcrafterStreamFinishReason,
  type ResolvedNovelcrafterRouting,
};

const streamLogger = logger.withContext("novelcrafterStreamRunner");

export interface RunNovelcrafterStreamOptions {
  userId: string;
  request: NovelcrafterStreamRequest;
  signal?: AbortSignal;
  /** Optional user-supplied Gemini BYOK API key (forwarded to Gemini provider only). */
  geminiApiKey?: string;
  onFirstModelOutput?: () => void;
  onStreamComplete?: () => Promise<void> | void;
}

export function runNovelcrafterStream({
  userId,
  request,
  signal,
  geminiApiKey,
  onFirstModelOutput,
  onStreamComplete,
}: RunNovelcrafterStreamOptions): ReadableStream<Uint8Array> {
  const normalizedModel = normalizeModelForApi(request.model);
  const modelMeta = SELECTABLE_MODELS.find((m) => m.id === normalizedModel);
  const providerId = modelMeta?.providerId ?? "gemini";

  const openRouterMap = CLAUDE_API_MODELS.OPENROUTER as Record<string, string>;
  const routedModel =
    providerId === "anthropic" && !process.env.ANTHROPIC_API_KEY
      ? openRouterMap[normalizedModel] ||
        openRouterMap[MODEL_IDS.CLAUDE_HAIKU_55] ||
        normalizedModel
      : normalizedModel;

  const userPrompt = buildNovelcrafterUserPrompt({ ...request, model: normalizedModel });
  const executionProfile = resolveNovelcrafterExecutionProfile(request);
  const streamAc = new AbortController();
  let isClosed = false;
  let isClientAborted = false;

  const onExternalAbort = () => {
    isClientAborted = true;
    streamAc.abort();
  };
  if (signal) {
    if (signal.aborted) {
      isClientAborted = true;
      streamAc.abort();
    } else {
      signal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const timeoutGuard = createStreamTimeoutGuard({
        controller: streamAc,
        ...resolveNovelcrafterStreamTimeouts(request),
      });
      let hasEmittedFirstOutput = false;
      const safeEnqueue = (chunk: Uint8Array, opts?: { allowOnTimeout?: boolean }) => {
        if (isClosed) return;
        if (streamAc.signal.aborted && !opts?.allowOnTimeout) return;
        try {
          controller.enqueue(chunk);
        } catch {
          // Stream was already closed/cancelled by the client.
          isClosed = true;
        }
      };

      const emitModelOutput: EmitModelOutputFn = (type, content) => {
        if (!content || isClosed || streamAc.signal.aborted) return;
        timeoutGuard.touch();
        if (type === "token" && !hasEmittedFirstOutput) {
          hasEmittedFirstOutput = true;
          try {
            onFirstModelOutput?.();
          } catch (cbErr: unknown) {
            streamLogger.warn(
              "onFirstModelOutput callback failed:",
              cbErr instanceof Error ? cbErr.message : "unknown"
            );
          }
        }
        safeEnqueue(formatSseEvent(type, { t: content }));
      };

      try {
        if (streamAc.signal.aborted) {
          return;
        }

        const { systemInstruction, gemName, personaName } = await raceWithAbortSignal(
          resolveNovelcrafterRouting(userId, request.feature, request.routing),
          streamAc.signal
        );

        const postRouteTimeout = timeoutGuard.getTimeoutError();
        if (postRouteTimeout) throw postRouteTimeout;
        if (streamAc.signal.aborted) {
          return;
        }

        safeEnqueue(
          formatSseEvent("meta", {
            model: normalizedModel,
            routedModel,
            gemName,
            personaName,
            feature: request.feature,
          })
        );

        const runProvider = (): Promise<NovelcrafterStreamFinishReason> => {
          if (providerId === "gemini") {
            return streamGeminiProvider(
              normalizedModel,
              systemInstruction,
              userPrompt,
              emitModelOutput,
              streamAc.signal,
              {
                thinkingMode: executionProfile.thinkingMode,
                ...(geminiApiKey ? { geminiApiKey } : {}),
              }
            );
          }
          if (providerId === "anthropic") {
            if (process.env.ANTHROPIC_API_KEY) {
              return streamAnthropicProvider(
                normalizedModel,
                systemInstruction,
                userPrompt,
                emitModelOutput,
                streamAc.signal,
                { thinkingMode: executionProfile.thinkingMode }
              );
            }
            streamLogger.info(
              `ANTHROPIC_API_KEY not set. Routing Claude model "${normalizedModel}" via OpenRouter ("${routedModel}").`
            );
            return streamOpenAICompatibleProvider(
              "openrouter-pay",
              routedModel,
              systemInstruction,
              userPrompt,
              emitModelOutput,
              streamAc.signal,
              { thinkingMode: executionProfile.thinkingMode }
            );
          }
          if (providerId === "local") {
            return streamStrataProvider({
              systemInstruction,
              userPrompt,
              emitModelOutput,
              signal: streamAc.signal,
              thinkingLevel: executionProfile.strataThinkingLevel,
              sampling: { mode: executionProfile.strataSamplingMode },
            });
          }
          return streamOpenAICompatibleProvider(
            providerId,
            normalizedModel,
            systemInstruction,
            userPrompt,
            emitModelOutput,
            streamAc.signal,
            {
              thinkingMode: executionProfile.thinkingMode,
              temperature: executionProfile.temperature,
              alwaysOnReasoningMinTemperature: executionProfile.alwaysOnReasoningMinTemperature,
            }
          );
        };

        const finishReason = await raceWithAbortSignal(runProvider(), streamAc.signal);
        // Prevent mid-stream timeout swallow when a provider breaks cleanly on signal.aborted.
        const timeoutErr = timeoutGuard.getTimeoutError();
        if (timeoutErr) throw timeoutErr;

        if (!streamAc.signal.aborted && !isClosed) {
          safeEnqueue(
            formatSseEvent("done", {
              model: normalizedModel,
              routedModel,
              feature: request.feature,
              finishReason,
            })
          );
        }
      } catch (err: unknown) {
        const timeoutErr = timeoutGuard.getTimeoutError();
        const effectiveErr = timeoutErr ?? err;
        if (!isClientAborted && !isClosed && (!streamAc.signal.aborted || timeoutErr !== null)) {
          streamLogger.error(
            "Novelcrafter stream failed:",
            formatRedactedStreamLogError(effectiveErr)
          );
          const payload = formatNovelcrafterStreamErrorPayload(effectiveErr, providerId);
          safeEnqueue(formatSseEvent("error", payload), {
            allowOnTimeout: timeoutErr !== null,
          });
        }
      } finally {
        timeoutGuard.dispose();
        if (signal) {
          signal.removeEventListener("abort", onExternalAbort);
        }
        try {
          await onStreamComplete?.();
        } catch (completeErr: unknown) {
          streamLogger.error("onStreamComplete failed:", completeErr);
        }
        if (!isClosed) {
          isClosed = true;
          try {
            controller.close();
          } catch {
            // Stream may already be closed
          }
        }
      }
    },
    cancel() {
      isClientAborted = true;
      isClosed = true;
      streamAc.abort();
    },
  });
}
