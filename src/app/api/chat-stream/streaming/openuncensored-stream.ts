// /app/api/chat-stream/streaming/openuncensored-stream.ts
import OpenAI from "openai";
import { modelSupportsOpenUncensoredVision } from "@/lib/core/modelRegistry";
import {
  buildOpenUncensoredRequestParams,
  classifyOpenUncensoredError,
  extractOpenUncensoredReasoning,
} from "@/lib/features/chat/openUncensoredHelpers";
import {
  balanceThinkTags,
  createThinkTagStreamSplitter,
  stripThinkTags,
} from "@/lib/features/chat/thinkTags";

import {
  StreamTimeoutError,
  type ChatStreamParams,
  type Message,
  type ThinkingLevel,
} from "./types";
import { sendEvent, getStreamTimeout, withTimeout, withIdleTimeout, streamLogger } from "./utils";
import { sendInitialMetaEvents, generateAndSendOptimisticTitle } from "./gemini-stream";
import { processPostStream } from "./post-processing";
import { sendThinkingChunk, accumulateReasoning } from "./reasoningStreamHelper.server";

interface GeminiPart {
  text?: string;
  inlineData?: { data: string; mimeType: string };
}

function mapContentsToOpenAIMessages(
  model: string,
  sysPrompt: string,
  contents: unknown[]
): OpenAI.Chat.Completions.ChatCompletionMessageParam[] {
  const allowVision = modelSupportsOpenUncensoredVision(model);

  return [
    { role: "system" as const, content: sysPrompt },
    ...(contents as Array<{ role: string; parts: GeminiPart[] }>)
      .map((m) => {
        const rawContent = m.parts.map((p) => p.text || "").join("");
        const isModel = m.role === "model";
        const cleanContent = isModel ? stripThinkTags(rawContent) : rawContent;

        const hasSupportedImages =
          allowVision &&
          !isModel &&
          m.parts.some((p) => Boolean(p.inlineData?.mimeType?.startsWith("image/")));

        if (hasSupportedImages) {
          const contentParts: Array<
            { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }
          > = [];
          if (cleanContent) {
            contentParts.push({ type: "text" as const, text: cleanContent });
          }
          for (const p of m.parts) {
            if (p.inlineData?.mimeType?.startsWith("image/")) {
              contentParts.push({
                type: "image_url" as const,
                image_url: {
                  url: `data:${p.inlineData.mimeType};base64,${p.inlineData.data}`,
                },
              });
            }
          }
          return {
            role: "user" as const,
            content: contentParts,
          };
        }

        return {
          role: isModel ? ("assistant" as const) : m.role,
          content: cleanContent,
        };
      })
      .filter((m) => {
        if (m.role === "assistant" && typeof m.content === "string") {
          return m.content.trim().length > 0;
        }
        return true;
      }),
  ] as OpenAI.Chat.Completions.ChatCompletionMessageParam[];
}

