// /lib/features/novelcrafter/streamProviders.server.ts
// Provider-specific streaming adapters for Novelcrafter (Gemini, Anthropic, OpenAI-compatible).

import type OpenAI from "openai";
import { HarmBlockThreshold, HarmCategory, type ThinkingLevel } from "@google/genai";
import { createGenAIClient, getGenAIClient } from "@/lib/core/genaiClient";
import { buildMinimalThinkingConfig, toGeminiSdkThinkingLevel } from "@/lib/core/geminiSdkHelpers";
import { getClaudeClient } from "@/lib/core/claudeClient";
import { withPreTokenStreamRetry } from "@/lib/core/streamRetry";
import { getGroqClient } from "@/lib/core/groqClient";
import { getOpenRouterClient } from "@/lib/core/openRouterClient";
import { getOpenUncensoredClient } from "@/lib/core/openUncensoredClient";
import { getVeniceClient } from "@/lib/core/veniceClient";
import { buildVeniceRequestParams } from "@/lib/core/veniceHelpers";
import {
  buildOpenUncensoredRequestParams,
  extractOpenUncensoredReasoning,
  OPENUNCENSORED_DEFAULT_MAX_TOKENS,
} from "@/lib/core/openUncensoredHelpers";
import { createThinkTagStreamSplitter } from "@/lib/core/thinkTags";
import {
  clampGeminiThinkingLevel,
  getModelMaxOutputTokens,
  isGemini4Model,
  isOpenRouterReasoningModel,
  modelSupportsOpenUncensoredReasoningEffort,
  modelSupportsThinking,
} from "@/lib/core/modelRegistry";
import { CLAUDE_API_MODELS } from "@/lib/utils/constants";
import type { NovelcrafterStreamRequest, ProviderChatMessage } from "./types";
import {
  normalizeFinishReason,
  type EmitModelOutputFn,
  type NovelcrafterStreamFinishReason,
} from "./streamRouting.server";

