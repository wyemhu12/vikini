import type { GoogleGenAI } from "@google/genai";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_INTERACTIONS_TIMEOUT_MS,
  getGenAIInteractionsClient,
} from "@/lib/core/genaiClient";
import { AppError, ValidationError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import type { ResolvedReferenceImage } from "./core/types";
import { meetsMin2KFor8KUpscale, probeImageDimensions } from "./imageDimensionProbe";
import {
  buildInteractionRequest,
  type PreparedInputImageBlock,
} from "./interactionsPayloadBuilder";
import {
  parseInteractionResult,
  type InteractionLikeResponse,
  type ParsedInteractionResult,
} from "./interactionsResponseParser";
import type {
  ActiveImageModelId,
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
import { downloadSingleValidatedImage, MAX_STUDIO_REF_TOTAL_BYTES } from "./referenceImageStorage";

const serviceLogger = logger.withContext("nb3InteractionsService");

export const INLINE_REF_IMAGE_THRESHOLD_BYTES = 15 * 1024 * 1024;

export interface RunNb3InteractionInput {
  supabase?: SupabaseClient;
  byokKey?: string;
  model: ActiveImageModelId;
  mode: StudioMode;
  prompt?: string;
  systemInstruction?: string;
  aspectRatio?: StudioAspectRatio;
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
  resolvedImages?: readonly ResolvedReferenceImage[];
  baseImageStoragePath?: string;
  maskImageStoragePath?: string;
  captureSourceAsset?: boolean;
}

export interface RunNb3InteractionOutput {
  parsed: ParsedInteractionResult;
  sourceAssetInput?: { buffer: Buffer; mimeType: string };
}

interface InlinePoolItem {
  index: number;
  buffer: Buffer;
  mimeType: string;
  sizeBytes: number;
  filename?: string;
}

async function uploadBufferToGeminiFiles(
  ai: GoogleGenAI,
  item: { buffer: Buffer; mimeType: string; filename?: string },
  uploadedGeminiFileNames: string[]
): Promise<PreparedInputImageBlock> {
  const blob = new Blob([new Uint8Array(item.buffer)], { type: item.mimeType });
  const uploaded = await ai.files.upload({
    file: blob,
    config: {
      mimeType: item.mimeType,
      displayName: item.filename || "studio-ref",
    },
  });
  if (!uploaded?.uri || !uploaded?.name) {
    throw new AppError(
      "Failed to upload reference image to Gemini Files API",
      502,
      "FILES_UPLOAD_FAILED"
    );
  }
  uploadedGeminiFileNames.push(uploaded.name);
  return {
    type: "image",
    mime_type: uploaded.mimeType || item.mimeType,
    uri: uploaded.uri,
  };
}

/**
 * Sequentially downloads validated images from Storage and spills to Gemini Files API
 * as soon as cumulative bytes exceed 15 MB, releasing each Buffer at the end of its loop step
 * so Node.js serverless heap stays bounded well below 150 MB.
 */
export async function prepareInteractionImageInputs(params: {
  supabase: SupabaseClient;
  ai: GoogleGenAI;
  paths: readonly string[];
  mode: StudioMode;
  resolution?: ImageResolution;
  uploadedGeminiFileNames: string[];
  captureFirstSourceAsset?: boolean;
}): Promise<{
  blocks: PreparedInputImageBlock[];
  firstSourceAsset?: { buffer: Buffer; mimeType: string };
}> {
  const {
    supabase,
    ai,
    paths,
    mode,
    resolution,
    uploadedGeminiFileNames,
    captureFirstSourceAsset,
  } = params;

  const blocks: PreparedInputImageBlock[] = new Array<PreparedInputImageBlock>(paths.length);
  const inlinePool: InlinePoolItem[] = [];
  let inlineBytes = 0;
  let remainingBudget = MAX_STUDIO_REF_TOTAL_BYTES;
  let spilledToFilesApi = false;
  let firstSourceAsset: { buffer: Buffer; mimeType: string } | undefined;

  for (let i = 0; i < paths.length; i++) {
    const img = await downloadSingleValidatedImage(supabase, paths[i], remainingBudget);
    remainingBudget -= img.sizeBytes;

    const dims = probeImageDimensions(img.buffer);
    if (mode === "upscale" && resolution === "8K") {
      if (!dims || !meetsMin2KFor8KUpscale(dims)) {
        throw new AppError(
          "8K upscale requires input image >= 2048px on its longest side",
          400,
          "UPSCALE_8K_SOURCE_TOO_SMALL"
        );
      }
    }

    if (captureFirstSourceAsset && i === 0) {
      firstSourceAsset = { buffer: Buffer.from(img.buffer), mimeType: img.mimeType };
    }

    if (!spilledToFilesApi && inlineBytes + img.sizeBytes <= INLINE_REF_IMAGE_THRESHOLD_BYTES) {
      inlineBytes += img.sizeBytes;
      inlinePool.push({
        index: i,
        buffer: img.buffer,
        mimeType: img.mimeType,
        sizeBytes: img.sizeBytes,
        filename: img.filename,
      });
      continue;
    }

    if (!spilledToFilesApi) {
      spilledToFilesApi = true;
      for (const pooled of inlinePool) {
        blocks[pooled.index] = await uploadBufferToGeminiFiles(ai, pooled, uploadedGeminiFileNames);
      }
      inlinePool.length = 0;
    }

    blocks[i] = await uploadBufferToGeminiFiles(ai, img, uploadedGeminiFileNames);
  }

  for (const pooled of inlinePool) {
    blocks[pooled.index] = {
      type: "image",
      mime_type: pooled.mimeType,
      data: pooled.buffer.toString("base64"),
    };
  }
  inlinePool.length = 0;

  return { blocks, firstSourceAsset };
}

async function prepareFromResolvedBuffers(params: {
  ai: GoogleGenAI;
  images: readonly ResolvedReferenceImage[];
  uploadedGeminiFileNames: string[];
}): Promise<PreparedInputImageBlock[]> {
  const { ai, images, uploadedGeminiFileNames } = params;
  const totalBytes = images.reduce((sum, img) => sum + img.sizeBytes, 0);
  if (totalBytes <= INLINE_REF_IMAGE_THRESHOLD_BYTES) {
    return images.map((img) => ({
      type: "image",
      mime_type: img.mimeType,
      data: img.buffer.toString("base64"),
    }));
  }

  const blocks: PreparedInputImageBlock[] = [];
  for (const img of images) {
    blocks.push(await uploadBufferToGeminiFiles(ai, img, uploadedGeminiFileNames));
  }
  return blocks;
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

async function invokeCreateInteraction(
  ai: GoogleGenAI,
  payload: ReturnType<typeof buildInteractionRequest>
): Promise<InteractionLikeResponse> {
  // Cast through unknown to match SDK union overload cleanly without using `any`
  const interactionsApi = ai.interactions as unknown as {
    create: (
      params: ReturnType<typeof buildInteractionRequest>,
      options?: { timeout_ms?: number }
    ) => Promise<InteractionLikeResponse>;
  };
  return interactionsApi.create(payload, { timeout_ms: DEFAULT_INTERACTIONS_TIMEOUT_MS });
}

export async function runNb3ImageInteraction(
  input: RunNb3InteractionInput
): Promise<RunNb3InteractionOutput> {
  const ai = getGenAIInteractionsClient(input.byokKey, DEFAULT_INTERACTIONS_TIMEOUT_MS);
  const uploadedGeminiFileNames: string[] = [];

  try {
    let inputBlocks: PreparedInputImageBlock[] = [];
    let baseBlock: PreparedInputImageBlock | undefined;
    let maskBlock: PreparedInputImageBlock | undefined;
    let sourceAssetInput: { buffer: Buffer; mimeType: string } | undefined;

    if (input.baseImageStoragePath && input.maskImageStoragePath && input.supabase) {
      const baseImg = await downloadSingleValidatedImage(
        input.supabase,
        input.baseImageStoragePath,
        MAX_STUDIO_REF_TOTAL_BYTES
      );
      const maskImg = await downloadSingleValidatedImage(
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

      const useFiles = baseImg.sizeBytes + maskImg.sizeBytes > INLINE_REF_IMAGE_THRESHOLD_BYTES;
      baseBlock = useFiles
        ? await uploadBufferToGeminiFiles(ai, baseImg, uploadedGeminiFileNames)
        : {
            type: "image",
            mime_type: baseImg.mimeType,
            data: baseImg.buffer.toString("base64"),
          };
      maskBlock = useFiles
        ? await uploadBufferToGeminiFiles(ai, maskImg, uploadedGeminiFileNames)
        : {
            type: "image",
            mime_type: maskImg.mimeType,
            data: maskImg.buffer.toString("base64"),
          };
    } else if (input.inputImagePaths && input.inputImagePaths.length > 0 && input.supabase) {
      const prepared = await prepareInteractionImageInputs({
        supabase: input.supabase,
        ai,
        paths: input.inputImagePaths,
        mode: input.mode,
        resolution: input.resolution,
        uploadedGeminiFileNames,
        captureFirstSourceAsset: input.captureSourceAsset,
      });
      inputBlocks = prepared.blocks;
      sourceAssetInput = prepared.firstSourceAsset;
    } else if (input.resolvedImages && input.resolvedImages.length > 0) {
      inputBlocks = await prepareFromResolvedBuffers({
        ai,
        images: input.resolvedImages,
        uploadedGeminiFileNames,
      });
    }

    const canUsePreviousId =
      Boolean(input.previousInteractionId) &&
      input.mode !== "svg_layering" &&
      !(baseBlock && maskBlock);

    const payload = buildInteractionRequest({
      model: input.model,
      mode: input.mode,
      prompt: input.prompt,
      systemInstruction: input.systemInstruction,
      aspectRatio: input.aspectRatio,
      resolution: input.resolution,
      mimeType: input.mimeType,
      background: input.background,
      thinkingLevel: input.thinkingLevel,
      previousInteractionId: canUsePreviousId ? input.previousInteractionId : undefined,
      inputImages: inputBlocks.length > 0 ? inputBlocks : undefined,
      baseImage: baseBlock,
      maskImage: maskBlock,
      searchTypes: input.searchTypes,
      layersPreset: input.layersPreset,
      targetLayerCount: input.targetLayerCount,
      perceptionType: input.perceptionType,
    });

    let interaction: InteractionLikeResponse;
    try {
      interaction = await invokeCreateInteraction(ai, payload);
    } catch (err: unknown) {
      if (
        canUsePreviousId &&
        input.fallbackSourceStoragePath &&
        input.supabase &&
        isInteractionExpiredError(err)
      ) {
        serviceLogger.warn(
          "previous_interaction_id expired or unavailable; falling back to storagePath source"
        );
        const fallback = await prepareInteractionImageInputs({
          supabase: input.supabase,
          ai,
          paths: [input.fallbackSourceStoragePath],
          mode: input.mode,
          resolution: input.resolution,
          uploadedGeminiFileNames,
          captureFirstSourceAsset: input.captureSourceAsset && !sourceAssetInput,
        });
        if (!sourceAssetInput && fallback.firstSourceAsset) {
          sourceAssetInput = fallback.firstSourceAsset;
        }
        const retryPayload = buildInteractionRequest({
          model: input.model,
          mode: input.mode,
          prompt: input.prompt,
          systemInstruction: input.systemInstruction,
          aspectRatio: input.aspectRatio,
          resolution: input.resolution,
          mimeType: input.mimeType,
          background: input.background,
          thinkingLevel: input.thinkingLevel,
          inputImages: fallback.blocks,
          searchTypes: input.searchTypes,
          layersPreset: input.layersPreset,
          targetLayerCount: input.targetLayerCount,
          perceptionType: input.perceptionType,
        });
        interaction = await invokeCreateInteraction(ai, retryPayload);
      } else {
        throw err;
      }
    }

    const parsed = parseInteractionResult(interaction, input.mode, input.searchTypes);
    return { parsed, sourceAssetInput };
  } finally {
    if (uploadedGeminiFileNames.length > 0) {
      await Promise.allSettled(
        uploadedGeminiFileNames.map((name) =>
          ai.files.delete({ name }).catch((delErr: unknown) => {
            serviceLogger.warn("Failed to delete temporary Gemini file:", {
              name,
              error: delErr,
            });
          })
        )
      );
    }
  }
}
