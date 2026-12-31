// /app/api/chat-stream/streaming/gemini-stream.ts
import type { ThinkingLevel as GeminiSdkThinkingLevel } from "@google/genai";
import { toGeminiSdkThinkingLevel } from "@/lib/core/geminiSdkHelpers";
import { isTransientUpstreamStreamError, withPreTokenStreamRetry } from "@/lib/core/streamRetry";
import {
  getModelMaxOutputTokens,
  isGemini4Model,
  modelSupportsThinking,
  normalizeModelForApi,
  clampGeminiThinkingLevel,
} from "@/lib/core/modelRegistry";
import { executeFunction } from "@/lib/features/chat/functionRegistry";
import {
  MAX_TOOL_ROUNDS,
  buildGeneratedImagesMeta,
  withToolKeepalive,
} from "../tools/chatTools.server";
import { MAX_TOOL_CALLS_PER_ROUND } from "../tools/chatToolTypes";
import { isHttp400Error } from "../generatedImageVision.server";

import {
  StreamTimeoutError,
  type ChatStreamParams,
  type SystemInstruction,
  type UsageMetadata,
  type StreamResult,
} from "./types";
import {
  sendEvent,
  safeText,
  pick,
  getStreamTimeout,
  withTimeout,
  withIdleTimeout,
  streamLogger,
} from "./utils";
import {
  extractAllThoughtSignatures,
  buildFunctionResponse,
  ensureFunctionCallSignature,
  type GeminiFunctionResponse,
} from "./thought-signatures";
import {
  handleSafetyBlocking,
  processGroundingMetadata,
  processUrlContextMetadata,
  processPostStream,
} from "./post-processing";
import { balanceThinkTags } from "@/lib/core/thinkTags";
import { sendThinkingChunk, accumulateReasoning } from "./reasoningStreamHelper.server";

// --- EXTRACTED FUNCTIONS ---

function sanitizeGeminiContents(contents: unknown[]): unknown[] {
  return contents.map((item) => {
    if (typeof item !== "object" || item === null) return item;
    const msg = item as { role?: unknown; parts?: unknown };
    if (!Array.isArray(msg.parts)) return item;

    let changed = false;
    const cleanedParts = msg.parts.map((part) => {
      if (typeof part === "object" && part !== null && "filename" in part) {
        changed = true;
        const copy = { ...(part as Record<string, unknown>) };
        delete copy.filename;
        return copy;
      }
      return part;
    });

    return changed ? { ...msg, parts: cleanedParts } : item;
  });
}

function sendInitialMetaEvents(
  controller: ReadableStreamDefaultController<Uint8Array>,
  params: {
    createdConversation: unknown | null;
    enableWebSearch: boolean;
    WEB_SEARCH_AVAILABLE: boolean;
    cookieWeb: string;
    gemMeta: ChatStreamParams["gemMeta"];
    modelMeta: ChatStreamParams["modelMeta"];
    model: string;
    ragSources?: Array<{
      filename: string;
      documentId: string;
      chunkId: string;
      similarity: number;
    }>;
    initialUrlContext?: Array<{ retrievedUrl: string; status: string }>;
  }
): void {
  const {
    createdConversation,
    enableWebSearch,
    WEB_SEARCH_AVAILABLE,
    cookieWeb,
    gemMeta,
    modelMeta,
    model,
    ragSources,
    initialUrlContext,
  } = params;

  if (createdConversation) {
    sendEvent(controller, "meta", {
      type: "conversationCreated",
      conversation: createdConversation,
    });
  }

  if (ragSources && ragSources.length > 0) {
    sendEvent(controller, "meta", {
      type: "ragSources",
      sources: ragSources,
    });
  }

  if (initialUrlContext && initialUrlContext.length > 0) {
    sendEvent(controller, "meta", {
      type: "urlContext",
      urls: initialUrlContext,
    });
  }

  sendEvent(controller, "meta", {
    type: "webSearch",
    enabled: enableWebSearch,
    available: WEB_SEARCH_AVAILABLE,
    cookie: cookieWeb === "1" ? "1" : cookieWeb === "0" ? "0" : "",
    ...(modelMeta?.webSearchSmartSuppressed ? { smartSuppressed: true } : {}),
  });

  sendEvent(controller, "meta", {
    type: "gem",
    gemId: gemMeta?.gemId ?? null,
    hasSystemInstruction: Boolean(gemMeta?.hasSystemInstruction),
    systemInstructionChars: gemMeta?.systemInstructionChars || 0,
    error: gemMeta?.error || "",
  });

  sendEvent(controller, "meta", {
    type: "model",
    model: modelMeta?.model ?? model,
    isDefault: Boolean(modelMeta?.isDefault),
    ...(modelMeta?.autoRoute ? { autoRoute: modelMeta.autoRoute } : {}),
  });
}

