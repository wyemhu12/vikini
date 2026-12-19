import type { GoogleGenAI } from "@google/genai";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_INTERACTIONS_TIMEOUT_MS,
  getGenAIInteractionsClient,
} from "@/lib/core/genaiClient";
import { AppError, ValidationError } from "@/lib/utils/errors";
import { formatRedactedError } from "@/lib/features/byok/byokHelpers";
import { logger } from "@/lib/utils/logger";
import type { ResolvedReferenceMedia } from "./core/types";
import { probeImageDimensions } from "./imageDimensionProbe";
import { buildInteractionRequest } from "./interactionsPayloadBuilder";
import {
  parseInteractionResult,
  type InteractionLikeResponse,
  type ParsedInteractionResult,
} from "./interactionsResponseParser";
import type {
  ActiveImageModelId,
  CustomDimensions,
  ImageBackgroundMode,
  ImageOutputMime,
  ImageResolution,
  ImageThinkingLevel,
  LayersPreset,
  PerceptionType,
  SearchGroundingType,
  StudioAspectRatio,
  StudioMode,
} from "./modelCapabilities";
import {
  INLINE_REF_MEDIA_THRESHOLD_BYTES,
  prepareFromResolvedBuffers,
  prepareInteractionMediaInputs,
  uploadBufferToGeminiFiles,
  type PreparedInputImageBlock,
  type PreparedInputMediaBlock,
} from "./nb3MediaPreparation.server";
import { downloadSingleValidatedMedia, MAX_STUDIO_REF_TOTAL_BYTES } from "./referenceImageStorage";

const serviceLogger = logger.withContext("nb3InteractionsService");

export const INLINE_REF_IMAGE_THRESHOLD_BYTES = INLINE_REF_MEDIA_THRESHOLD_BYTES;
export const MAX_STUDIO_EXECUTION_BUDGET_MS = 285_000;
export const MIN_INTERACTION_HEADROOM_MS = 30_000;

export { prepareInteractionMediaInputs as prepareInteractionImageInputs };

export interface RunNb3InteractionInput {
  supabase?: SupabaseClient;
  byokKey?: string;
  model: ActiveImageModelId;
  mode: StudioMode;
  prompt?: string;
  systemInstruction?: string;
  aspectRatio?: StudioAspectRatio;
  customDimensions?: CustomDimensions;
  resolution?: ImageResolution;
  mimeType?: ImageOutputMime;
  background?: ImageBackgroundMode;
  thinkingLevel?: ImageThinkingLevel;
  searchTypes?: ReadonlyArray<SearchGroundingType>;
  layersPreset?: LayersPreset;
  targetLayerCount?: number;
  perceptionType?: PerceptionType;
  previousInteractionId?: string;
  fallbackSourceStoragePath?: string;
  inputImagePaths?: readonly string[];
  resolvedImages?: readonly ResolvedReferenceMedia[];
  baseImageStoragePath?: string;
  maskImageStoragePath?: string;
  markupImageStoragePath?: string;
  captureSourceAsset?: boolean;
  signal?: AbortSignal;
}

export interface RunNb3InteractionOutput {
  parsed: ParsedInteractionResult;
  sourceAssetInput?: { buffer: Buffer; mimeType: string };
}

function createAbortError(): Error {
  const err = new Error("Request aborted");
  err.name = "AbortError";
  return err;
}

function isInteractionExpiredError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes("previous_interaction_id") ||
    msg.includes("interaction not found") ||
    msg.includes("expired") ||
    msg.includes("not_found") ||
    msg.includes("404")
  );
}

function computeRemainingTimeoutMs(startedAt: number): number {
  const remaining = MAX_STUDIO_EXECUTION_BUDGET_MS - (Date.now() - startedAt);
  if (remaining < MIN_INTERACTION_HEADROOM_MS) {
    throw new AppError(
      "Media preparation exceeded safe execution time budget before Gemini call",
      504,
      "MEDIA_PROCESSING_TIMEOUT"
    );
  }
  return remaining;
}

async function invokeCreateInteraction(
  ai: GoogleGenAI,
  payload: ReturnType<typeof buildInteractionRequest>,
  startedAt: number,
  signal?: AbortSignal
): Promise<InteractionLikeResponse> {
  if (signal?.aborted) {
    throw createAbortError();
  }
  const remainingTimeoutMs = computeRemainingTimeoutMs(startedAt);
  const interactionsApi = ai.interactions as unknown as {
    create: (
      params: ReturnType<typeof buildInteractionRequest>,
      options?: { timeout_ms?: number; signal?: AbortSignal }
    ) => Promise<InteractionLikeResponse>;
  };

  const requestSignal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(remainingTimeoutMs)])
    : undefined;

  return interactionsApi.create(payload, {
    timeout_ms: remainingTimeoutMs,
    ...(requestSignal ? { signal: requestSignal } : {}),
  });
}