const DEFAULT_NOVELCRAFTER_SAFETY_SETTINGS = [
  { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
  { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
  {
    category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
    threshold: HarmBlockThreshold.BLOCK_NONE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
    threshold: HarmBlockThreshold.BLOCK_NONE,
  },
];

const MIN_REASONING_OUTPUT_TOKENS = 4096;

export type NovelcrafterThinkingMode = "default" | "light" | "minimal";
/** Local union (structural subtype of StrataThinkingLevel) — zero import from local-llm/* (AF-06). */
export type NovelcrafterStrataThinkingLevel = "off" | "low";

export interface NovelcrafterExecutionProfile {
  thinkingMode: NovelcrafterThinkingMode;
  /** Applied only to temperature-compatible providers (never Gemini 3/4, Anthropic Direct, or OpenRouter Claude). */
  temperature: number;
  /** Floor for always-on reasoning OpenUncensored models (Kimi, GLM 5.3, MiMo) to avoid reasoning loops. */
  alwaysOnReasoningMinTemperature: number;
  strataThinkingLevel: NovelcrafterStrataThinkingLevel;
  strataSamplingMode: "default" | "creative";
}

export function resolveNovelcrafterExecutionProfile(
  request: Pick<NovelcrafterStreamRequest, "feature" | "bibleTarget" | "wizardTask">
): NovelcrafterExecutionProfile {
  if (
    (request.feature === "bible" &&
      (request.wizardTask === "blueprint" ||
        request.wizardTask === "interview" ||
        request.wizardTask === "style_dna" ||
        request.wizardTask === "next_choices")) ||
    (request.feature === "bible" && request.bibleTarget === "chapter_summary")
  ) {
    return {
      thinkingMode: "minimal",
      temperature: 0.35,
      alwaysOnReasoningMinTemperature: 0.45,
      strataThinkingLevel: "off",
      strataSamplingMode: "default",
    };
  }

  if (
    (request.feature === "bible" && request.wizardTask === "polish") ||
    request.feature === "feedback"
  ) {
    return {
      thinkingMode: "light",
      temperature: 0.4,
      alwaysOnReasoningMinTemperature: 0.5,
      strataThinkingLevel: "low",
      strataSamplingMode: "default",
    };
  }

  if (
    request.feature === "bible" &&
    (request.bibleTarget === "synopsis" ||
      request.bibleTarget === "characters" ||
      request.bibleTarget === "worldbuilding" ||
      request.bibleTarget === "outline" ||
      request.bibleTarget === "scenes")
  ) {
    return {
      thinkingMode: "default",
      temperature: 0.65,
      alwaysOnReasoningMinTemperature: 0.65,
      strataThinkingLevel: "low",
      strataSamplingMode: "creative",
    };
  }

  return {
    thinkingMode: "default",
    temperature: 0.8,
    alwaysOnReasoningMinTemperature: 0.8,
    strataThinkingLevel: "low",
    strataSamplingMode: "creative",
  };
}

export interface StreamProviderExecutionOptions {
  thinkingMode?: NovelcrafterThinkingMode;
  /** Applied strictly to temperature-compatible providers (OpenUncensored, OpenRouter non-Claude, Groq). */
  temperature?: number;
  /** Safe floor for always-on reasoning OpenUncensored models (Kimi, GLM 5.3, MiMo). */
  alwaysOnReasoningMinTemperature?: number;
  /** Optional normalized multi-turn conversation messages (used by Workshop Chat). */
  messages?: readonly ProviderChatMessage[];
  /** Applied strictly inside streamGeminiProvider (Gemini SDK only); never sent to Anthropic/OpenAI-compatible providers. */
  responseMimeType?: "application/json";
  /** Safe floor >= 4096 is enforced for thinking/reasoning models so reasoning tokens do not starve output. */
  maxOutputTokens?: number;
  /** Optional user-supplied Gemini BYOK API key (strictly applied inside streamGeminiProvider only). */
  geminiApiKey?: string;
}

export async function streamGeminiProvider(
  model: string,
  systemInstruction: string,
  userPrompt: string,
  emitModelOutput: EmitModelOutputFn,
  signal?: AbortSignal,
  options?: StreamProviderExecutionOptions
): Promise<NovelcrafterStreamFinishReason> {
  const trimmedByokKey = options?.geminiApiKey?.trim();
  const client = trimmedByokKey ? createGenAIClient(trimmedByokKey) : getGenAIClient();
  const modelMaxTokens = getModelMaxOutputTokens(model);
  const requestedMax = options?.maxOutputTokens;
  const minOutputTokens = Math.max(
    requestedMax ?? 0,
    modelSupportsThinking(model) ? MIN_REASONING_OUTPUT_TOKENS : 1
  );
  const maxOutputTokens =
    requestedMax !== undefined
      ? modelMaxTokens !== undefined
        ? Math.min(modelMaxTokens, minOutputTokens)
        : minOutputTokens
      : modelMaxTokens;

  let thinkingConfig: { thinkingLevel?: ThinkingLevel; includeThoughts: boolean } | undefined;
  if (options?.thinkingMode === "minimal") {
    const minimal = buildMinimalThinkingConfig(model);
    if (minimal) {
      thinkingConfig = {
        thinkingLevel: minimal.thinkingLevel,
        includeThoughts: false,
      };
    }
  } else if (options?.thinkingMode === "light" && modelSupportsThinking(model)) {
    const clamped = clampGeminiThinkingLevel(model, "low");
    thinkingConfig = {
      thinkingLevel: toGeminiSdkThinkingLevel(clamped),
      includeThoughts: true,
    };
  } else if (isGemini4Model(model)) {
    const clamped = clampGeminiThinkingLevel(model, "high");
    thinkingConfig = {
      thinkingLevel: toGeminiSdkThinkingLevel(clamped),
      includeThoughts: true,
    };
  } else if (modelSupportsThinking(model) && model.startsWith("gemini-3")) {
    const clamped = clampGeminiThinkingLevel(model, "low");
    thinkingConfig = {
      thinkingLevel: toGeminiSdkThinkingLevel(clamped),
      includeThoughts: true,
    };
  }

  const contents =
    options?.messages && options.messages.length > 0
      ? options.messages.map((msg) => ({
          role: msg.role === "assistant" ? ("model" as const) : ("user" as const),
          parts: [{ text: msg.content }],
        }))
      : [{ role: "user" as const, parts: [{ text: userPrompt }] }];

  // Gemini 3/4 Thinking: NEVER send custom temperature (keeps default 1.0 to avoid reasoning loops).
  const responseStream = await withPreTokenStreamRetry(
    () =>
      client.models.generateContentStream({
        model,
        contents,
        config: {
          systemInstruction,
          maxOutputTokens,
          thinkingConfig,
          ...(options?.responseMimeType ? { responseMimeType: options.responseMimeType } : {}),
          safetySettings: DEFAULT_NOVELCRAFTER_SAFETY_SETTINGS,
          abortSignal: signal,
        },
      }),
    { signal }
  );

  let emittedTokenChunks = 0;
  let lastFinishReason: string | undefined;
  let lastBlockReason: string | undefined;

  for await (const chunk of responseStream) {
    if (signal?.aborted) break;

    const typedChunk = chunk as {
      text?: string;
      promptFeedback?: { blockReason?: string };
      candidates?: Array<{
        finishReason?: string;
        content?: { parts?: unknown[] };
      }>;
    };

    if (typedChunk.promptFeedback?.blockReason) {
      lastBlockReason = String(typedChunk.promptFeedback.blockReason);
    }

    const candidate = typedChunk.candidates?.[0];
    if (candidate?.finishReason) {
      lastFinishReason = String(candidate.finishReason);
    }

    const parts = candidate?.content?.parts;
    if (Array.isArray(parts) && parts.length > 0) {
      for (const rawPart of parts) {
        const part = rawPart as { text?: string; thought?: boolean };
        if (typeof part.text === "string" && part.text.length > 0) {
          if (part.thought) {
            emitModelOutput("thinking", part.text);
          } else {
            emittedTokenChunks += 1;
            emitModelOutput("token", part.text);
          }
        }
      }
    } else if (typeof typedChunk.text === "string" && typedChunk.text.length > 0) {
      emittedTokenChunks += 1;
      emitModelOutput("token", typedChunk.text);
    }
  }

  if (!signal?.aborted && emittedTokenChunks === 0) {
    const reasonDetail = lastBlockReason || lastFinishReason || "EMPTY_RESPONSE";
    throw new Error(
      `Model ${model} returned an empty response (reason: ${reasonDetail}). Please adjust the scene or switch models.`
    );
  }

  return normalizeFinishReason(lastBlockReason || lastFinishReason);
}

export async function streamAnthropicProvider(
  model: string,
  systemInstruction: string,
  userPrompt: string,
  emitModelOutput: EmitModelOutputFn,
  signal?: AbortSignal,
  options?: Pick<StreamProviderExecutionOptions, "thinkingMode" | "maxOutputTokens" | "messages">
): Promise<NovelcrafterStreamFinishReason> {
  const client = getClaudeClient();
  const anthropicMap = CLAUDE_API_MODELS.ANTHROPIC as Record<string, string>;
  const apiModel = anthropicMap[model] || model;
  const maxTokens =
    options?.maxOutputTokens !== undefined
      ? Math.max(options.maxOutputTokens, MIN_REASONING_OUTPUT_TOKENS)
      : 8192;

  const messages =
    options?.messages && options.messages.length > 0
      ? options.messages.map((msg) => ({ role: msg.role, content: msg.content }))
      : [{ role: "user" as const, content: userPrompt }];

  // Anthropic API (2026-10-21): NEVER send custom temperature on Claude 5.5 models.
  const stream = await withPreTokenStreamRetry(
    () =>
      client.messages.create(
        {
          model: apiModel,
          max_tokens: maxTokens,
          system: systemInstruction,
          messages,
          stream: true,
        },
        { signal, maxRetries: 0 }
      ),
    { signal }
  );

  let emittedTokenChunks = 0;
  let lastStopReason: string | undefined;

  for await (const event of stream) {
    if (signal?.aborted) break;
    const ev = event as {
      type?: string;
      delta?: { type?: string; text?: string; thinking?: string; stop_reason?: string };
    };
    if (ev.delta?.stop_reason) {
      lastStopReason = String(ev.delta.stop_reason);
    }
    if (ev.type === "content_block_delta" && ev.delta) {
      if (ev.delta.type === "thinking_delta" && typeof ev.delta.thinking === "string") {
        emitModelOutput("thinking", ev.delta.thinking);
      } else if (ev.delta.type === "text_delta" && typeof ev.delta.text === "string") {
        if (ev.delta.text.length > 0) {
          emittedTokenChunks += 1;
          emitModelOutput("token", ev.delta.text);
        }
      }
    }
  }

  if (!signal?.aborted && emittedTokenChunks === 0) {
    throw new Error(
      `Model ${model} returned an empty response (reason: ${lastStopReason || "EMPTY_RESPONSE"}). Please adjust the scene or switch models.`
    );
  }

  return normalizeFinishReason(lastStopReason);
}

export async function consumeOpenAICompatibleChunks(
  stream: AsyncIterable<unknown>,
  emitModelOutput: EmitModelOutputFn,
  modelLabel: string,
  signal?: AbortSignal
): Promise<NovelcrafterStreamFinishReason> {
  let emittedTokenChunks = 0;
  let lastFinishReason: string | undefined;
  const thinkSplitter = createThinkTagStreamSplitter();

  for await (const chunk of stream) {
    if (signal?.aborted) break;
    const choice = (
      chunk as {
        choices?: Array<{
          finish_reason?: string | null;
          delta?: Record<string, unknown>;
        }>;
      }
    ).choices?.[0];
    if (choice?.finish_reason) {
      lastFinishReason = String(choice.finish_reason);
    }
    const delta = choice?.delta;
    if (!delta) continue;

    const reasoningText = extractOpenUncensoredReasoning(delta);
    if (reasoningText.length > 0) {
      emitModelOutput("thinking", reasoningText);
    }
    if (typeof delta.content === "string" && delta.content.length > 0) {
      const split = thinkSplitter.push(delta.content);
      if (split.thinking.length > 0) {
        emitModelOutput("thinking", split.thinking);
      }
      if (split.content.length > 0) {
        emittedTokenChunks += 1;
        emitModelOutput("token", split.content);
      }
    }
  }

  const flushed = thinkSplitter.flush();
  if (!signal?.aborted) {
    if (flushed.thinking.length > 0) {
      emitModelOutput("thinking", flushed.thinking);
    }
    if (flushed.content.length > 0) {
      emittedTokenChunks += 1;
      emitModelOutput("token", flushed.content);
    }
  }

  if (!signal?.aborted && emittedTokenChunks === 0) {
    throw new Error(
      `Model ${modelLabel} returned an empty response (reason: ${lastFinishReason || "EMPTY_RESPONSE"}). Please adjust the scene or switch models.`
    );
  }

  return normalizeFinishReason(lastFinishReason);
}

export async function streamOpenAICompatibleProvider(
  providerId: string,
  model: string,
  systemInstruction: string,
  userPrompt: string,
  emitModelOutput: EmitModelOutputFn,
  signal?: AbortSignal,
  options?: Pick<
    StreamProviderExecutionOptions,
    | "thinkingMode"
    | "maxOutputTokens"
    | "temperature"
    | "alwaysOnReasoningMinTemperature"
    | "messages"
  >
): Promise<NovelcrafterStreamFinishReason> {
  const conversationMessages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] =
    options?.messages && options.messages.length > 0
      ? options.messages.map((msg) => ({ role: msg.role, content: msg.content }))
      : [{ role: "user", content: userPrompt }];
  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "system", content: systemInstruction },
    ...conversationMessages,
  ];

  if (providerId === "openuncensored") {
    const client = getOpenUncensoredClient();
    const isConfigurableThinking = modelSupportsOpenUncensoredReasoningEffort(model);
    const thinkingLevel =
      options?.thinkingMode === "minimal"
        ? ("off" as const)
        : options?.thinkingMode === "light"
          ? ("low" as const)
          : undefined;
    const effectiveTemp =
      options?.temperature !== undefined
        ? isConfigurableThinking
          ? options.temperature
          : Math.max(options.temperature, options.alwaysOnReasoningMinTemperature ?? 0.45)
        : undefined;

    const requestBody = buildOpenUncensoredRequestParams({
      model,
      messages,
      ...(thinkingLevel ? { thinkingLevel } : {}),
      ...(effectiveTemp !== undefined ? { temperature: effectiveTemp } : {}),
      maxTokens:
        options?.maxOutputTokens !== undefined
          ? Math.max(options.maxOutputTokens, MIN_REASONING_OUTPUT_TOKENS)
          : OPENUNCENSORED_DEFAULT_MAX_TOKENS,
      includeUsage: false,
    });
    const stream = await withPreTokenStreamRetry(
      () =>
        client.chat.completions.create(
          requestBody as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming,
          { signal, maxRetries: 0 }
        ),
      { signal }
    );
    return consumeOpenAICompatibleChunks(stream, emitModelOutput, model, signal);
  }

  if (providerId === "venice") {
    const client = getVeniceClient();
    const requestBody = buildVeniceRequestParams({
      model,
      messages,
      ...(options?.temperature !== undefined ? { temperature: options.temperature } : {}),
      ...(options?.maxOutputTokens !== undefined ? { maxTokens: options.maxOutputTokens } : {}),
      includeUsage: false,
      enableWebSearch: false,
    });
    const stream = await withPreTokenStreamRetry(
      () =>
        client.chat.completions.create(
          requestBody as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming,
          { signal, maxRetries: 0 }
        ),
      { signal }
    );
    return consumeOpenAICompatibleChunks(stream, emitModelOutput, model, signal);
  }

  const client = providerId === "groq" ? getGroqClient() : getOpenRouterClient();
  const isClaudeFallback = model.toLowerCase().startsWith("anthropic/claude");
  const shouldDisableOpenRouterReasoning =
    options?.thinkingMode === "minimal" &&
    providerId !== "groq" &&
    isOpenRouterReasoningModel(model);

  const requestPayload: Record<string, unknown> = {
    model,
    messages,
    stream: true,
    ...(options?.maxOutputTokens !== undefined
      ? { max_tokens: Math.max(options.maxOutputTokens, MIN_REASONING_OUTPUT_TOKENS) }
      : {}),
    ...(options?.temperature !== undefined && !isClaudeFallback
      ? { temperature: options.temperature }
      : {}),
    ...(shouldDisableOpenRouterReasoning ? { reasoning: { enabled: false } } : {}),
  };

  const stream = await withPreTokenStreamRetry(
    () =>
      client.chat.completions.create(
        requestPayload as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming,
        { signal, maxRetries: 0 }
      ),
    { signal }
  );

  return consumeOpenAICompatibleChunks(stream, emitModelOutput, model, signal);
}
