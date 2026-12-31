// /app/api/chat-stream/streaming/venice-stream.ts
import OpenAI from "openai";
import { modelSupportsVision } from "@/lib/core/modelRegistry";
import { withPreTokenStreamRetry } from "@/lib/core/streamRetry";
import {
  buildVeniceRequestParams,
  classifyVeniceError,
  dedupeVeniceCitations,
  extractVeniceWebSearchCitations,
  type VeniceWebSearchCitation,
} from "@/lib/core/veniceHelpers";

import {
  StreamTimeoutError,
  type ChatStreamParams,
  type Message,
  type ThinkingLevel,
} from "./types";
import { sendEvent, getStreamTimeout, withTimeout, withIdleTimeout, streamLogger } from "./utils";
import { sendInitialMetaEvents, generateAndSendOptimisticTitle } from "./gemini-stream";
import { processPostStream } from "./post-processing";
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

function mapContentsToVeniceMessages(
  model: string,
  sysPrompt: string,
  contents: unknown[]
): OpenAI.Chat.Completions.ChatCompletionMessageParam[] {
  const allowVision = modelSupportsVision(model);

  return [
    { role: "system" as const, content: sysPrompt },
    ...(contents as Array<{ role: string; parts: GeminiPart[] }>)
      .map((m) => {
        const cleanContent = m.parts.map((p) => p.text || "").join("");
        const isModel = m.role === "model";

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

export function createVeniceStream(params: {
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
  veniceTools?: ChatStreamParams["veniceTools"];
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
    veniceTools,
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

  const acc = { full: "" };
  const collectedSources: VeniceWebSearchCitation[] = [];
  let savedPartial = false;

  const savePartialOnce = async () => {
    if (savedPartial) return;
    savedPartial = true;
    const trimmed = acc.full.trim();
    const generatedImages = getGeneratedImages?.() ?? [];
    const uniqueSources = dedupeVeniceCitations(collectedSources);
    if (trimmed || generatedImages.length > 0) {
      try {
        const saved = await upsertAssistantMessage({
          conversationId,
          userId,
          role: "assistant",
          content: trimmed,
          meta: {
            isPartial: true,
            aborted: true,
            status: "aborted",
            model,
            clientMessageId,
            ...(uniqueSources.length > 0 ? { sources: uniqueSources } : {}),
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
        streamLogger.error("Failed to save partial message in Venice safety net:", saveErr);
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
      let streamFailed = false;
      let promptTokens: number | undefined;
      let completionTokens: number | undefined;
      let totalTokens: number | undefined;
      let lastFinishReason: string | undefined;

      let toolsEnabled =
        Boolean(executeTool) && Array.isArray(veniceTools) && veniceTools.length > 0;
      const typedTools = toolsEnabled
        ? (veniceTools as unknown as OpenAI.Chat.Completions.ChatCompletionTool[])
        : undefined;

      try {
        const openAIMessages = mapContentsToVeniceMessages(model, sysPrompt, contents);
        const allowVision = modelSupportsVision(model);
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

          let roundText = "";
          const toolCallsByIndex = new Map<
            number,
            { id: string; name: string; argumentsText: string }
          >();
          const roundEnableWebSearch = round === 0 && enableWebSearch && WEB_SEARCH_AVAILABLE;

          const runRoundRequest = async (withTools: boolean) => {
            const requestBody = buildVeniceRequestParams({
              model,
              messages: openAIMessages,
              maxTokens: modelMeta?.maxOutputTokens,
              includeUsage: true,
              enableWebSearch: roundEnableWebSearch,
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
            if (round > 0 && pendingToolVisionMsg && isHttp400Error(reqErr)) {
              const targetIdx = openAIMessages.indexOf(pendingToolVisionMsg);
              if (targetIdx !== -1) {
                openAIMessages.splice(targetIdx, 1);
              }
              streamLogger.warn(
                `Venice model "${model}" rejected tool visual message with HTTP 400; retrying round ${round} without image.`
              );
              pendingToolVisionMsg = null;
              stream = await runRoundRequest(toolsEnabled);
            } else if (round === 0 && toolsEnabled && !full && isToolParam400Error(reqErr)) {
              streamLogger.warn(
                `Venice model "${model}" rejected tools with HTTP 400; retrying without tools.`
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

            // Always inspect citations on every chunk, including trailing `choices: []` chunks
            const chunkCitations = extractVeniceWebSearchCitations(chunk);
            if (chunkCitations.length > 0) {
              collectedSources.push(...chunkCitations);
            }

            const choice = chunk.choices?.[0];
            if (choice?.finish_reason) {
              lastFinishReason = choice.finish_reason;
            }

            const delta = (choice?.delta as Record<string, unknown>) || {};

            const rawContent = typeof delta.content === "string" ? delta.content : "";
            if (rawContent) {
              roundText += rawContent;
              full += rawContent;
              acc.full = full;
              sendEvent(controller, "token", { t: rawContent });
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

        const uniqueSources = dedupeVeniceCitations(collectedSources);
        const generatedImages = getGeneratedImages?.() ?? [];
        if (!full.trim() && generatedImages.length === 0 && !isCancelled && !ac.signal.aborted) {
          streamLogger.warn(
            `Venice stream ended completely empty. model="${model}", finish_reason="${lastFinishReason}"`
          );
          sendEvent(controller, "error", {
            code: "empty_response",
            message: "Empty response from provider",
            status: 502,
          });
          streamFailed = true;
        }

        if (!isCancelled && !ac.signal.aborted && uniqueSources.length > 0) {
          sendEvent(controller, "meta", { type: "sources", sources: uniqueSources });
        }

        if (totalTokens !== undefined) {
          sendEvent(controller, "meta", {
            type: "usageMetadata",
            promptTokenCount: promptTokens,
            candidatesTokenCount: completionTokens,
            totalTokenCount: totalTokens,
          });
        }
      } catch (e: unknown) {
        streamFailed = true;

        if (isCancelled || ac.signal.aborted) {
          await savePartialOnce();
        } else {
          await savePartialOnce();
          if (e instanceof StreamTimeoutError) {
            const timeoutMs = getStreamTimeout(model, thinkingLevel);
            streamLogger.error(`Venice stream timeout after ${timeoutMs}ms`);
            sendEvent(controller, "error", {
              message: `Request timed out after ${Math.round(timeoutMs / 1000)} seconds. Please try again.`,
              code: "STREAM_TIMEOUT",
              isTimeout: true,
            });
          } else {
            streamLogger.error("Venice stream error:", e);
            const classified = classifyVeniceError(e);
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
          const uniqueSources = dedupeVeniceCitations(collectedSources);
          const generatedImages = getGeneratedImages?.() ?? [];
          const usageMetadata =
            totalTokens !== undefined
              ? {
                  promptTokenCount: promptTokens,
                  candidatesTokenCount: completionTokens,
                  totalTokenCount: totalTokens,
                }
              : undefined;

          const persisted = await processPostStream(controller, {
            full,
            sources: uniqueSources.length > 0 ? uniqueSources : undefined,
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