async function generateAndSendOptimisticTitle(
  controller: ReadableStreamDefaultController<Uint8Array>,
  shouldGenerateTitle: boolean,
  content: string,
  conversationId: string,
  generateOptimisticTitle: (content: string) => Promise<string | null>
): Promise<void> {
  if (!shouldGenerateTitle) return;

  try {
    const optimisticTitle = await generateOptimisticTitle(content);
    if (optimisticTitle) {
      sendEvent(controller, "meta", {
        type: "optimisticTitle",
        conversationId,
        title: optimisticTitle,
      });
    }
  } catch (err) {
    streamLogger.error("Optimistic title error:", err);
  }
}

async function executeStream(
  controller: ReadableStreamDefaultController<Uint8Array>,
  params: {
    ai: ChatStreamParams["ai"];
    model: string;
    contents: unknown[];
    sysPrompt: string;
    tools: unknown[];
    safetySettings: unknown[] | null;
    toolConfig?: Record<string, unknown>;
    useTools: boolean;
    thinkingLevel?: "off" | "low" | "medium" | "high" | "minimal" | "xhigh";
    cachedContent?: string;
    acc?: { full: string; reasoning?: string; toolInvoked?: boolean };
    abortSignal?: AbortSignal;
    ragSources?: Array<{
      filename: string;
      documentId: string;
      chunkId: string;
      similarity: number;
    }>;
    executeTool?: ChatStreamParams["executeTool"];
  }
): Promise<StreamResult> {
  const { ai, model, contents: rawContents, sysPrompt, safetySettings, thinkingLevel } = params;
  // Strip helper-only fields (e.g. `filename`) before initial and continuation Gemini API calls
  const contents = sanitizeGeminiContents(rawContents);

  if (params.acc) {
    params.acc.full = "";
    params.acc.reasoning = "";
    params.acc.toolInvoked = false;
  }

  // Resolve Thinking Models
  const normalized = normalizeModelForApi(model);
  const apiModel = normalized;

  // Thinking config - different API format for different model families
  // Gemini 4: Always-On thinking ("low", "medium", "high", "xhigh"; default "high", cannot be disabled)
  // Gemini 3+: uses thinkingLevel (enum: MINIMAL, LOW, MEDIUM, HIGH)
  let thinkingConfig:
    | { thinkingLevel?: GeminiSdkThinkingLevel; includeThoughts?: boolean }
    | undefined;

  let effectiveThinkingLevel = thinkingLevel;

  if (isGemini4Model(model)) {
    const requested =
      !thinkingLevel || thinkingLevel === "off"
        ? thinkingLevel === "off"
          ? "low"
          : "high"
        : thinkingLevel;
    const clampedLevel = clampGeminiThinkingLevel(model, requested);
    effectiveThinkingLevel = clampedLevel;
    thinkingConfig = {
      thinkingLevel: toGeminiSdkThinkingLevel(clampedLevel),
      includeThoughts: true,
    };
  } else if (thinkingLevel && thinkingLevel !== "off") {
    if (modelSupportsThinking(model)) {
      // Gemini 3+: clamp level to model capabilities and send canonical uppercase ThinkingLevel enum
      // INVARIANT: Never send thinkingBudget
      const clampedLevel = clampGeminiThinkingLevel(model, thinkingLevel);
      effectiveThinkingLevel = clampedLevel;
      thinkingConfig = {
        thinkingLevel: toGeminiSdkThinkingLevel(clampedLevel),
        includeThoughts: true,
      };
    }
    // Other models: no thinking config (would cause API error)
  }

  let full = "";
  let groundingMetadata: unknown = null;
  let urlContextMetadata: unknown = null;
  let promptFeedback: unknown = null;
  let finishReason = "";
  let safetyRatings: unknown = null;
  // Collect ALL signatures during streaming for multi-step function calling
  const thoughtSignatures: string[] = [];
  const seenSignatures = new Set<string>();
  // Token usage metadata (usually in final chunk)
  let usageMetadata: UsageMetadata | undefined;
  // Collect all response parts for Gemini 3 tool context circulation
  const allResponseParts: unknown[] = [];

  const maxTokens = getModelMaxOutputTokens(model);
  const timeoutMs = getStreamTimeout(model, effectiveThinkingLevel);
  const idleTimeoutMs = Math.max(timeoutMs / 2, 30_000);
  streamLogger.info(
    `Executing stream for model: ${model} with maxTokens: ${maxTokens}, timeout: ${timeoutMs}ms, idleTimeout: ${idleTimeoutMs}ms, thinkingLevel: ${effectiveThinkingLevel || "off"}`
  );

  let systemInstruction: SystemInstruction | undefined = undefined;
  // When cachedContent is active, system instruction + tools + toolConfig
  // are already in the cache (Strategy B: Composite Cache) - skip them all
  if (!params.cachedContent && sysPrompt && sysPrompt.trim()) {
    systemInstruction = {
      role: "system",
      parts: [{ text: sysPrompt }],
    };
  }

  let stream: AsyncIterable<unknown>;
  try {
    // Call the API and handle both Promise and direct AsyncIterable returns
    stream = await withPreTokenStreamRetry(
      async () => {
        const streamResult = ai.models.generateContentStream({
          model: apiModel,
          contents,
          config: {
            systemInstruction,
            maxOutputTokens:
              typeof maxTokens === "number" && !isNaN(maxTokens) ? maxTokens : undefined,
            safetySettings:
              Array.isArray(safetySettings) && safetySettings.length > 0
                ? safetySettings
                : undefined,
            thinkingConfig,
            // When cachedContent is active, tools + toolConfig are IN the cache - don't send separately
            tools:
              !params.cachedContent &&
              params.useTools &&
              Array.isArray(params.tools) &&
              params.tools.length > 0
                ? params.tools
                : undefined,
            toolConfig: !params.cachedContent && params.useTools ? params.toolConfig : undefined,
            // Explicit context caching: reference composite cache (sysInstruction + tools)
            cachedContent: params.cachedContent,
            abortSignal: params.abortSignal,
          },
        });

        // If it's a Promise, wrap with timeout. Otherwise use directly.
        if (streamResult instanceof Promise) {
          return withTimeout(streamResult, timeoutMs);
        }
        // For direct AsyncIterable, we can't timeout the initial call,
        // but we'll get fast failure if the service is down
        return streamResult;
      },
      {
        signal: params.abortSignal,
        canRetry: () => !(params.acc?.full || params.acc?.reasoning || params.acc?.toolInvoked),
      }
    );
  } catch (err: unknown) {
    // Handle timeout specifically
    if (err instanceof StreamTimeoutError) {
      streamLogger.error(`Stream timeout after ${timeoutMs}ms for model: ${apiModel}`);
      sendEvent(controller, "error", {
        message: `Request timed out after ${Math.round(timeoutMs / 1000)} seconds. Please try again.`,
        code: "STREAM_TIMEOUT",
        isTimeout: true,
      });
    } else {
      streamLogger.error("generateContentStream top-level error:", err);
    }
    // Rethrow to be caught by runStreamWithFallback
    throw err;
  }

  const emitEvent = (event: string, data: unknown) => {
    sendEvent(controller, event, data as Record<string, unknown>);
  };
  let fullReasoning = "";
  let currentRoundResponseParts: unknown[] = [];

  const consumeGeminiChunk = (chunk: unknown, collectResponseParts: boolean) => {
    const pf = pick(chunk, ["promptFeedback", "prompt_feedback"]);
    if (pf) promptFeedback = pf;

    const candidates = (chunk as { candidates?: unknown[] })?.candidates;
    const parts = (candidates?.[0] as { content?: { parts?: unknown[] } } | undefined)?.content
      ?.parts;

    if (Array.isArray(parts)) {
      for (const rawPart of parts) {
        const part = rawPart as {
          text?: string;
          thought?: boolean | string;
          functionCall?: unknown;
          functionResponse?: unknown;
          executableCode?: { code?: string; language?: string };
          codeExecutionResult?: { output?: string; outcome?: string };
        };

        if (part.functionCall || part.functionResponse) continue;

        if (part.executableCode?.code) {
          const lang = part.executableCode.language?.toLowerCase() || "python";
          const codeBlock = `\n\`\`\`${lang}\n${part.executableCode.code}\n\`\`\`\n`;
          full += codeBlock;
          if (params.acc) params.acc.full = full;
          sendEvent(controller, "token", { t: codeBlock });
          continue;
        }
        if (part.codeExecutionResult?.output) {
          const outputBlock = `\n**Output:**\n\`\`\`\n${part.codeExecutionResult.output}\n\`\`\`\n`;
          full += outputBlock;
          if (params.acc) params.acc.full = full;
          sendEvent(controller, "token", { t: outputBlock });
          continue;
        }

        if (
          (part.thought === true && typeof part.text === "string") ||
          typeof part.thought === "string"
        ) {
          const thoughtText =
            typeof part.thought === "string" ? part.thought : (part.text as string);
          if (thoughtText) {
            fullReasoning = accumulateReasoning(fullReasoning, thoughtText);
            if (params.acc) params.acc.reasoning = fullReasoning;
            sendThinkingChunk(controller, thoughtText);
          }
          continue;
        }

        if (typeof part.text === "string") {
          full += part.text;
          if (params.acc) params.acc.full = full;
          sendEvent(controller, "token", { t: part.text });
        }
      }
    } else {
      const t = safeText(chunk);
      if (t) {
        full += t;
        if (params.acc) params.acc.full = full;
        sendEvent(controller, "token", { t });
      }
    }

    const chunkSignatures = extractAllThoughtSignatures(chunk);
    for (const sig of chunkSignatures) {
      if (!seenSignatures.has(sig)) {
        thoughtSignatures.push(sig);
        seenSignatures.add(sig);
      }
    }

    const cand = (chunk as { candidates?: unknown[] })?.candidates?.[0] as
      | {
          groundingMetadata?: unknown;
          grounding_metadata?: unknown;
          urlContextMetadata?: unknown;
          url_context_metadata?: unknown;
          finishReason?: string;
          finish_reason?: string;
          safetyRatings?: unknown;
          safety_ratings?: unknown;
        }
      | undefined;

    if (cand) {
      if (cand.groundingMetadata || cand.grounding_metadata) {
        groundingMetadata = cand.groundingMetadata || cand.grounding_metadata;
      }
      if (cand.urlContextMetadata || cand.url_context_metadata) {
        urlContextMetadata = cand.urlContextMetadata || cand.url_context_metadata;
      }
      const fr = pick<string>(cand, ["finishReason", "finish_reason"]);
      if (fr) finishReason = fr;
      const sr = pick(cand, ["safetyRatings", "safety_ratings"]);
      if (sr) safetyRatings = sr;
    }

    const rawUsage = (chunk as { usageMetadata?: unknown })?.usageMetadata as
      | {
          promptTokenCount?: number;
          candidatesTokenCount?: number;
          thoughtsTokenCount?: number;
          cachedContentTokenCount?: number;
          cached_content_token_count?: number;
          totalTokenCount?: number;
        }
      | undefined;
    if (rawUsage) {
      const cachedContentTokenCount =
        rawUsage.cachedContentTokenCount ?? rawUsage.cached_content_token_count;
      usageMetadata = {
        promptTokenCount: rawUsage.promptTokenCount,
        candidatesTokenCount: rawUsage.candidatesTokenCount,
        thoughtsTokenCount: rawUsage.thoughtsTokenCount,
        ...(cachedContentTokenCount !== undefined ? { cachedContentTokenCount } : {}),
        totalTokenCount: rawUsage.totalTokenCount,
      };
    }

    if (collectResponseParts) {
      const fcCand = (chunk as { candidates?: unknown[] })?.candidates?.[0] as
        | { content?: { parts?: unknown[] } }
        | undefined;
      if (fcCand?.content?.parts) {
        for (const part of fcCand.content.parts) {
          allResponseParts.push(part);
          currentRoundResponseParts.push(part);
        }
      }
    }
  };

  try {
    let activeContents: unknown[] = [...contents];
    let activeStream: AsyncIterable<unknown> = stream;

    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      if (params.abortSignal?.aborted) break;

      currentRoundResponseParts = [];
      const pendingFcParts: Array<{
        functionCall: { name: string; args: Record<string, unknown>; id?: string };
      }> = [];
      let detectedFinishFn = false;

      for await (const chunk of withIdleTimeout(activeStream, idleTimeoutMs)) {
        if (params.abortSignal?.aborted) break;

        consumeGeminiChunk(chunk, true);

        const fcCand = (chunk as { candidates?: unknown[] })?.candidates?.[0] as
          | { content?: { parts?: unknown[] }; finishReason?: string }
          | undefined;
        const fcFinish = fcCand?.finishReason;
        const fcParts = (fcCand?.content?.parts || []) as Array<{
          functionCall?: { name: string; args: Record<string, unknown>; id?: string };
        }>;
        if (fcFinish === "FUNCTION_CALL" || fcFinish === "function_call") {
          detectedFinishFn = true;
        }
        for (const p of fcParts) {
          if (p.functionCall) {
            pendingFcParts.push({ functionCall: p.functionCall });
          }
        }
      }

      // Stream round exited -> withIdleTimeout timer closed before tool execution
      if (params.abortSignal?.aborted || pendingFcParts.length === 0 || round >= MAX_TOOL_ROUNDS) {
        break;
      }

      if (params.acc) params.acc.toolInvoked = true;
      if (!detectedFinishFn) {
        streamLogger.info(
          `Function call detected via parts content (round ${round}, count=${pendingFcParts.length})`
        );
      }

      const functionResponses: GeminiFunctionResponse[] = [];
      await withToolKeepalive(controller, params.abortSignal, async () => {
        for (let callIdx = 0; callIdx < pendingFcParts.length; callIdx++) {
          if (params.abortSignal?.aborted) break;
          const part = pendingFcParts[callIdx]!;
          const { name, args, id } = part.functionCall;
          if (callIdx >= MAX_TOOL_CALLS_PER_ROUND) {
            functionResponses.push(
              buildFunctionResponse(part.functionCall, {
                result: "",
                error: JSON.stringify({
                  ok: false,
                  errorCode: "TOOL_CALL_LIMIT_EXCEEDED",
                  message: `Exceeded maximum of ${MAX_TOOL_CALLS_PER_ROUND} tool calls per round.`,
                }),
              })
            );
            continue;
          }
          streamLogger.info(`Function call: ${name}${id ? ` (id: ${id})` : ""}`);
          sendEvent(controller, "meta", { type: "functionCall", name, args });
          const result = params.executeTool
            ? await params.executeTool(name, args || {}, emitEvent, params.abortSignal)
            : await executeFunction(name, args || {});
          functionResponses.push(buildFunctionResponse(part.functionCall, result));
        }
      });

      if (params.abortSignal?.aborted || functionResponses.length === 0) break;

      const rawModelParts =
        currentRoundResponseParts.length > 0 ? currentRoundResponseParts : pendingFcParts;
      const modelParts = modelSupportsThinking(apiModel)
        ? ensureFunctionCallSignature(rawModelParts)
        : rawModelParts;
      activeContents = [
        ...activeContents,
        { role: "model", parts: modelParts },
        { role: "user", parts: functionResponses.map((fr) => ({ functionResponse: fr })) },
      ];

      const contConfig: Record<string, unknown> = {
        abortSignal: params.abortSignal,
        maxOutputTokens: typeof maxTokens === "number" && !isNaN(maxTokens) ? maxTokens : undefined,
        safetySettings:
          Array.isArray(safetySettings) && safetySettings.length > 0 ? safetySettings : undefined,
      };
      if (thinkingConfig) {
        contConfig.thinkingConfig = { ...thinkingConfig };
      }
      if (params.cachedContent) {
        // Keep cachedContent untouched (cannot mix tools/toolConfig separately with cachedContent)
        contConfig.cachedContent = params.cachedContent;
      } else {
        contConfig.systemInstruction = systemInstruction;
        contConfig.tools =
          params.useTools && Array.isArray(params.tools) && params.tools.length > 0
            ? params.tools
            : undefined;
        if (params.useTools) {
          contConfig.toolConfig =
            round + 1 >= MAX_TOOL_ROUNDS
              ? {
                  ...(params.toolConfig || {}),
                  functionCallingConfig: { mode: "NONE" },
                }
              : params.toolConfig;
        }
      }

      const hasMultimodalFnResponse = functionResponses.some(
        (fr) => Array.isArray(fr.parts) && fr.parts.length > 0
      );
      const callGeminiContinuation = async () => {
        const contResult = params.ai.models.generateContentStream({
          model: apiModel,
          contents: activeContents as unknown[],
          config: contConfig,
        });
        return contResult instanceof Promise
          ? await withTimeout(contResult, timeoutMs)
          : contResult;
      };

      try {
        activeStream = await callGeminiContinuation();
      } catch (contErr: unknown) {
        if (hasMultimodalFnResponse && isHttp400Error(contErr)) {
          const textOnlyParts = functionResponses.map((fr) => {
            const { parts: _parts, ...rest } = fr;
            return { functionResponse: rest };
          });
          activeContents[activeContents.length - 1] = { role: "user", parts: textOnlyParts };
          streamLogger.warn(
            `Gemini model "${apiModel}" rejected multimodal functionResponse.parts with HTTP 400; retrying round ${round + 1} without parts.`
          );
          activeStream = await callGeminiContinuation();
        } else {
          throw contErr;
        }
      }
    }
  } catch (streamErr: unknown) {
    if (streamErr instanceof StreamTimeoutError) {
      streamLogger.error(`Stream idle timeout after ${idleTimeoutMs}ms for model: ${apiModel}`);
      sendEvent(controller, "error", {
        message: `Request timed out after ${Math.round(idleTimeoutMs / 1000)} seconds. Please try again.`,
        code: "STREAM_TIMEOUT",
        isTimeout: true,
      });
    }
    throw streamErr;
  }

  return {
    full,
    reasoning: fullReasoning || undefined,
    ragSources: params.ragSources,
    groundingMetadata,
    urlContextMetadata,
    promptFeedback,
    finishReason,
    safetyRatings,
    // Legacy: provide last signature for backward compatibility
    thoughtSignature:
      thoughtSignatures.length > 0 ? thoughtSignatures[thoughtSignatures.length - 1] : undefined,
    thoughtSignatures,
    usageMetadata,
    allResponseParts: allResponseParts.length > 0 ? allResponseParts : undefined,
  };
}

