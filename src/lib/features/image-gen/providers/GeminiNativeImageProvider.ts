import { ImageGenProvider, ImageGenOptions, ImageGenResult } from "../core/types";
import { DEFAULT_NB2_BACKUP_MODEL, isActiveImageModelId } from "../modelCapabilities";
import { runNb3ImageInteraction } from "../nb3InteractionsService.server";
import { getStyleInstruction } from "../stylePrompts";

/**
 * Gemini Native Image Provider — powered exclusively by the Interactions API (v1beta).
 * Supports Nano Banana 3 (gemini-nano-banana-3), Nano Banana 2.1, and Nano Banana 2.
 */
export class GeminiNativeImageProvider implements ImageGenProvider {
  id = "gemini-native";

  async generate(
    prompt: string,
    options?: ImageGenOptions,
    apiKey?: string
  ): Promise<ImageGenResult[]> {
    const requestedModel = options?.model;
    const modelId = isActiveImageModelId(requestedModel)
      ? requestedModel
      : DEFAULT_NB2_BACKUP_MODEL;

    let finalPrompt = prompt;
    let styleSystemInstruction: string | undefined;
    if (options?.style && options.style !== "none") {
      const styleConfig = getStyleInstruction(options.style);
      if (styleConfig) {
        styleSystemInstruction = styleConfig.instruction;
      } else {
        finalPrompt = `${prompt}. Style: ${options.style}`;
      }
    }

    const { parsed } = await runNb3ImageInteraction({
      byokKey: apiKey,
      model: modelId,
      mode: "create",
      prompt: finalPrompt,
      systemInstruction: styleSystemInstruction,
      aspectRatio: options?.aspectRatio,
      resolution: options?.resolution,
      mimeType: options?.mimeType,
      background: options?.background,
      thinkingLevel: options?.thinkingLevel,
      searchTypes: options?.searchTypes,
      resolvedImages: options?.resolvedReferenceImages,
    });

    return parsed.images.map((img) => ({
      url: `data:${img.mimeType};base64,${img.dataBase64}`,
      provider: this.id,
      aiComment: parsed.aiComment,
      thoughtSummary: parsed.thoughtSummary,
      interactionId: parsed.interactionId,
      mimeType: img.mimeType,
      dataBase64: img.dataBase64,
      grounding: parsed.grounding,
      metadata: {
        mimeType: img.mimeType,
        ...(parsed.usage ? { usage: parsed.usage } : {}),
      },
    }));
  }
}
