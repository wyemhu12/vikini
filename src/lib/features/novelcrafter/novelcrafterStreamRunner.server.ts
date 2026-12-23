// /lib/features/novelcrafter/novelcrafterStreamRunner.server.ts
// Standalone multi-provider SSE stream orchestrator for Novelcrafter Studio.

import { formatRedactedError, redactApiSecrets } from "@/lib/core/byokHelpers";
import { classifyOpenUncensoredError } from "@/lib/core/openUncensoredHelpers";
import { normalizeModelForApi, SELECTABLE_MODELS } from "@/lib/core/modelRegistry";
import { CLAUDE_API_MODELS, MODEL_IDS } from "@/lib/utils/constants";
import { sanitizeError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import { streamStrataProvider } from "./novelcrafterStrataProvider.server";
import { buildNovelcrafterUserPrompt } from "./promptBuilder";
import {
  consumeOpenAICompatibleChunks,
  streamAnthropicProvider,
  streamGeminiProvider,
  streamOpenAICompatibleProvider,
} from "./streamProviders.server";
import {
  formatSseEvent,
  normalizeFinishReason,
  resolveNovelcrafterRouting,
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
  const streamAc = new AbortController();
  let isClosed = false;

  const onExternalAbort = () => {
    streamAc.abort();
  };
  if (signal) {
    if (signal.aborted) {
      streamAc.abort();
    } else {
      signal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      let hasEmittedFirstOutput = false;
      const safeEnqueue = (chunk: Uint8Array) => {
        if (isClosed || streamAc.signal.aborted) return;
        try {
          controller.enqueue(chunk);
        } catch {
          // Stream was already closed/cancelled by the client.
          isClosed = true;
        }
      };

      const emitModelOutput: EmitModelOutputFn = (type, content) => {
        if (!content || isClosed || streamAc.signal.aborted) return;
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

        const { systemInstruction, gemName, personaName } = await resolveNovelcrafterRouting(
          userId,
          request.feature,
          request.routing
        );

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

        let finishReason: NovelcrafterStreamFinishReason = "stop";

        if (providerId === "gemini") {
          finishReason = await streamGeminiProvider(
            normalizedModel,
            systemInstruction,
            userPrompt,
            emitModelOutput,
            streamAc.signal,
            geminiApiKey ? { geminiApiKey } : undefined
          );
        } else if (providerId === "anthropic") {
          if (process.env.ANTHROPIC_API_KEY) {
            finishReason = await streamAnthropicProvider(
              normalizedModel,
              systemInstruction,
              userPrompt,
              emitModelOutput,
              streamAc.signal
            );
          } else {
            streamLogger.info(
              `ANTHROPIC_API_KEY not set. Routing Claude model "${normalizedModel}" via OpenRouter ("${routedModel}").`
            );
            finishReason = await streamOpenAICompatibleProvider(
              "openrouter-pay",
              routedModel,
              systemInstruction,
              userPrompt,
              emitModelOutput,
              streamAc.signal
            );
          }
        } else if (providerId === "local") {
          finishReason = await streamStrataProvider({
            systemInstruction,
            userPrompt,
            emitModelOutput,
            signal: streamAc.signal,
          });
        } else {
          finishReason = await streamOpenAICompatibleProvider(
            providerId,
            normalizedModel,
            systemInstruction,
            userPrompt,
            emitModelOutput,
            streamAc.signal
          );
        }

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
        if (!streamAc.signal.aborted && !isClosed) {
          streamLogger.error("Novelcrafter stream failed:", formatRedactedError(err));
          if (providerId === "openuncensored") {
            const classified = classifyOpenUncensoredError(err);
            safeEnqueue(
              formatSseEvent("error", {
                message: redactApiSecrets(classified.message),
                code: classified.code,
              })
            );
          } else {
            const safeMsg = redactApiSecrets(sanitizeError(err, true));
            safeEnqueue(
              formatSseEvent("error", {
                message: safeMsg,
                code: "STREAM_ERROR",
              })
            );
          }
        }
      } finally {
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
      isClosed = true;
      streamAc.abort();
    },
  });
}