async function runStreamWithFallback(
  controller: ReadableStreamDefaultController<Uint8Array>,
  params: {
    ai: ChatStreamParams["ai"];
    model: string;
    contents: unknown[];
    sysPrompt: string;
    tools: unknown[];
    safetySettings: unknown[] | null;
    toolConfig?: Record<string, unknown>;
    thinkingLevel?: "off" | "low" | "medium" | "high" | "minimal" | "xhigh";
    cachedContent?: string;
    acc?: { full: string; reasoning?: string; toolInvoked?: boolean };
    abortSignal?: AbortSignal;
    ragSources?: Array<{
      filename: string;
      documentId: string;
      chunkId: string;
      similarity: number;
    }>;
    executeTool?: ChatStreamParams["executeTool"];
  }
): Promise<StreamResult> {
  const {
    ai,
    model,
    contents,
    sysPrompt,
    tools,
    safetySettings,
    toolConfig,
    thinkingLevel,
    cachedContent,
    acc,
    abortSignal,
    ragSources,
    executeTool,
  } = params;

  // Helper to extract detailed error info from Gemini API errors
  const extractGeminiErrorInfo = (
    err: unknown
  ): {
    message: string;
    code: string;
    status: number;
    isRateLimit: boolean;
    isNonRetryableClientError: boolean;
    retryAfter?: number;
  } => {
    const e = err as {
      status?: number;
      code?: number;
      message?: string;
      error?: { message?: string; code?: number; status?: string };
    };

    // Try to extract numeric status code (string error codes like ECONNRESET fall back to 500)
    const rawCandidates: unknown[] = [e.status, e.code, e.error?.code];
    const numericStatus = rawCandidates.find(
      (v): v is number => typeof v === "number" && Number.isFinite(v)
    );
    const status = numericStatus ?? 500;
    const isRateLimit = status === 429;

    // Try to extract message
    const message = e.message || e.error?.message || "Stream error";

    // Check for non-retryable client / tier / permission errors (401/403/404 or free tier errors)
    const isFreeTierOrPermissionError =
      status === 401 ||
      status === 403 ||
      status === 404 ||
      /free tier|permission_denied|not_found|not available on the free tier/i.test(message);

    if (isFreeTierOrPermissionError) {
      if (isGemini4Model(model) || /free tier|not available on the free tier/i.test(message)) {
        return {
          message:
            "Gemini 4 models require a paid-tier Gemini API key and are not available on the Free tier.",
          code: "MODEL_TIER_RESTRICTED",
          status: status === 500 ? 403 : status,
          isRateLimit: false,
          isNonRetryableClientError: true,
        };
      }
      return {
        message: message.length > 200 ? message.substring(0, 200) + "..." : message,
        code: "STREAM_ERROR",
        status,
        isRateLimit: false,
        isNonRetryableClientError: true,
      };
    }

    // For 429 errors, try to parse the nested JSON message
    if (isRateLimit && message.includes("exceeded your current quota")) {
      // Extract retry delay if present
      const retryMatch = message.match(/retry in ([\d.]+)s/i);
      const retryAfter = retryMatch ? parseFloat(retryMatch[1]) : undefined;

      return {
        message: "API quota exceeded. Please try again later or switch to a different model.",
        code: "RATE_LIMIT_EXCEEDED",
        status: 429,
        isRateLimit: true,
        isNonRetryableClientError: true,
        retryAfter,
      };
    }

    // For other errors
    return {
      message: message.length > 200 ? message.substring(0, 200) + "..." : message,
      code: isRateLimit ? "RATE_LIMIT_EXCEEDED" : "STREAM_ERROR",
      status,
      isRateLimit,
      isNonRetryableClientError: isRateLimit,
    };
  };

  try {
    return await executeStream(controller, {
      ai,
      model,
      contents,
      sysPrompt,
      tools,
      safetySettings,
      toolConfig,
      useTools: true,
      thinkingLevel,
      cachedContent,
      acc,
      abortSignal,
      ragSources,
      executeTool,
    });
  } catch (err) {
    if (abortSignal?.aborted || err instanceof StreamTimeoutError) {
      throw err;
    }

    const toolNames = (tools as Array<Record<string, unknown>>)
      .map((t) => Object.keys(t).join(","))
      .join("; ");
    streamLogger.error(`[TOOLS FALLBACK] model=${model} tools=[${toolNames}] error:`, err);

    // Extract error info before trying fallback
    const errorInfo = extractGeminiErrorInfo(err);

    // For rate limit, non-retryable client/tier errors, or exhausted transient/transport retries, emit error immediately
    if (
      errorInfo.isRateLimit ||
      errorInfo.isNonRetryableClientError ||
      isTransientUpstreamStreamError(err, Number.POSITIVE_INFINITY)
    ) {
      sendEvent(controller, "error", {
        message: errorInfo.message,
        code: errorInfo.code,
        status: errorInfo.status,
        ...(errorInfo.isRateLimit ? { isRateLimit: true, retryAfter: errorInfo.retryAfter } : {}),
      });
      throw err;
    }

    // If no tools were active OR any output/tool call already streamed, emit error once and rethrow
    const hasEmittedOutput = Boolean(acc?.full || acc?.reasoning || acc?.toolInvoked);
    if (!Array.isArray(tools) || tools.length === 0 || hasEmittedOutput) {
      sendEvent(controller, "error", {
        message: errorInfo.message,
        code: errorInfo.code,
        status: errorInfo.status,
      });
      throw err;
    }

    try {
      // If we failed with tools before emitting any output, retry without tools (keep thinking config & ragSources)
      sendEvent(controller, "meta", {
        type: "webSearchFallback",
        message: "Tools not supported. Retrying without web search.",
      });
      return await executeStream(controller, {
        ai,
        model,
        contents,
        sysPrompt,
        tools,
        safetySettings,
        useTools: false,
        thinkingLevel,
        acc,
        abortSignal,
        ragSources,
        executeTool,
      });
    } catch (err2) {
      if (err2 instanceof StreamTimeoutError || abortSignal?.aborted) {
        throw err2;
      }
      streamLogger.error("stream error (fallback):", err2);
      const fallbackErrorInfo = extractGeminiErrorInfo(err2);
      sendEvent(controller, "error", {
        message: fallbackErrorInfo.message,
        code: fallbackErrorInfo.code,
        status: fallbackErrorInfo.status,
        isRateLimit: fallbackErrorInfo.isRateLimit,
        retryAfter: fallbackErrorInfo.retryAfter,
      });
      throw err2;
    }
  }
}

