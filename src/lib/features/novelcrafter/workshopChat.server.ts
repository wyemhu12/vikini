// /lib/features/novelcrafter/workshopChat.server.ts
// Multi-provider SSE stream runner for Workshop Chat using the "brainstorm" routing slot (Phase 4).

import { formatRedactedError, redactApiSecrets } from "@/lib/core/byokHelpers";
import { normalizeModelForApi, SELECTABLE_MODELS } from "@/lib/core/modelRegistry";
import { classifyOpenUncensoredError } from "@/lib/core/openUncensoredHelpers";
import { CLAUDE_API_MODELS, MODEL_IDS } from "@/lib/utils/constants";
import { sanitizeError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import { streamStrataProvider } from "./novelcrafterStrataProvider.server";
import {
  streamAnthropicProvider,
  streamGeminiProvider,
  streamOpenAICompatibleProvider,
} from "./streamProviders.server";
import {
  formatSseEvent,
  resolveNovelcrafterRouting,
  type EmitModelOutputFn,
  type NovelcrafterStreamFinishReason,
} from "./streamRouting.server";
import { buildWorkshopChatPrompt, type WorkshopChatRequest } from "./workshopChatPrompt";

const workshopLogger = logger.withContext("workshopChat");

export interface RunWorkshopChatStreamOptions {
  userId: string;
  request: WorkshopChatRequest;
  signal?: AbortSignal;
  /** Optional user-supplied Gemini BYOK API key (forwarded to Gemini provider only). */
  geminiApiKey?: string;
  onFirstModelOutput?: () => void;
  onStreamComplete?: () => Promise<void> | void;
}

export function runWorkshopChatStream({
  userId,
  request,
  signal,
  geminiApiKey,
  onFirstModelOutput,
  onStreamComplete,
}: RunWorkshopChatStreamOptions): ReadableStream<Uint8Array> {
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

  const userPrompt = buildWorkshopChatPrompt(request);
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
            workshopLogger.warn(
              "onFirstModelOutput callback failed:",
              cbErr instanceof Error ? cbErr.message : "unknown"
            );
          }
        }
        safeEnqueue(formatSseEvent(type, { t: content }));
      };

      try {
        if (streamAc.signal.aborted) return;

        const { systemInstruction, gemName, personaName } = await resolveNovelcrafterRouting(
          userId,
          "brainstorm",
          request.routing
        );

        if (streamAc.signal.aborted) return;

        safeEnqueue(
          formatSseEvent("meta", {
            model: normalizedModel,
            routedModel,
            gemName,
            personaName,
            feature: "brainstorm",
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
              feature: "brainstorm",
              finishReason,
            })
          );
        }
      } catch (err: unknown) {
        if (!streamAc.signal.aborted && !isClosed) {
          workshopLogger.error("Workshop chat stream failed:", formatRedactedError(err));
          if (providerId === "openuncensored") {
            const classified = classifyOpenUncensoredError(err);
            safeEnqueue(
              formatSseEvent("error", {
                message: redactApiSecrets(classified.message),
                code: classified.code,
              })
            );
          } else {
            safeEnqueue(
              formatSseEvent("error", {
                message: redactApiSecrets(sanitizeError(err, true)),
                code: "STREAM_ERROR",
              })
            );
          }
        }
      } finally {
        if (signal) signal.removeEventListener("abort", onExternalAbort);
        try {
          await onStreamComplete?.();
        } catch (completeErr: unknown) {
          workshopLogger.error("onStreamComplete failed:", completeErr);
        }
        if (!isClosed) {
          isClosed = true;
          try {
            controller.close();
          } catch {
            // Stream already closed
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
