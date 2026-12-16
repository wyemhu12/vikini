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
} from "./streamProviders.server";
import type { EmitModelOutputFn, NovelcrafterStreamFinishReason } from "./streamRouting.server";

const collectorLogger = logger.withContext("collectNovelcrafterText");

export interface CollectNovelcrafterTextInput {
  model: string;
  systemInstruction: string;
  userPrompt: string;
  signal?: AbortSignal;
  maxCollectedChars?: number;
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

  const emitModelOutput: EmitModelOutputFn = (type, content) => {
    if (type !== "token" || !content) return;
    if (totalChars >= maxCollectedChars) return;
    const remaining = maxCollectedChars - totalChars;
    const slice = content.length > remaining ? content.slice(0, remaining) : content;
    chunks.push(slice);
    totalChars += slice.length;
  };

  let finishReason: NovelcrafterStreamFinishReason = "stop";
  if (providerId === "gemini") {
    finishReason = await streamGeminiProvider(
      normalizedModel,
      systemInstruction,
      userPrompt,
      emitModelOutput,
      signal
    );
  } else if (providerId === "anthropic") {
    if (process.env.ANTHROPIC_API_KEY) {
      finishReason = await streamAnthropicProvider(
        normalizedModel,
        systemInstruction,
        userPrompt,
        emitModelOutput,
        signal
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
        signal
      );
    }
  } else if (providerId === "local") {
    finishReason = await streamStrataProvider({
      systemInstruction,
      userPrompt,
      emitModelOutput,
      signal,
    });
  } else {
    finishReason = await streamOpenAICompatibleProvider(
      providerId,
      normalizedModel,
      systemInstruction,
      userPrompt,
      emitModelOutput,
      signal
    );
  }

  return {
    text: chunks.join(""),
    model: normalizedModel,
    routedModel,
    finishReason,
  };
}