async function toImageBlock(
  ai: GoogleGenAI,
  media: { buffer: Buffer; mimeType: string; filename?: string },
  useFiles: boolean,
  uploadedGeminiFileNames: string[],
  signal?: AbortSignal
): Promise<PreparedInputImageBlock> {
  if (useFiles) {
    return (await uploadBufferToGeminiFiles(
      ai,
      media,
      uploadedGeminiFileNames,
      signal
    )) as PreparedInputImageBlock;
  }
  return {
    type: "image",
    mime_type: media.mimeType,
    data: media.buffer.toString("base64"),
  };
}

export async function runNb3ImageInteraction(
  input: RunNb3InteractionInput
): Promise<RunNb3InteractionOutput> {
  const startedAt = Date.now();
  if (input.signal?.aborted) {
    throw createAbortError();
  }

  const ai = getGenAIInteractionsClient(input.byokKey, DEFAULT_INTERACTIONS_TIMEOUT_MS);
  const uploadedGeminiFileNames: string[] = [];

  try {
    let inputBlocks: PreparedInputMediaBlock[] = [];
    let baseBlock: PreparedInputImageBlock | undefined;
    let maskBlock: PreparedInputImageBlock | undefined;
    let sourceAssetInput: { buffer: Buffer; mimeType: string } | undefined;

    const canUsePreviousId =
      Boolean(input.previousInteractionId) &&
      input.mode !== "svg_layering" &&
      !(input.baseImageStoragePath && input.maskImageStoragePath);

    if (input.baseImageStoragePath && input.maskImageStoragePath && input.supabase) {
      const baseImg = await downloadSingleValidatedMedia(
        input.supabase,
        input.baseImageStoragePath,
        MAX_STUDIO_REF_TOTAL_BYTES
      );
      if (!baseImg.mimeType.startsWith("image/")) {
        throw new ValidationError("Base image for Hard Mask must be an image file");
      }
      const maskImg = await downloadSingleValidatedMedia(
        input.supabase,
        input.maskImageStoragePath,
        MAX_STUDIO_REF_TOTAL_BYTES - baseImg.sizeBytes
      );

      if (maskImg.mimeType !== "image/png") {
        throw new ValidationError("Hard mask must be a lossless PNG image");
      }
      const baseDims = probeImageDimensions(baseImg.buffer);
      const maskDims = probeImageDimensions(maskImg.buffer);
      if (
        !baseDims ||
        !maskDims ||
        baseDims.width !== maskDims.width ||
        baseDims.height !== maskDims.height
      ) {
        throw new ValidationError(
          "Hard mask dimensions must exactly match the base image dimensions"
        );
      }

      if (input.captureSourceAsset) {
        sourceAssetInput = { buffer: Buffer.from(baseImg.buffer), mimeType: baseImg.mimeType };
      }

      const useFiles = baseImg.sizeBytes + maskImg.sizeBytes > INLINE_REF_MEDIA_THRESHOLD_BYTES;
      baseBlock = await toImageBlock(ai, baseImg, useFiles, uploadedGeminiFileNames, input.signal);
      maskBlock = await toImageBlock(ai, maskImg, useFiles, uploadedGeminiFileNames, input.signal);

      if (input.inputImagePaths && input.inputImagePaths.length > 0) {
        if (input.inputImagePaths.length + 2 > 14) {
          throw new ValidationError("Total inputs with base image and mask cannot exceed 14");
        }
        const extraPrepared = await prepareInteractionMediaInputs({
          supabase: input.supabase,
          ai,
          paths: input.inputImagePaths,
          model: input.model,
          mode: input.mode,
          resolution: input.resolution,
          uploadedGeminiFileNames,
          captureFirstSourceAsset: false,
          signal: input.signal,
        });
        inputBlocks = extraPrepared.blocks;
      }
    } else if (
      input.mode === "layers" &&
      input.layersPreset === "visual_markup_cutout" &&
      input.markupImageStoragePath &&
      input.supabase
    ) {
      const extraCount = input.inputImagePaths?.length ?? 0;
      if (extraCount > 1) {
        throw new ValidationError(
          "visual_markup_cutout accepts only the clean source image and visual markup overlay"
        );
      }
      const cleanPath = input.inputImagePaths?.[0] || input.fallbackSourceStoragePath;
      if (!cleanPath) {
        throw new ValidationError("visual_markup_cutout requires a clean source image");
      }
      const cleanMedia = await downloadSingleValidatedMedia(
        input.supabase,
        cleanPath,
        MAX_STUDIO_REF_TOTAL_BYTES
      );
      if (!cleanMedia.mimeType.startsWith("image/")) {
        throw new ValidationError("visual_markup_cutout source must be an image file");
      }
      const markupMedia = await downloadSingleValidatedMedia(
        input.supabase,
        input.markupImageStoragePath,
        MAX_STUDIO_REF_TOTAL_BYTES - cleanMedia.sizeBytes
      );
      if (markupMedia.mimeType !== "image/png") {
        throw new ValidationError("Visual markup overlay must be a lossless PNG image");
      }
      if (input.captureSourceAsset) {
        sourceAssetInput = {
          buffer: Buffer.from(cleanMedia.buffer),
          mimeType: cleanMedia.mimeType,
        };
      }
      const useFiles =
        cleanMedia.sizeBytes + markupMedia.sizeBytes > INLINE_REF_MEDIA_THRESHOLD_BYTES;
      inputBlocks = [
        await toImageBlock(ai, cleanMedia, useFiles, uploadedGeminiFileNames, input.signal),
        await toImageBlock(ai, markupMedia, useFiles, uploadedGeminiFileNames, input.signal),
      ];
    } else if (input.inputImagePaths && input.inputImagePaths.length > 0 && input.supabase) {
      const prepared = await prepareInteractionMediaInputs({
        supabase: input.supabase,
        ai,
        paths: input.inputImagePaths,
        model: input.model,
        mode: input.mode,
        resolution: input.resolution,
        uploadedGeminiFileNames,
        captureFirstSourceAsset: Boolean(input.captureSourceAsset) && !canUsePreviousId,
        signal: input.signal,
      });
      inputBlocks = prepared.blocks;
      sourceAssetInput = prepared.firstSourceAsset;
    } else if (input.resolvedImages && input.resolvedImages.length > 0) {
      inputBlocks = await prepareFromResolvedBuffers({
        ai,
        images: input.resolvedImages,
        uploadedGeminiFileNames,
        signal: input.signal,
      });
    }

    const baseRequestParams = {
      model: input.model,
      mode: input.mode,
      prompt: input.prompt,
      systemInstruction: input.systemInstruction,
      aspectRatio: input.aspectRatio,
      customDimensions: input.customDimensions,
      resolution: input.resolution,
      mimeType: input.mimeType,
      background: input.background,
      thinkingLevel: input.thinkingLevel,
      searchTypes: input.searchTypes,
      layersPreset: input.layersPreset,
      targetLayerCount: input.targetLayerCount,
      perceptionType: input.perceptionType,
    };

    const payload = buildInteractionRequest({
      ...baseRequestParams,
      previousInteractionId: canUsePreviousId ? input.previousInteractionId : undefined,
      inputImages: inputBlocks.length > 0 ? inputBlocks : undefined,
      baseImage: baseBlock,
      maskImage: maskBlock,
    });

    let interaction: InteractionLikeResponse;
    try {
      interaction = await invokeCreateInteraction(ai, payload, startedAt, input.signal);
    } catch (err: unknown) {
      if (
        canUsePreviousId &&
        input.fallbackSourceStoragePath &&
        input.supabase &&
        isInteractionExpiredError(err)
      ) {
        if (input.signal?.aborted) {
          throw createAbortError();
        }
        serviceLogger.warn(
          "previous_interaction_id expired or unavailable; falling back to storagePath source"
        );
        const fallback = await prepareInteractionMediaInputs({
          supabase: input.supabase,
          ai,
          paths: [input.fallbackSourceStoragePath],
          model: input.model,
          mode: input.mode,
          resolution: input.resolution,
          uploadedGeminiFileNames,
          captureFirstSourceAsset: Boolean(input.captureSourceAsset) && !sourceAssetInput,
          signal: input.signal,
        });
        if (!sourceAssetInput && fallback.firstSourceAsset) {
          sourceAssetInput = fallback.firstSourceAsset;
        }
        const hasFallbackAlready = Boolean(
          input.inputImagePaths?.includes(input.fallbackSourceStoragePath)
        );
        const retryInputBlocks = hasFallbackAlready
          ? inputBlocks
          : [...fallback.blocks, ...inputBlocks];
        if (retryInputBlocks.length > 14) {
          throw new ValidationError("Total retry inputs cannot exceed 14");
        }
        const retryPayload = buildInteractionRequest({
          ...baseRequestParams,
          inputImages: retryInputBlocks,
        });
        interaction = await invokeCreateInteraction(ai, retryPayload, startedAt, input.signal);
      } else {
        throw err;
      }
    }

    const parsed = parseInteractionResult(
      interaction,
      input.mode,
      input.searchTypes,
      input.layersPreset
    );
    return { parsed, sourceAssetInput };
  } finally {
    if (uploadedGeminiFileNames.length > 0) {
      await Promise.allSettled(
        uploadedGeminiFileNames.map((name) =>
          ai.files
            .delete({ name })
            .catch((delErr: unknown) =>
              serviceLogger.warn(
                `Failed to delete temp Gemini file ${name}: ${formatRedactedError(delErr)}`
              )
            )
        )
      );
    }
  }
}
