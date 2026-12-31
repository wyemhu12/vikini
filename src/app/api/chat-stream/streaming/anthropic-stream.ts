// /app/api/chat-stream/streaming/anthropic-stream.ts
import Anthropic from "@anthropic-ai/sdk";
import { isClaude55Model, modelSupportsClaudeThinking } from "@/lib/core/modelRegistry";
import { withPreTokenStreamRetry } from "@/lib/core/streamRetry";

import { StreamTimeoutError, type ChatStreamParams } from "./types";
import { sendEvent, getStreamTimeout, withTimeout, withIdleTimeout, streamLogger } from "./utils";
import { sendInitialMetaEvents, generateAndSendOptimisticTitle } from "./gemini-stream";
import { processPostStream } from "./post-processing";
import { balanceThinkTags } from "@/lib/core/thinkTags";
import { sendThinkingChunk, accumulateReasoning } from "./reasoningStreamHelper.server";
import {
  canReplayAnthropicThinking,
  createAnthropicToolTracker,
  isAnthropicServerToolResultType,
  type AnthropicClientToolCall,
} from "./anthropic-tool-helpers";
import {
  isAnthropicImageMime,
  mapContentsToAnthropicMessages,
  type IncomingContentMessage,
} from "./anthropic-message-mapper";
import {
  MAX_TOOL_ROUNDS,
  buildGeneratedImagesMeta,
  safeParseToolArgs,
  withToolKeepalive,
} from "../tools/chatTools.server";
import { MAX_TOOL_CALLS_PER_ROUND, type ChatToolExecutionResult } from "../tools/chatToolTypes";
import { isHttp400Error } from "../generatedImageVision.server";
import { executeFunction } from "@/lib/features/chat/functionRegistry";