export function createChatReadableStream(params: ChatStreamParams): ReadableStream<Uint8Array> {
  const {
    ai,
    model,
    contents,
    sysPrompt,
    tools,
    safetySettings,
    toolConfig,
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
    initialUrlContext,
    onStreamFinally,
    executeTool,
    getGeneratedImages,
    markImagesPersisted,
    cleanupUnpersistedImages,
  } = params;

  const ac = new AbortController();
  let isCancelled = false;
  let cleanupPromise: Promise<void> | null = null;
  const runOnStreamFinallyOnce = (): Promise<void> => {
    if (!onStreamFinally) return Promise.resolve();
    if (!cleanupPromise) {
      cleanupPromise = Promise.resolve()
        .then(() => onStreamFinally())
        .catch((cleanupErr: unknown) => {
          streamLogger.warn(
            "Gemini onStreamFinally cleanup failed:",
            cleanupErr instanceof Error ? cleanupErr.message : "Unknown"
          );
        });
    }
    return cleanupPromise;
  };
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

  const acc = { full: "", reasoning: "", toolInvoked: false };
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
        streamLogger.error("Failed to save partial message in Gemini safety net:", saveErr);
      }
    }
  };

  return new ReadableStream({
    cancel() {
      isCancelled = true;
      ac.abort();
      void runOnStreamFinallyOnce().catch(() => {});
    },
    async start(controller) {
      try {
        // Send initial meta events
        sendInitialMetaEvents(controller, {
          createdConversation,
          enableWebSearch,
          WEB_SEARCH_AVAILABLE,
          cookieWeb,
          gemMeta,
          modelMeta,
          model,
          ragSources: params.ragSources,
          initialUrlContext,
        });

        // Generate optimistic title if needed
        await generateAndSendOptimisticTitle(
          controller,
          shouldGenerateTitle,
          content,
          conversationId,
          generateOptimisticTitle
        );

        // Execute stream with fallback
        const streamResult = await runStreamWithFallback(controller, {
          ai,
          model,
          contents,
          sysPrompt,
          tools,
          safetySettings,
          toolConfig,
          thinkingLevel,
          cachedContent: params.cachedContent,
          acc,
          abortSignal: ac.signal,
          ragSources: params.ragSources,
          executeTool,
        });

        // Check cancellation right after stream finishes
        if (isCancelled || ac.signal.aborted) {
          await savePartialOnce();
          sendEvent(controller, "done", { ok: false });
          return;
        }

        // Handle safety blocking
        const { full: finalFull, isActuallyBlocked } = handleSafetyBlocking(
          controller,
          streamResult.full,
          streamResult.promptFeedback,
          streamResult.finishReason,
          streamResult.safetyRatings
        );

        // Mandatory gate check right before processPostStream (S1)
        if (isCancelled || ac.signal.aborted) {
          await savePartialOnce();
          sendEvent(controller, "done", { ok: false });
          return;
        }

        // Process metadata - collect sources/urlContext for DB persistence
        const sources = processGroundingMetadata(controller, streamResult.groundingMetadata);
        const processedUrlContext = processUrlContextMetadata(
          controller,
          streamResult.urlContextMetadata,
          initialUrlContext
        );
        const urlContext = Array.isArray(processedUrlContext)
          ? processedUrlContext
          : Array.isArray(initialUrlContext)
            ? initialUrlContext
            : [];

        // Post-stream processing: pass finalFull, reasoning, and generated chat images
        const generatedImages = getGeneratedImages?.() ?? [];
        const persisted = await processPostStream(controller, {
          full: finalFull,
          reasoning: streamResult.reasoning,
          ragSources: params.ragSources,
          isActuallyBlocked,
          shouldGenerateTitle,
          conversationId,
          userId,
          contextMessages,
          content,
          appendToContext,
          upsertAssistantMessage,
          setConversationAutoTitle,
          generateFinalTitle,
          thoughtSignatures: streamResult.thoughtSignatures,
          usageMetadata: streamResult.usageMetadata,
          sources,
          urlContext,
          model,
          hasGeneratedImages: generatedImages.length > 0,
          extraMeta:
            generatedImages.length > 0 ? buildGeneratedImagesMeta(generatedImages) : undefined,
        });
        if (persisted && generatedImages.length > 0) {
          markImagesPersisted?.();
        }

        // Send thought signatures SSE event for ephemeral compare commits
        if (
          Array.isArray(streamResult.thoughtSignatures) &&
          streamResult.thoughtSignatures.length > 0
        ) {
          sendEvent(controller, "meta", {
            type: "thoughtSignatures",
            thoughtSignatures: streamResult.thoughtSignatures,
          });
        }

        // Send usage metadata SSE event (for client display)
        if (streamResult.usageMetadata) {
          sendEvent(controller, "meta", {
            type: "usageMetadata",
            promptTokenCount: streamResult.usageMetadata.promptTokenCount,
            candidatesTokenCount: streamResult.usageMetadata.candidatesTokenCount,
            thoughtsTokenCount: streamResult.usageMetadata.thoughtsTokenCount,
            ...(streamResult.usageMetadata.cachedContentTokenCount !== undefined
              ? { cachedContentTokenCount: streamResult.usageMetadata.cachedContentTokenCount }
              : {}),
            totalTokenCount: streamResult.usageMetadata.totalTokenCount,
          });
        }

        sendEvent(controller, "done", { ok: true });
      } catch (err) {
        await savePartialOnce();
        streamLogger.error("createChatReadableStream error:", err);
        sendEvent(controller, "done", { ok: false });
      } finally {
        await cleanupUnpersistedImages?.();
        await runOnStreamFinallyOnce();
        try {
          controller.close();
        } catch {
          // Ignore if already closed
        }
      }
    },
  });
}

// Export internal functions used by other stream modules
export { sendInitialMetaEvents, generateAndSendOptimisticTitle };
