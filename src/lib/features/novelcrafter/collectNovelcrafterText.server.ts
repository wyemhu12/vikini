// /lib/features/novelcrafter/collectNovelcrafterText.server.ts
// Multi-provider non-streaming text collector reusing Novelcrafter provider adapters (Phase 4).

import { normalizeModelForApi, SELECTABLE_MODELS } from "@/lib/core/modelRegistry";
import { CLAUDE_API_MODELS, MODEL_IDS } from "@/lib/utils/constants";
import { logger } from "@/lib/utils/logger";
import { streamStrataProvider } from "./novelcrafterStrataProvider.server";
import {
  streamAnthropicProvider,
  streamGeminiProvider,
  streamOpenAICompatibleProvider,
  type StreamProviderExecutionOptions,
} from "./streamProviders.server";
import type { EmitModelOutputFn, NovelcrafterStreamFinishReason } from "./streamRouting.server";

const collectorLogger = logger.withContext("collectNovelcrafterText");

export interface CollectNovelcrafterTextInput {
  model: string;
  systemInstruction: string;
  userPrompt: string;
  signal?: AbortSignal;
  maxCollectedChars?: number;
  thinkingMode?: StreamProviderExecutionOptions["thinkingMode"];
  /** Applied strictly inside Gemini SDK calls only. */
  responseMimeType?: StreamProviderExecutionOptions["responseMimeType"];
  maxOutputTokens?: StreamProviderExecutionOptions["maxOutputTokens"];
  /** Optional user-supplied Gemini BYOK API key (forwarded to Gemini provider only). */
  geminiApiKey?: string;
}

export interface CollectNovelcrafterTextResult {
  text: string;
  model: string;
  routedModel: string;
  finishReason: NovelcrafterStreamFinishReason;
}

export async function collectNovelcrafterText({
  model,
  systemInstruction,
  userPrompt,
  signal,
  maxCollectedChars = 120_000,
  thinkingMode,
  responseMimeType,
  maxOutputTokens,
  geminiApiKey,
}: CollectNovelcrafterTextInput): Promise<CollectNovelcrafterTextResult> {
  const normalizedModel = normalizeModelForApi(model);
  const modelMeta = SELECTABLE_MODELS.find((m) => m.id === normalizedModel);
  const providerId = modelMeta?.providerId ?? "gemini";

  const openRouterMap = CLAUDE_API_MODELS.OPENROUTER as Record<string, string>;
  const routedModel =
    providerId === "anthropic" && !process.env.ANTHROPIC_API_KEY
      ? openRouterMap[normalizedModel] ||
        openRouterMap[MODEL_IDS.CLAUDE_HAIKU_55] ||
        normalizedModel
      : normalizedModel;

  const chunks: string[] = [];
  let totalChars = 0;
  let hitCharCap = false;
  const capController = new AbortController();
  const effectiveSignal = signal
    ? AbortSignal.any([signal, capController.signal])
    : capController.signal;

  const emitModelOutput: EmitModelOutputFn = (type, content) => {
    if (type !== "token" || !content) return;
    if (totalChars >= maxCollectedChars) {
      if (!hitCharCap) {
        hitCharCap = true;
        capController.abort();
      }
      return;
    }
    const remaining = maxCollectedChars - totalChars;
    const slice = content.length > remaining ? content.slice(0, remaining) : content;
    chunks.push(slice);
    totalChars += slice.length;
    if (totalChars >= maxCollectedChars && !hitCharCap) {
      hitCharCap = true;
      capController.abort();
    }
  };

  const nonGeminiExecOptions: Pick<
    StreamProviderExecutionOptions,
    "thinkingMode" | "maxOutputTokens"
  > = {
    ...(thinkingMode !== undefined ? { thinkingMode } : {}),
    ...(maxOutputTokens !== undefined ? { maxOutputTokens } : {}),
  };
  const hasNonGeminiExecOptions = Object.keys(nonGeminiExecOptions).length > 0;

  const geminiExecOptions: StreamProviderExecutionOptions = {
    ...nonGeminiExecOptions,
    ...(responseMimeType !== undefined ? { responseMimeType } : {}),
    ...(geminiApiKey ? { geminiApiKey } : {}),
  };
  const hasGeminiExecOptions = Object.keys(geminiExecOptions).length > 0;

  let finishReason: NovelcrafterStreamFinishReason = "stop";
  try {
    if (providerId === "gemini") {
      finishReason = await streamGeminiProvider(
        normalizedModel,
        systemInstruction,
        userPrompt,
        emitModelOutput,
        effectiveSignal,
        hasGeminiExecOptions ? geminiExecOptions : undefined
      );
    } else if (providerId === "anthropic") {
      if (process.env.ANTHROPIC_API_KEY) {
        finishReason = await streamAnthropicProvider(
          normalizedModel,
          systemInstruction,
          userPrompt,
          emitModelOutput,
          effectiveSignal,
          hasNonGeminiExecOptions ? nonGeminiExecOptions : undefined
        );
      } else {
        collectorLogger.info(
          `ANTHROPIC_API_KEY not set. Collecting Claude "${normalizedModel}" via OpenRouter ("${routedModel}").`
        );
        finishReason = await streamOpenAICompatibleProvider(
          "openrouter-pay",
          routedModel,
          systemInstruction,
          userPrompt,
          emitModelOutput,
          effectiveSignal,
          hasNonGeminiExecOptions ? nonGeminiExecOptions : undefined
        );
      }
    } else if (providerId === "local") {
      finishReason = await streamStrataProvider({
        systemInstruction,
        userPrompt,
        emitModelOutput,
        signal: effectiveSignal,
        ...(thinkingMode === "minimal"
          ? { thinkingLevel: "off" as const, sampling: { mode: "default" as const } }
          : {}),
      });
    } else {
      finishReason = await streamOpenAICompatibleProvider(
        providerId,
        normalizedModel,
        systemInstruction,
        userPrompt,
        emitModelOutput,
        effectiveSignal,
        hasNonGeminiExecOptions ? nonGeminiExecOptions : undefined
      );
    }
  } catch (err: unknown) {
    if (hitCharCap && !signal?.aborted) {
      finishReason = "length";
    } else {
      throw err;
    }
  }

  if (hitCharCap && !signal?.aborted) {
    finishReason = "length";
  }

  return {
    text: chunks.join(""),
    model: normalizedModel,
    routedModel,
    finishReason,
  };
}