export function createAnthropicStream({
  ai,
  model,
  contents,
  sysPrompt,
  gemMeta,
  modelMeta,
  createdConversation,
  shouldGenerateTitle,
  enableWebSearch,
  WEB_SEARCH_AVAILABLE,
  cookieWeb,
  regenerate: _regenerate,
  content,
  conversationId,
  userId,
  contextMessages,
  appendToContext,
  upsertAssistantMessage,
  setConversationAutoTitle,
  generateOptimisticTitle,
  generateFinalTitle,
  thinkingLevel,
  clientMessageId,
  signal,
  ragSources,
  initialUrlContext,
  executeTool,
  getGeneratedImages,
  markImagesPersisted,
  cleanupUnpersistedImages,
  extraAnthropicTools,
}: Omit<ChatStreamParams, "ai"> & {
  ai: Anthropic;
  enableWebSearch: boolean;
  WEB_SEARCH_AVAILABLE: boolean;
  cookieWeb: string;
  regenerate?: boolean;
  content: string;
  conversationId: string;
  userId: string;
  contextMessages: { role: string; content: string }[];
  appendToContext: ChatStreamParams["appendToContext"];
  upsertAssistantMessage: ChatStreamParams["upsertAssistantMessage"];
  setConversationAutoTitle: ChatStreamParams["setConversationAutoTitle"];
  generateFinalTitle: ChatStreamParams["generateFinalTitle"];
  thinkingLevel?: "off" | "low" | "medium" | "high" | "minimal" | "xhigh";
  clientMessageId?: string;
  signal?: AbortSignal;
}): ReadableStream {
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
    const trimmedReasoning = acc.reasoning?.trim() || "";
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
        streamLogger.error("Failed to save partial message in Anthropic safety net:", saveErr);
      }
    }
  };

  return new ReadableStream({
    cancel() {
      isCancelled = true;
      ac.abort();
    },
    async start(controller) {
      // 1. Send Initial Metadata (consistent schema with Gemini/OpenAI/DeepSeek)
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

      // 2. Optimistic Title (instant UX)
      await generateAndSendOptimisticTitle(
        controller,
        shouldGenerateTitle,
        content,
        conversationId,
        generateOptimisticTitle
      );

      let full = "";
      let fullReasoning = "";
      let inputTokens: number | undefined;
      let outputTokens: number | undefined;
      // Collect sources from web search results for persistence
      const collectedSources: Array<{ uri: string; title: string }> = [];
      let streamFailed = false;
      try {
        // Map contents to Anthropic format with Native PDF document + multimodal image support
        const anthropicMessages = mapContentsToAnthropicMessages(
          contents as IncomingContentMessage[]
        );

        // Build tools array for Beta API - code execution, web fetch, web search, function calling
        const anthropicTools: Array<Record<string, unknown>> = [];

        // Code Execution - Claude runs Python/JS in a sandboxed container
        anthropicTools.push({
          type: "code_execution_20250522",
          name: "code_execution",
        });

        // Web Search + Web Fetch - strictly gated behind enableWebSearch && WEB_SEARCH_AVAILABLE (D2-F02)
        if (enableWebSearch && WEB_SEARCH_AVAILABLE) {
          anthropicTools.push({
            type: "web_fetch_20250910",
            name: "web_fetch",
          });
          anthropicTools.push({
            type: "web_search_20250305",
            name: "web_search",
            max_uses: 5,
          });
        }

        // Function Calling - get_current_time + optional per-request tools (e.g. generate_image)
        anthropicTools.push({
          name: "get_current_time",
          description:
            "Get the current date and time. Use this when the user asks about the current time, date, day of week, or anything time-related.",
          input_schema: {
            type: "object",
            properties: {
              timezone: {
                type: "string",
                description:
                  'IANA timezone identifier (e.g. "Asia/Ho_Chi_Minh", "America/New_York"). Defaults to UTC.',
              },
            },
          },
        });
        if (Array.isArray(extraAnthropicTools) && extraAnthropicTools.length > 0) {
          anthropicTools.push(...extraAnthropicTools);
        }

        // Build thinking config for Claude Thinking
        // Claude 5.5 uses Adaptive Thinking ({ type: "adaptive" }, NO budget_tokens).
        // Legacy Claude 4.x uses Extended Thinking ({ type: "enabled", budget_tokens }).
        const isClaudeThinking =
          modelSupportsClaudeThinking(model) && Boolean(thinkingLevel) && thinkingLevel !== "off";
        const isAdaptiveThinking = isClaude55Model(model);
        const claudeMaxTokens = isClaudeThinking ? 16384 : 8192;
        const claudeBudgetTokens = 10240; // Legacy 4.x only
        const timeoutMs = getStreamTimeout(model, thinkingLevel);
        const idleTimeoutMs = Math.max(timeoutMs / 2, 30_000);
        const emitEvent = (event: string, data: unknown) => {
          sendEvent(controller, event, data as Record<string, unknown>);
        };

        const runTool = async (
          toolName: string,
          toolArgs: Record<string, unknown>
        ): Promise<ChatToolExecutionResult> => {
          if (executeTool) {
            return executeTool(toolName, toolArgs, emitEvent, ac.signal);
          }
          return executeFunction(toolName, toolArgs);
        };

        const roundMessages: unknown[] = [...anthropicMessages];
        let allowThinkingOnNextRound = isClaudeThinking;
        let pendingFallbackToolResultMsg: {
          messageIndex: number;
          textOnlyBlocks: Array<Record<string, unknown>>;
        } | null = null;

        for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
          if (isCancelled || ac.signal.aborted) break;

          const thinkingConfig = allowThinkingOnNextRound
            ? isAdaptiveThinking
              ? { thinking: { type: "adaptive" as const }, temperature: 1 }
              : {
                  thinking: { type: "enabled" as const, budget_tokens: claudeBudgetTokens },
                  temperature: 1,
                }
            : { temperature: 0.7 };

          const runClaudeRound = async () => {
            const streamPromise = ai.beta.messages.create(
              {
                model,
                // Prompt caching: wrap system prompt with cache_control for cost savings (~90%)
                system: [
                  {
                    type: "text" as const,
                    text: sysPrompt,
                    cache_control: { type: "ephemeral" as const },
                  },
                ],
                messages: roundMessages,
                stream: true,
                max_tokens: claudeMaxTokens,
                ...thinkingConfig,
                tools: anthropicTools,
                ...(round > 0 || round === MAX_TOOL_ROUNDS
                  ? {
                      tool_choice:
                        round < MAX_TOOL_ROUNDS
                          ? { type: "auto" as const }
                          : { type: "none" as const },
                    }
                  : {}),
              } as unknown as Parameters<typeof ai.beta.messages.create>[0],
              { signal: ac.signal, maxRetries: 0 }
            );
            return withTimeout(streamPromise, timeoutMs);
          };

          let rawStream;
          try {
            rawStream =
              round === 0
                ? await withPreTokenStreamRetry(runClaudeRound, {
                    signal: ac.signal,
                    canRetry: () => round === 0,
                  })
                : await runClaudeRound();
            // Clear stale fallback as soon as the upstream request accepts roundMessages
            pendingFallbackToolResultMsg = null;
          } catch (reqErr: unknown) {
            if (round > 0 && pendingFallbackToolResultMsg && isHttp400Error(reqErr)) {
              roundMessages[pendingFallbackToolResultMsg.messageIndex] = {
                role: "user",
                content: pendingFallbackToolResultMsg.textOnlyBlocks,
              };
              streamLogger.warn(
                `Anthropic model "${model}" rejected multimodal tool_result with HTTP 400; retrying round ${round} as text-only.`
              );
              pendingFallbackToolResultMsg = null;
              rawStream = await runClaudeRound();
            } else {
              throw reqErr;
            }
          }

          const stream = rawStream as unknown as AsyncIterable<{
            type: string;
            delta?: {
              type: string;
              text?: string;
              thinking?: string;
              signature?: string;
              partial_json?: string;
            };
            content_block?: Record<string, unknown>;
            message?: {
              usage?: {
                input_tokens?: number;
                cache_creation_input_tokens?: number;
                cache_read_input_tokens?: number;
              };
            };
            usage?: { output_tokens?: number };
          }>;

          const guardedStream = withIdleTimeout(stream, idleTimeoutMs);
          const toolTracker = createAnthropicToolTracker();
          const assistantBlocks: Array<Record<string, unknown>> = [];
          const pendingClientCalls: Array<{
            call: AnthropicClientToolCall;
            blockIndex: number;
          }> = [];
          let roundBlocksTruncated = false;

          let activeKind: "thinking" | "text" | "client_tool" | "server_tool" | null = null;
          let activeThinking = "";
          let activeSignature = "";
          let activeText = "";

          const flushActiveNonToolBlock = () => {
            if (activeKind === "thinking") {
              assistantBlocks.push({
                type: "thinking",
                thinking: activeThinking,
                signature: activeSignature,
              });
              activeThinking = "";
              activeSignature = "";
            } else if (activeKind === "text" && activeText.length > 0) {
              assistantBlocks.push({ type: "text", text: activeText });
              activeText = "";
            }
          };

          for await (const chunk of guardedStream) {
            if (isCancelled || ac.signal.aborted) {
              break;
            }

            if (chunk.type === "message_start" && chunk.message?.usage) {
              const u = chunk.message.usage;
              inputTokens =
                (inputTokens ?? 0) +
                (u.input_tokens || 0) +
                (u.cache_creation_input_tokens || 0) +
                (u.cache_read_input_tokens || 0);
            }

            if (chunk.type === "content_block_start" && chunk.content_block) {
              const cb = chunk.content_block;
              const cbType = typeof cb.type === "string" ? cb.type : "";
              flushActiveNonToolBlock();

              if (cbType === "thinking") {
                activeKind = "thinking";
                activeThinking = typeof cb.thinking === "string" ? cb.thinking : "";
                activeSignature = typeof cb.signature === "string" ? cb.signature : "";
              } else if (cbType === "redacted_thinking") {
                activeKind = null;
                assistantBlocks.push({ ...cb });
              } else if (cbType === "text") {
                activeKind = "text";
                activeText = typeof cb.text === "string" ? cb.text : "";
                if (activeText) {
                  full += activeText;
                  acc.full = full;
                  sendEvent(controller, "token", { t: activeText });
                }
              } else if (cbType === "tool_use") {
                activeKind = "client_tool";
              } else if (cbType === "server_tool_use") {
                activeKind = "server_tool";
              } else if (isAnthropicServerToolResultType(cbType)) {
                activeKind = null;
                assistantBlocks.push({ ...cb });
              } else {
                activeKind = null;
              }

              const startOutcome = toolTracker.handleBlockStart(cb, Date.now());
              for (const metaEvt of startOutcome.metaEvents) {
                sendEvent(controller, "meta", metaEvt);
              }
              if (startOutcome.codeResultMarkdown) {
                full += startOutcome.codeResultMarkdown;
                acc.full = full;
                sendEvent(controller, "token", { t: startOutcome.codeResultMarkdown });
              }
              if (startOutcome.webSources.length > 0) {
                collectedSources.push(...startOutcome.webSources);
              }
            }

            if (chunk.type === "content_block_delta" && chunk.delta) {
              if (chunk.delta.type === "text_delta" && chunk.delta.text) {
                activeText += chunk.delta.text;
                full += chunk.delta.text;
                acc.full = full;
                sendEvent(controller, "token", { t: chunk.delta.text });
              } else if (chunk.delta.type === "thinking_delta" && chunk.delta.thinking) {
                activeThinking += chunk.delta.thinking;
                fullReasoning = accumulateReasoning(fullReasoning, chunk.delta.thinking);
                acc.reasoning = fullReasoning;
                sendThinkingChunk(controller, chunk.delta.thinking);
              } else if (chunk.delta.type === "signature_delta" && chunk.delta.signature) {
                activeSignature += chunk.delta.signature;
              } else if (chunk.delta.type === "input_json_delta" && chunk.delta.partial_json) {
                const deltaMeta = toolTracker.handleInputJsonDelta(
                  chunk.delta.partial_json,
                  Date.now()
                );
                if (deltaMeta) {
                  sendEvent(controller, "meta", deltaMeta);
                }
              }
            }

            if (chunk.type === "content_block_stop") {
              flushActiveNonToolBlock();
              activeKind = null;
              const stopOutcome = toolTracker.handleBlockStop();
              if (stopOutcome.metaEvent) {
                sendEvent(controller, "meta", stopOutcome.metaEvent);
              }
              if (stopOutcome.serverToolBlock) {
                const sb = stopOutcome.serverToolBlock;
                if (sb.inputTruncated) {
                  roundBlocksTruncated = true;
                } else {
                  const parsedServer = safeParseToolArgs(sb.inputJson);
                  assistantBlocks.push({
                    type: "server_tool_use",
                    id: sb.id,
                    name: sb.name,
                    input: parsedServer.ok ? parsedServer.args : {},
                  });
                }
              }
              if (stopOutcome.clientToolCall) {
                const parsedArgs = safeParseToolArgs(stopOutcome.clientToolCall.inputJson);
                const blockIndex = assistantBlocks.length;
                assistantBlocks.push({
                  type: "tool_use",
                  id: stopOutcome.clientToolCall.id,
                  name: stopOutcome.clientToolCall.name,
                  input: parsedArgs.ok ? parsedArgs.args : {},
                });
                pendingClientCalls.push({ call: stopOutcome.clientToolCall, blockIndex });
              }
            }

            if (chunk.type === "message_delta" && chunk.usage) {
              outputTokens = (outputTokens ?? 0) + (chunk.usage.output_tokens || 0);
              const totalTokens = (inputTokens || 0) + outputTokens;
              sendEvent(controller, "meta", {
                type: "usageMetadata",
                outputTokens,
                ...(inputTokens !== undefined ? { promptTokenCount: inputTokens } : {}),
                candidatesTokenCount: outputTokens,
                totalTokenCount: totalTokens,
              });
            }
          }

          // Round stream finished -> execute pending client tools OUTSIDE withIdleTimeout
          if (
            isCancelled ||
            ac.signal.aborted ||
            pendingClientCalls.length === 0 ||
            round >= MAX_TOOL_ROUNDS
          ) {
            break;
          }

          pendingFallbackToolResultMsg = null;
          const toolResultBlocks: Array<Record<string, unknown>> = [];
          const textOnlyToolResultBlocks: Array<Record<string, unknown>> = [];
          let roundHasInlineImage = false;
          await withToolKeepalive(controller, ac.signal, async () => {
            for (let callIdx = 0; callIdx < pendingClientCalls.length; callIdx++) {
              if (isCancelled || ac.signal.aborted) break;
              const { call, blockIndex } = pendingClientCalls[callIdx]!;
              if (callIdx >= MAX_TOOL_CALLS_PER_ROUND) {
                const limitBlock: Record<string, unknown> = {
                  type: "tool_result",
                  tool_use_id: call.id,
                  is_error: true,
                  content: JSON.stringify({
                    ok: false,
                    errorCode: "TOOL_CALL_LIMIT_EXCEEDED",
                    message: `Exceeded maximum of ${MAX_TOOL_CALLS_PER_ROUND} tool calls per round.`,
                  }),
                };
                toolResultBlocks.push(limitBlock);
                textOnlyToolResultBlocks.push(limitBlock);
                continue;
              }
              const parsed = safeParseToolArgs(call.inputJson);
              if (!parsed.ok) {
                const invalidBlock = {
                  type: "tool_result",
                  tool_use_id: call.id,
                  is_error: true,
                  content: JSON.stringify({
                    ok: false,
                    errorCode: "INVALID_TOOL_ARGUMENTS",
                    message: parsed.error,
                  }),
                };
                toolResultBlocks.push(invalidBlock);
                textOnlyToolResultBlocks.push(invalidBlock);
                continue;
              }
              assistantBlocks[blockIndex] = {
                type: "tool_use",
                id: call.id,
                name: call.name,
                input: parsed.args,
              };
              sendEvent(controller, "meta", {
                type: "functionCall",
                name: call.name,
                args: parsed.args,
              });
              const result = await runTool(call.name, parsed.args);
              const textContent = result.error || result.result;
              const textOnlyBlock: Record<string, unknown> = {
                type: "tool_result",
                tool_use_id: call.id,
                ...(result.error ? { is_error: true } : {}),
                content: textContent,
              };
              textOnlyToolResultBlocks.push(textOnlyBlock);

              const validInlineImages =
                !result.error && Array.isArray(result.inlineImages)
                  ? result.inlineImages.filter((img) => isAnthropicImageMime(img.mimeType))
                  : [];
              if (validInlineImages.length > 0) {
                roundHasInlineImage = true;
                toolResultBlocks.push({
                  type: "tool_result",
                  tool_use_id: call.id,
                  content: [
                    { type: "text", text: textContent },
                    ...validInlineImages.map((img) => ({
                      type: "image",
                      source: {
                        type: "base64",
                        media_type: img.mimeType,
                        data: img.dataBase64,
                      },
                    })),
                  ],
                });
              } else {
                toolResultBlocks.push(textOnlyBlock);
              }
            }
          });

          if (isCancelled || ac.signal.aborted) break;

          roundMessages.push({ role: "assistant", content: assistantBlocks });
          const toolResultMessageIndex = roundMessages.length;
          roundMessages.push({ role: "user", content: toolResultBlocks });
          if (roundHasInlineImage) {
            pendingFallbackToolResultMsg = {
              messageIndex: toolResultMessageIndex,
              textOnlyBlocks: textOnlyToolResultBlocks,
            };
          }
          allowThinkingOnNextRound =
            isClaudeThinking && canReplayAnthropicThinking(assistantBlocks, roundBlocksTruncated);
        }

        // Send collected sources as SSE event (same format as Gemini grounding)
        if (collectedSources.length > 0) {
          // Deduplicate sources by URL
          const seen = new Set<string>();
          const uniqueSources = collectedSources.filter((s) => {
            if (seen.has(s.uri)) return false;
            seen.add(s.uri);
            return true;
          });

          sendEvent(controller, "meta", { type: "sources", sources: uniqueSources });
        }
      } catch (e: unknown) {
        streamFailed = true;
        if (isCancelled || ac.signal.aborted) {
          await savePartialOnce();
        } else {
          // If stream failed unexpectedly but accumulated some content, save it too
          await savePartialOnce();
          // Handle timeout specifically
          if (e instanceof StreamTimeoutError) {
            const effectiveTimeoutMs = getStreamTimeout(model, thinkingLevel);
            streamLogger.error(`Anthropic stream timeout after ${effectiveTimeoutMs}ms`);
            sendEvent(controller, "error", {
              message: `Request timed out after ${Math.round(effectiveTimeoutMs / 1000)} seconds. Please try again.`,
              code: "STREAM_TIMEOUT",
              isTimeout: true,
            });
          } else {
            streamLogger.error("Anthropic stream error:", e);

            // Extract detailed error info
            const err = e as { status?: number; message?: string; code?: string };
            const status = err.status || 500;
            const errorMessage = err.message || "Stream error";
            const isTokenLimit = status === 429 || errorMessage.includes("rate_limit");

            sendEvent(controller, "error", {
              message: errorMessage,
              code: err.code || (isTokenLimit ? "rate_limit_exceeded" : "stream_error"),
              status: status,
              isTokenLimit,
            });
          }
        }
      }

      // Mandatory gate check right before processPostStream (S1)
      try {
        if (isCancelled || ac.signal.aborted) {
          await savePartialOnce();
          sendEvent(controller, "done", { ok: false });
          return;
        }

        // 3. Post Stream Processing — skip on failure (partial content already saved in catch)
        if (!streamFailed) {
          // Deduplicate sources before persisting
          const seen = new Set<string>();
          const uniqueSources = collectedSources.filter((s) => {
            if (seen.has(s.uri)) return false;
            seen.add(s.uri);
            return true;
          });

          const generatedImages = getGeneratedImages?.() ?? [];
          const usageMetadata =
            inputTokens !== undefined || outputTokens !== undefined
              ? {
                  promptTokenCount: inputTokens,
                  candidatesTokenCount: outputTokens,
                  totalTokenCount: (inputTokens || 0) + (outputTokens || 0),
                }
              : undefined;

          const persisted = await processPostStream(controller, {
            full,
            reasoning: fullReasoning || undefined,
            ragSources,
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
            sources: uniqueSources.length > 0 ? uniqueSources : undefined,
            urlContext:
              initialUrlContext && initialUrlContext.length > 0 ? initialUrlContext : undefined,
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
