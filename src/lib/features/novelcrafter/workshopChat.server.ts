// /lib/features/novelcrafter/workshopChat.server.ts
// Multi-provider SSE stream runner for Workshop Chat using the "brainstorm" routing slot (Phase 4).

import { normalizeModelForApi, SELECTABLE_MODELS } from "@/lib/core/modelRegistry";
import { CLAUDE_API_MODELS, MODEL_IDS } from "@/lib/utils/constants";
import { logger } from "@/lib/utils/logger";
import { streamStrataProvider } from "./novelcrafterStrataProvider.server";
import {
  streamAnthropicProvider,
  streamGeminiProvider,
  streamOpenAICompatibleProvider,
} from "./streamProviders.server";
import {
  createStreamTimeoutGuard,
  formatNovelcrafterStreamErrorPayload,
  formatRedactedStreamLogError,
  formatSseEvent,
  raceWithAbortSignal,
  resolveNovelcrafterRouting,
  type EmitModelOutputFn,
  type NovelcrafterStreamFinishReason,
} from "./streamRouting.server";
import { buildWorkshopChatMessages, type WorkshopChatRequest } from "./workshopChatPrompt";

const workshopLogger = logger.withContext("workshopChat");
const WORKSHOP_CHAT_TEMPERATURE = 0.8;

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

  const { messages, latestUserPrompt } = buildWorkshopChatMessages(request);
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
      const timeoutGuard = createStreamTimeoutGuard({ controller: streamAc });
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

        const { systemInstruction, gemName, personaName } = await raceWithAbortSignal(
          resolveNovelcrafterRouting(userId, "brainstorm", request.routing),
          streamAc.signal
        );

        const postRouteTimeout = timeoutGuard.getTimeoutError();
        if (postRouteTimeout) throw postRouteTimeout;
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

        const runProvider = (): Promise<NovelcrafterStreamFinishReason> => {
          if (providerId === "gemini") {
            return streamGeminiProvider(
              normalizedModel,
              systemInstruction,
              latestUserPrompt,
              emitModelOutput,
              streamAc.signal,
              {
                messages,
                ...(geminiApiKey ? { geminiApiKey } : {}),
              }
            );
          }
          if (providerId === "anthropic") {
            if (process.env.ANTHROPIC_API_KEY) {
              return streamAnthropicProvider(
                normalizedModel,
                systemInstruction,
                latestUserPrompt,
                emitModelOutput,
                streamAc.signal,
                { messages }
              );
            }
            return streamOpenAICompatibleProvider(
              "openrouter-pay",
              routedModel,
              systemInstruction,
              latestUserPrompt,
              emitModelOutput,
              streamAc.signal,
              { messages }
            );
          }
          if (providerId === "local") {
            return streamStrataProvider({
              systemInstruction,
              userPrompt: latestUserPrompt,
              messages,
              emitModelOutput,
              signal: streamAc.signal,
              thinkingLevel: "low",
              sampling: { mode: "creative" },
            });
          }
          return streamOpenAICompatibleProvider(
            providerId,
            normalizedModel,
            systemInstruction,
            latestUserPrompt,
            emitModelOutput,
            streamAc.signal,
            {
              messages,
              temperature: WORKSHOP_CHAT_TEMPERATURE,
              alwaysOnReasoningMinTemperature: WORKSHOP_CHAT_TEMPERATURE,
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
              feature: "brainstorm",
              finishReason,
            })
          );
        }
      } catch (err: unknown) {
        const timeoutErr = timeoutGuard.getTimeoutError();
        const effectiveErr = timeoutErr ?? err;
        if (!isClientAborted && !isClosed && (!streamAc.signal.aborted || timeoutErr !== null)) {
          workshopLogger.error(
            "Workshop chat stream failed:",
            formatRedactedStreamLogError(effectiveErr)
          );
          const payload = formatNovelcrafterStreamErrorPayload(effectiveErr, providerId);
          safeEnqueue(formatSseEvent("error", payload), {
            allowOnTimeout: timeoutErr !== null,
          });
        }
      } finally {
        timeoutGuard.dispose();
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
      isClientAborted = true;
      isClosed = true;
      streamAc.abort();
    },
  });
}
