// /app/api/chat-stream/streaming/openuncensored-stream.ts
import OpenAI from "openai";
import { modelSupportsOpenUncensoredVision } from "@/lib/core/modelRegistry";
import { withPreTokenStreamRetry } from "@/lib/core/streamRetry";
import {
  buildOpenUncensoredRequestParams,
  classifyOpenUncensoredError,
  extractOpenUncensoredReasoning,
} from "@/lib/core/openUncensoredHelpers";
import {
  balanceThinkTags,
  createThinkTagStreamSplitter,
  stripThinkTags,
} from "@/lib/core/thinkTags";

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
import {
  MAX_TOOL_ROUNDS,
  buildGeneratedImagesMeta,
  safeParseToolArgs,
  withToolKeepalive,
} from "../tools/chatTools.server";
import { MAX_TOOL_CALLS_PER_ROUND, type ChatToolInlineImage } from "../tools/chatToolTypes";
import { buildOpenAIToolVisionMessage, isHttp400Error } from "../generatedImageVision.server";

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
  executeTool?: ChatStreamParams["executeTool"];
  getGeneratedImages?: ChatStreamParams["getGeneratedImages"];
  markImagesPersisted?: ChatStreamParams["markImagesPersisted"];
  cleanupUnpersistedImages?: ChatStreamParams["cleanupUnpersistedImages"];
  openUncensoredTools?: ChatStreamParams["openUncensoredTools"];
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
    executeTool,
    getGeneratedImages,
    markImagesPersisted,
    cleanupUnpersistedImages,
    openUncensoredTools,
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
    const generatedImages = getGeneratedImages?.() ?? [];
    if (trimmed || trimmedReasoning || generatedImages.length > 0) {
      const balanced = balanceThinkTags(trimmed);
      try {
        const saved = await upsertAssistantMessage({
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
            ...buildGeneratedImagesMeta(generatedImages),
          },
        });
        if (saved !== null && saved !== undefined && generatedImages.length > 0) {
          markImagesPersisted?.();
        }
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

      let thinkSplitter = createThinkTagStreamSplitter();
      let lastFinishReason: string | undefined;
      let toolsEnabled =
        Boolean(executeTool) &&
        Array.isArray(openUncensoredTools) &&
        openUncensoredTools.length > 0;
      const typedTools = toolsEnabled
        ? (openUncensoredTools as unknown as OpenAI.Chat.Completions.ChatCompletionTool[])
        : undefined;

      try {
        const openAIMessages = mapContentsToOpenAIMessages(model, sysPrompt, contents);
        const allowVision = modelSupportsOpenUncensoredVision(model);
        const timeoutMs = getStreamTimeout(model, thinkingLevel);
        const idleTimeoutMs = Math.max(timeoutMs / 2, 30_000);
        const emitEvent = (event: string, data: unknown) => {
          sendEvent(controller, event, data as Record<string, unknown>);
        };
        let pendingToolVisionMsg: OpenAI.Chat.Completions.ChatCompletionUserMessageParam | null =
          null;

        const isToolParam400Error = (err: unknown): boolean => {
          const obj = (typeof err === "object" && err !== null ? err : {}) as {
            status?: number;
            message?: string;
            error?: { message?: string };
          };
          if (obj.status !== 400) return false;
          const msg = `${obj.error?.message || ""} ${obj.message || ""}`.toLowerCase();
          return /tools|tool_choice|tool call|function/i.test(msg);
        };

        for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
          if (isCancelled || ac.signal.aborted) break;

          thinkSplitter = createThinkTagStreamSplitter();
          let roundText = "";
          let roundReasoning = "";
          const toolCallsByIndex = new Map<
            number,
            { id: string; name: string; argumentsText: string }
          >();

          const runRoundRequest = async (withTools: boolean) => {
            const requestBody = buildOpenUncensoredRequestParams({
              model,
              messages: openAIMessages,
              thinkingLevel,
              maxTokens: modelMeta?.maxOutputTokens,
              includeUsage: true,
              ...(withTools && typedTools
                ? {
                    tools: typedTools,
                    toolChoice: round < MAX_TOOL_ROUNDS ? "auto" : "none",
                  }
                : {}),
            });
            const streamPromise = ai.chat.completions.create(
              requestBody as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming,
              { signal: ac.signal, maxRetries: 0 }
            );
            return withTimeout(streamPromise, timeoutMs);
          };

          let stream;
          try {
            stream =
              round === 0
                ? await withPreTokenStreamRetry(() => runRoundRequest(toolsEnabled), {
                    signal: ac.signal,
                    canRetry: () => round === 0,
                  })
                : await runRoundRequest(toolsEnabled);
            // Clear stale visual fallback as soon as the upstream request accepts the messages
            pendingToolVisionMsg = null;
          } catch (reqErr: unknown) {
            // Pre-token HTTP 400 fallback if an upstream host rejects injected tool visual context
            if (round > 0 && pendingToolVisionMsg && isHttp400Error(reqErr)) {
              const targetIdx = openAIMessages.indexOf(pendingToolVisionMsg);
              if (targetIdx !== -1) {
                openAIMessages.splice(targetIdx, 1);
              }
              streamLogger.warn(
                `OpenUncensored model "${model}" rejected tool visual message with HTTP 400; retrying round ${round} without image.`
              );
              pendingToolVisionMsg = null;
              stream = await runRoundRequest(toolsEnabled);
            } else if (
              // Pre-token HTTP 400 fallback if a provider host rejects tools/tool_choice
              round === 0 &&
              toolsEnabled &&
              !full &&
              !fullReasoning &&
              isToolParam400Error(reqErr)
            ) {
              streamLogger.warn(
                `OpenUncensored model "${model}" rejected tools with HTTP 400; retrying without tools.`
              );
              toolsEnabled = false;
              stream = await runRoundRequest(false);
            } else {
              throw reqErr;
            }
          }

          const guardedStream = withIdleTimeout(stream, idleTimeoutMs);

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
              roundReasoning = accumulateReasoning(roundReasoning, reasoningDelta);
              fullReasoning = accumulateReasoning(fullReasoning, reasoningDelta);
              acc.reasoning = fullReasoning;
              sendThinkingChunk(controller, reasoningDelta);
            }

            const rawContent = typeof delta.content === "string" ? delta.content : "";
            if (rawContent) {
              const split = thinkSplitter.push(rawContent);
              if (split.thinking) {
                roundReasoning = accumulateReasoning(roundReasoning, split.thinking);
                fullReasoning = accumulateReasoning(fullReasoning, split.thinking);
                acc.reasoning = fullReasoning;
                sendThinkingChunk(controller, split.thinking);
              }
              if (split.content) {
                roundText += split.content;
                full += split.content;
                acc.full = full;
                sendEvent(controller, "token", { t: split.content });
              }
            }

            const deltaToolCalls = Array.isArray(delta.tool_calls)
              ? (delta.tool_calls as Array<{
                  index?: number;
                  id?: string;
                  function?: { name?: string; arguments?: string };
                }>)
              : [];
            for (const tc of deltaToolCalls) {
              const idx = typeof tc.index === "number" ? tc.index : 0;
              const existing = toolCallsByIndex.get(idx) ?? {
                id: "",
                name: "",
                argumentsText: "",
              };
              if (typeof tc.id === "string" && tc.id) existing.id = tc.id;
              if (typeof tc.function?.name === "string" && tc.function.name) {
                existing.name = tc.function.name;
              }
              if (typeof tc.function?.arguments === "string") {
                existing.argumentsText += tc.function.arguments;
              }
              toolCallsByIndex.set(idx, existing);
            }

            if (chunk.usage) {
              promptTokens = (promptTokens ?? 0) + (chunk.usage.prompt_tokens ?? 0);
              completionTokens = (completionTokens ?? 0) + (chunk.usage.completion_tokens ?? 0);
              totalTokens = (totalTokens ?? 0) + (chunk.usage.total_tokens ?? 0);

              const usageAny = chunk.usage as unknown as Record<string, unknown>;
              if (typeof usageAny.reasoningTokens === "number") {
                reasoningTokens = (reasoningTokens ?? 0) + usageAny.reasoningTokens;
              } else if (
                usageAny.completion_tokens_details &&
                typeof usageAny.completion_tokens_details === "object"
              ) {
                const details = usageAny.completion_tokens_details as Record<string, unknown>;
                if (typeof details.reasoning_tokens === "number") {
                  reasoningTokens = (reasoningTokens ?? 0) + details.reasoning_tokens;
                }
              }
            }
          }

          // Stream round has exited -> withIdleTimeout timer is closed before tool execution
          const flushed = thinkSplitter.flush();
          if (flushed.thinking) {
            roundReasoning = accumulateReasoning(roundReasoning, flushed.thinking);
            fullReasoning = accumulateReasoning(fullReasoning, flushed.thinking);
            acc.reasoning = fullReasoning;
            if (!isCancelled && !ac.signal.aborted) {
              sendThinkingChunk(controller, flushed.thinking);
            }
          }
          if (flushed.content) {
            roundText += flushed.content;
            full += flushed.content;
            acc.full = full;
            if (!isCancelled && !ac.signal.aborted) {
              sendEvent(controller, "token", { t: flushed.content });
            }
          }

          if (
            isCancelled ||
            ac.signal.aborted ||
            !executeTool ||
            !toolsEnabled ||
            toolCallsByIndex.size === 0 ||
            round >= MAX_TOOL_ROUNDS
          ) {
            break;
          }

          const toolCalls = Array.from(toolCallsByIndex.entries())
            .sort(([a], [b]) => a - b)
            .map(([, tc], idx) => ({
              id: tc.id || `call_${round}_${idx}`,
              name: tc.name,
              argumentsText: tc.argumentsText,
            }));

          openAIMessages.push({
            role: "assistant",
            content: roundText || null,
            ...(roundReasoning ? { reasoning_content: roundReasoning } : {}),
            tool_calls: toolCalls.map((tc) => ({
              id: tc.id,
              type: "function" as const,
              function: {
                name: tc.name,
                arguments: tc.argumentsText || "{}",
              },
            })),
          } as unknown as OpenAI.Chat.Completions.ChatCompletionMessageParam);

          pendingToolVisionMsg = null;
          const roundInlineImages: ChatToolInlineImage[] = [];

          await withToolKeepalive(controller, ac.signal, async () => {
            for (let callIdx = 0; callIdx < toolCalls.length; callIdx++) {
              if (isCancelled || ac.signal.aborted) break;
              const tc = toolCalls[callIdx]!;
              if (callIdx >= MAX_TOOL_CALLS_PER_ROUND) {
                openAIMessages.push({
                  role: "tool",
                  tool_call_id: tc.id,
                  content: JSON.stringify({
                    ok: false,
                    errorCode: "TOOL_CALL_LIMIT_EXCEEDED",
                    message: `Exceeded maximum of ${MAX_TOOL_CALLS_PER_ROUND} tool calls per round.`,
                  }),
                });
                continue;
              }
              const parsed = safeParseToolArgs(tc.argumentsText);
              if (!parsed.ok) {
                openAIMessages.push({
                  role: "tool",
                  tool_call_id: tc.id,
                  content: JSON.stringify({
                    ok: false,
                    errorCode: "INVALID_TOOL_ARGUMENTS",
                    message: parsed.error,
                  }),
                });
                continue;
              }
              emitEvent("meta", { type: "functionCall", name: tc.name, args: parsed.args });
              const result = await executeTool(tc.name, parsed.args, emitEvent, ac.signal);
              if (
                !result.error &&
                Array.isArray(result.inlineImages) &&
                result.inlineImages.length > 0
              ) {
                roundInlineImages.push(...result.inlineImages);
              }
              openAIMessages.push({
                role: "tool",
                tool_call_id: tc.id,
                content: result.error
                  ? JSON.stringify({ ok: false, error: result.error })
                  : result.result,
              });
            }
          });

          if (!isCancelled && !ac.signal.aborted && allowVision && roundInlineImages.length > 0) {
            const visualMsg = buildOpenAIToolVisionMessage(roundInlineImages);
            openAIMessages.push(visualMsg);
            pendingToolVisionMsg = visualMsg;
          }
        }

        const generatedImages = getGeneratedImages?.() ?? [];
        if (
          !full.trim() &&
          !fullReasoning.trim() &&
          generatedImages.length === 0 &&
          !isCancelled &&
          !ac.signal.aborted
        ) {
          streamLogger.warn(
            `OpenUncensored stream ended completely empty. model="${model}", finish_reason="${lastFinishReason}"`
          );
          sendEvent(controller, "error", {
            code: "empty_response",
            message: "Empty response from provider",
            status: 502,
          });
          streamFailed = true;
        } else if (!full.trim() && fullReasoning.trim() && generatedImages.length === 0) {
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
      } finally {
        if (isCancelled || ac.signal.aborted) {
          await savePartialOnce();
        }
      }

      try {
        if (isCancelled || ac.signal.aborted) {
          sendEvent(controller, "done", { ok: false });
          return;
        }

        if (!streamFailed) {
          const generatedImages = getGeneratedImages?.() ?? [];
          const usageMetadata =
            totalTokens !== undefined
              ? {
                  promptTokenCount: promptTokens,
                  candidatesTokenCount: completionTokens,
                  thoughtsTokenCount: reasoningTokens,
                  totalTokenCount: totalTokens,
                }
              : undefined;

          const persisted = await processPostStream(controller, {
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
            hasGeneratedImages: generatedImages.length > 0,
            extraMeta:
              generatedImages.length > 0 ? buildGeneratedImagesMeta(generatedImages) : undefined,
          });
          if (persisted && generatedImages.length > 0) {
            markImagesPersisted?.();
          }
        }

        sendEvent(controller, "done", { ok: !streamFailed });
      } finally {
        await cleanupUnpersistedImages?.();
        try {
          controller.close();
        } catch {
          // Ignore if already closed
        }
      }
    },
  });
}