export function createOpenUncensoredStream(params: {
  ai: OpenAI;
  model: string;
  contents: unknown[];
  sysPrompt: string;
  thinkingLevel?: ThinkingLevel;
  gemMeta: ChatStreamParams["gemMeta"];
  modelMeta: ChatStreamParams["modelMeta"];
  createdConversation: unknown | null;
  shouldGenerateTitle: boolean;
  enableWebSearch: boolean;
  WEB_SEARCH_AVAILABLE: boolean;
  cookieWeb: string;
  userId: string;
  conversationId: string;
  content: string;
  contextMessages: Message[];
  appendToContext: ChatStreamParams["appendToContext"];
  upsertAssistantMessage: ChatStreamParams["upsertAssistantMessage"];
  setConversationAutoTitle: ChatStreamParams["setConversationAutoTitle"];
  generateOptimisticTitle: ChatStreamParams["generateOptimisticTitle"];
  generateFinalTitle: ChatStreamParams["generateFinalTitle"];
  clientMessageId?: string;
  signal?: AbortSignal;
  ragSources?: Array<{ filename: string; documentId: string; chunkId: string; similarity: number }>;
  initialUrlContext?: Array<{ retrievedUrl: string; status: string }>;
}): ReadableStream<Uint8Array> {
  const {
    ai,
    model,
    contents,
    sysPrompt,
    thinkingLevel,
    gemMeta,
    modelMeta,
    createdConversation,
    shouldGenerateTitle,
    enableWebSearch,
    WEB_SEARCH_AVAILABLE,
    cookieWeb,
    userId,
    conversationId,
    content,
    contextMessages,
    appendToContext,
    upsertAssistantMessage,
    setConversationAutoTitle,
    generateOptimisticTitle,
    generateFinalTitle,
    clientMessageId,
    signal,
    ragSources,
    initialUrlContext,
  } = params;

  const ac = new AbortController();
  let isCancelled = false;
  if (signal) {
    if (signal.aborted) {
      isCancelled = true;
      ac.abort();
    } else {
      signal.addEventListener(
        "abort",
        () => {
          isCancelled = true;
          ac.abort();
        },
        { once: true }
      );
    }
  }

  const acc = { full: "", reasoning: "" };
  let savedPartial = false;

  const savePartialOnce = async () => {
    if (savedPartial) return;
    savedPartial = true;
    const trimmed = acc.full.trim();
    const trimmedReasoning = acc.reasoning.trim();
    if (trimmed || trimmedReasoning) {
      const balanced = balanceThinkTags(trimmed);
      try {
        await upsertAssistantMessage({
          conversationId,
          userId,
          role: "assistant",
          content: balanced,
          meta: {
            isPartial: true,
            aborted: true,
            status: "aborted",
            model,
            clientMessageId,
            ...(trimmedReasoning ? { reasoning: trimmedReasoning } : {}),
            ...(initialUrlContext && initialUrlContext.length > 0
              ? { urlContext: initialUrlContext }
              : {}),
          },
        });
      } catch (saveErr) {
        streamLogger.error("Failed to save partial message in OpenUncensored safety net:", saveErr);
      }
    }
  };

  return new ReadableStream({
    cancel() {
      isCancelled = true;
      ac.abort();
    },
    async start(controller) {
      sendInitialMetaEvents(controller, {
        createdConversation,
        enableWebSearch,
        WEB_SEARCH_AVAILABLE,
        cookieWeb,
        gemMeta,
        modelMeta,
        model,
        ragSources,
        initialUrlContext,
      });

      await generateAndSendOptimisticTitle(
        controller,
        shouldGenerateTitle,
        content,
        conversationId,
        generateOptimisticTitle
      );

      let full = "";
      let fullReasoning = "";
      let streamFailed = false;
      let emptyAnswerReason: "length" | "no_content" | undefined;
      let promptTokens: number | undefined;
      let completionTokens: number | undefined;
      let totalTokens: number | undefined;
      let reasoningTokens: number | undefined;

      const thinkSplitter = createThinkTagStreamSplitter();

      try {
        const openAIMessages = mapContentsToOpenAIMessages(model, sysPrompt, contents);
        const timeoutMs = getStreamTimeout(model, thinkingLevel);
        const requestBody = buildOpenUncensoredRequestParams({
          model,
          messages: openAIMessages,
          thinkingLevel,
          maxTokens: modelMeta?.maxOutputTokens,
          includeUsage: true,
        });

        const streamPromise = ai.chat.completions.create(
          requestBody as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming,
          { signal: ac.signal }
        );

        const stream = await withTimeout(streamPromise, timeoutMs);
        const idleTimeoutMs = Math.max(timeoutMs / 2, 30_000);
        const guardedStream = withIdleTimeout(stream, idleTimeoutMs);

        let lastFinishReason: string | undefined;

        for await (const chunk of guardedStream) {
          if (isCancelled || ac.signal.aborted) {
            break;
          }

          const choice = chunk.choices?.[0];
          if (choice?.finish_reason) {
            lastFinishReason = choice.finish_reason;
          }

          const delta = (choice?.delta as Record<string, unknown>) || {};

          const reasoningDelta = extractOpenUncensoredReasoning(delta);
          if (reasoningDelta) {
            fullReasoning = accumulateReasoning(fullReasoning, reasoningDelta);
            acc.reasoning = fullReasoning;
            sendThinkingChunk(controller, reasoningDelta);
          }

          const rawContent = typeof delta.content === "string" ? delta.content : "";
          if (rawContent) {
            const split = thinkSplitter.push(rawContent);
            if (split.thinking) {
              fullReasoning = accumulateReasoning(fullReasoning, split.thinking);
              acc.reasoning = fullReasoning;
              sendThinkingChunk(controller, split.thinking);
            }
            if (split.content) {
              full += split.content;
              acc.full = full;
              sendEvent(controller, "token", { t: split.content });
            }
          }

          if (chunk.usage) {
            promptTokens = chunk.usage.prompt_tokens;
            completionTokens = chunk.usage.completion_tokens;
            totalTokens = chunk.usage.total_tokens;

            const usageAny = chunk.usage as unknown as Record<string, unknown>;
            if (typeof usageAny.reasoningTokens === "number") {
              reasoningTokens = usageAny.reasoningTokens;
            } else if (
              usageAny.completion_tokens_details &&
              typeof usageAny.completion_tokens_details === "object"
            ) {
              const details = usageAny.completion_tokens_details as Record<string, unknown>;
              if (typeof details.reasoning_tokens === "number") {
                reasoningTokens = details.reasoning_tokens;
              }
            }
          }
        }

        const flushed = thinkSplitter.flush();
        if (flushed.thinking) {
          fullReasoning = accumulateReasoning(fullReasoning, flushed.thinking);
          acc.reasoning = fullReasoning;
          if (!isCancelled && !ac.signal.aborted) {
            sendThinkingChunk(controller, flushed.thinking);
          }
        }
        if (flushed.content) {
          full += flushed.content;
          acc.full = full;
          if (!isCancelled && !ac.signal.aborted) {
            sendEvent(controller, "token", { t: flushed.content });
          }
        }

        if (!full.trim() && !fullReasoning.trim() && !isCancelled && !ac.signal.aborted) {
          streamLogger.warn(
            `OpenUncensored stream ended completely empty. model="${model}", finish_reason="${lastFinishReason}"`
          );
          sendEvent(controller, "error", {
            code: "empty_response",
            message: "Empty response from provider",
            status: 502,
          });
          sendEvent(controller, "done", { ok: false });
          try {
            controller.close();
          } catch {
            // Ignore if already closed
          }
          return;
        }

        if (!full.trim() && fullReasoning.trim()) {
          emptyAnswerReason = lastFinishReason === "length" ? "length" : "no_content";
          streamLogger.warn(
            `OpenUncensored stream ended with thinking deliberation only. model="${model}", finish_reason="${lastFinishReason}", reason="${emptyAnswerReason}"`
          );

          if (!isCancelled && !ac.signal.aborted) {
            sendEvent(controller, "meta", {
              type: "emptyAnswerNotice",
              reason: emptyAnswerReason,
            });
          }
        }

        if (totalTokens !== undefined) {
          sendEvent(controller, "meta", {
            type: "usageMetadata",
            promptTokenCount: promptTokens,
            candidatesTokenCount: completionTokens,
            thoughtsTokenCount: reasoningTokens,
            totalTokenCount: totalTokens,
          });
        }
      } catch (e: unknown) {
        streamFailed = true;
        const flushed = thinkSplitter.flush();
        if (flushed.thinking) {
          fullReasoning = accumulateReasoning(fullReasoning, flushed.thinking);
          acc.reasoning = fullReasoning;
        }
        if (flushed.content) {
          full += flushed.content;
          acc.full = full;
        }

        if (isCancelled || ac.signal.aborted) {
          await savePartialOnce();
        } else {
          await savePartialOnce();
          if (e instanceof StreamTimeoutError) {
            const timeoutMs = getStreamTimeout(model, thinkingLevel);
            streamLogger.error(`OpenUncensored stream timeout after ${timeoutMs}ms`);
            sendEvent(controller, "error", {
              message: `Request timed out after ${Math.round(timeoutMs / 1000)} seconds. Please try again.`,
              code: "STREAM_TIMEOUT",
              isTimeout: true,
            });
          } else {
            streamLogger.error("OpenUncensored stream error:", e);
            const classified = classifyOpenUncensoredError(e);
            sendEvent(controller, "error", {
              message: classified.message,
              code: classified.code,
              status: classified.status,
              ...(classified.isRateLimit ? { isRateLimit: true } : {}),
              ...(classified.retryAfter !== undefined ? { retryAfter: classified.retryAfter } : {}),
              ...(classified.isTokenLimit ? { isTokenLimit: true } : {}),
            });
          }
        }
      }

      if (isCancelled || ac.signal.aborted) {
        await savePartialOnce();
        sendEvent(controller, "done", { ok: false });
        try {
          controller.close();
        } catch {
          // Ignore if already closed
        }
        return;
      }

      if (!streamFailed) {
        const usageMetadata =
          totalTokens !== undefined
            ? {
                promptTokenCount: promptTokens,
                candidatesTokenCount: completionTokens,
                thoughtsTokenCount: reasoningTokens,
                totalTokenCount: totalTokens,
              }
            : undefined;

        await processPostStream(controller, {
          full,
          reasoning: fullReasoning || undefined,
          ragSources,
          urlContext:
            initialUrlContext && initialUrlContext.length > 0 ? initialUrlContext : undefined,
          usageMetadata,
          isActuallyBlocked: false,
          shouldGenerateTitle,
          conversationId,
          userId,
          contextMessages,
          content,
          appendToContext,
          upsertAssistantMessage,
          setConversationAutoTitle,
          generateFinalTitle,
          model,
          emptyAnswerReason,
        });
      }

      sendEvent(controller, "done", { ok: !streamFailed });
      try {
        controller.close();
      } catch {
        // Ignore if already closed
      }
    },
  });
}
