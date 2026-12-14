import type { GoogleGenAI } from "@google/genai";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError, ValidationError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import type { ResolvedReferenceMedia } from "./core/types";
import { meetsMin2KFor8KUpscale, probeImageDimensions } from "./imageDimensionProbe";
import {
  IMAGE_MODEL_CAPABILITIES,
  type ActiveImageModelId,
  type ImageResolution,
  type StudioMode,
} from "./modelCapabilities";
import { downloadSingleValidatedMedia, MAX_STUDIO_REF_TOTAL_BYTES } from "./referenceImageStorage";
import {
  MAX_STUDIO_PDF_COUNT,
  MAX_STUDIO_VIDEO_COUNT,
  toGeminiInteractionMediaMime,
} from "./studioMediaValidation";

const prepLogger = logger.withContext("nb3MediaPreparation");

export const INLINE_REF_MEDIA_THRESHOLD_BYTES = 15 * 1024 * 1024;
export const MAX_VIDEO_POLL_MS = 60_000;
export const VIDEO_POLL_INTERVAL_MS = 2_000;

export interface PreparedInputImageBlock {
  type: "image";
  mime_type: string;
  data?: string;
  uri?: string;
  annotations?: Array<{
    type: "image_metadata";
    reference_type: "base_image" | "mask";
  }>;
}

export interface PreparedInputDocumentBlock {
  type: "document";
  mime_type: string;
  data?: string;
  uri?: string;
}

export interface PreparedInputVideoBlock {
  type: "video";
  mime_type: string;
  uri: string;
}

export type PreparedInputMediaBlock =
  | PreparedInputImageBlock
  | PreparedInputDocumentBlock
  | PreparedInputVideoBlock;

interface InlinePoolItem {
  index: number;
  buffer: Buffer;
  mimeType: string;
  sizeBytes: number;
  filename?: string;
}

function createAbortError(): Error {
  const err = new Error("Request aborted");
  err.name = "AbortError";
  return err;
}

async function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    throw createAbortError();
  }
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function waitForGeminiFileActive(params: {
  ai: GoogleGenAI;
  fileName: string;
  maxWaitMs?: number;
  pollIntervalMs?: number;
  signal?: AbortSignal;
}): Promise<void> {
  const maxWaitMs = params.maxWaitMs ?? MAX_VIDEO_POLL_MS;
  const pollIntervalMs = params.pollIntervalMs ?? VIDEO_POLL_INTERVAL_MS;
  const startedAt = Date.now();
  const filesApi = params.ai.files as unknown as {
    get: (args: { name: string; config?: { abortSignal?: AbortSignal } }) => Promise<{
      state?: string;
    }>;
  };

  while (Date.now() - startedAt < maxWaitMs) {
    if (params.signal?.aborted) {
      throw createAbortError();
    }
    const info = await filesApi.get({
      name: params.fileName,
      config: params.signal ? { abortSignal: params.signal } : undefined,
    });
    const state = String(info?.state || "ACTIVE").toUpperCase();
    if (state === "ACTIVE") {
      return;
    }
    if (state === "FAILED") {
      throw new AppError(
        "Uploaded media failed processing on Gemini",
        422,
        "MEDIA_PROCESSING_FAILED"
      );
    }
    await sleepWithAbort(pollIntervalMs, params.signal);
  }

  throw new AppError(
    "Timed out waiting for Gemini to process uploaded media",
    504,
    "MEDIA_PROCESSING_TIMEOUT"
  );
}

function buildPreparedBlockFromUri(mimeType: string, uri: string): PreparedInputMediaBlock {
  if (mimeType === "application/pdf") {
    return { type: "document", mime_type: mimeType, uri };
  }
  if (mimeType.startsWith("video/")) {
    return { type: "video", mime_type: toGeminiInteractionMediaMime(mimeType), uri };
  }
  return { type: "image", mime_type: mimeType, uri };
}

function buildInlineBlock(
  mimeType: string,
  buffer: Buffer
): PreparedInputImageBlock | PreparedInputDocumentBlock {
  if (mimeType === "application/pdf") {
    return { type: "document", mime_type: mimeType, data: buffer.toString("base64") };
  }
  return { type: "image", mime_type: mimeType, data: buffer.toString("base64") };
}

export async function uploadBufferToGeminiFiles(
  ai: GoogleGenAI,
  item: { buffer: Buffer; mimeType: string; filename?: string },
  uploadedGeminiFileNames: string[],
  signal?: AbortSignal
): Promise<PreparedInputMediaBlock> {
  const apiMime = toGeminiInteractionMediaMime(item.mimeType);
  const blob = new Blob([new Uint8Array(item.buffer)], { type: apiMime });
  const uploaded = (await ai.files.upload({
    file: blob,
    config: {
      mimeType: apiMime,
      displayName: item.filename || "studio-ref",
    },
  })) as { uri?: string; name?: string; mimeType?: string; state?: string };

  if (!uploaded?.uri || !uploaded?.name) {
    throw new AppError(
      "Failed to upload reference media to Gemini Files API",
      502,
      "FILES_UPLOAD_FAILED"
    );
  }

  uploadedGeminiFileNames.push(uploaded.name);

  const resolvedMime = uploaded.mimeType || apiMime;
  const isVideo = resolvedMime.startsWith("video/");
  const isProcessing = String(uploaded.state || "").toUpperCase() === "PROCESSING";
  if (isVideo || (resolvedMime === "application/pdf" && isProcessing)) {
    await waitForGeminiFileActive({
      ai,
      fileName: uploaded.name,
      signal,
    });
  }

  return buildPreparedBlockFromUri(resolvedMime, uploaded.uri);
}

function assertMediaAllowedForModelAndMode(params: {
  mimeType: string;
  model: ActiveImageModelId;
  mode: StudioMode;
  pdfCount: number;
  videoCount: number;
}): void {
  const cap = IMAGE_MODEL_CAPABILITIES[params.model];
  if (params.mimeType === "application/pdf") {
    if (!cap.supportsPdfReference) {
      throw new ValidationError("PDF references require Nano Banana 3");
    }
    if (params.mode !== "create" && params.mode !== "edit_mask" && params.mode !== "svg_layering") {
      throw new ValidationError("PDF references are not allowed in this mode");
    }
    if (params.pdfCount > MAX_STUDIO_PDF_COUNT) {
      throw new ValidationError(`Maximum ${MAX_STUDIO_PDF_COUNT} PDF references allowed`);
    }
  } else if (params.mimeType.startsWith("video/")) {
    if (!cap.supportsVideoReference) {
      throw new ValidationError("Video references are not supported on this model");
    }
    if (params.mode !== "create" && params.mode !== "edit_mask") {
      throw new ValidationError("Video references are only allowed in Create and Edit modes");
    }
    if (params.videoCount > MAX_STUDIO_VIDEO_COUNT) {
      throw new ValidationError(`Maximum ${MAX_STUDIO_VIDEO_COUNT} video references allowed`);
    }
  }
}

export async function prepareInteractionMediaInputs(params: {
  supabase: SupabaseClient;
  ai: GoogleGenAI;
  paths: readonly string[];
  model: ActiveImageModelId;
  mode: StudioMode;
  resolution?: ImageResolution;
  uploadedGeminiFileNames: string[];
  captureFirstSourceAsset?: boolean;
  signal?: AbortSignal;
}): Promise<{
  blocks: PreparedInputMediaBlock[];
  firstSourceAsset?: { buffer: Buffer; mimeType: string };
}> {
  const {
    supabase,
    ai,
    paths,
    model,
    mode,
    resolution,
    uploadedGeminiFileNames,
    captureFirstSourceAsset,
    signal,
  } = params;

  const blocks: PreparedInputMediaBlock[] = new Array<PreparedInputMediaBlock>(paths.length);
  const inlinePool: InlinePoolItem[] = [];
  let inlineBytes = 0;
  let remainingBudget = MAX_STUDIO_REF_TOTAL_BYTES;
  let spilledToFilesApi = false;
  let firstSourceAsset: { buffer: Buffer; mimeType: string } | undefined;
  let pdfCount = 0;
  let videoCount = 0;

  for (let i = 0; i < paths.length; i++) {
    if (signal?.aborted) {
      throw createAbortError();
    }
    const media = await downloadSingleValidatedMedia(supabase, paths[i], remainingBudget);
    remainingBudget -= media.sizeBytes;

    if (media.mimeType === "application/pdf") pdfCount += 1;
    else if (media.mimeType.startsWith("video/")) videoCount += 1;

    assertMediaAllowedForModelAndMode({
      mimeType: media.mimeType,
      model,
      mode,
      pdfCount,
      videoCount,
    });

    if (mode === "upscale" && resolution === "8K") {
      const dims = probeImageDimensions(media.buffer);
      if (!dims || !meetsMin2KFor8KUpscale(dims)) {
        throw new AppError(
          "8K upscale requires input image >= 2048px on its longest side",
          400,
          "UPSCALE_8K_SOURCE_TOO_SMALL"
        );
      }
    }

    if (captureFirstSourceAsset && i === 0 && media.mimeType.startsWith("image/")) {
      firstSourceAsset = { buffer: Buffer.from(media.buffer), mimeType: media.mimeType };
    }

    // Videos always upload through Gemini Files API (and poll until ACTIVE)
    if (media.mimeType.startsWith("video/")) {
      blocks[i] = await uploadBufferToGeminiFiles(ai, media, uploadedGeminiFileNames, signal);
      continue;
    }

    if (!spilledToFilesApi && inlineBytes + media.sizeBytes <= INLINE_REF_MEDIA_THRESHOLD_BYTES) {
      inlineBytes += media.sizeBytes;
      inlinePool.push({
        index: i,
        buffer: media.buffer,
        mimeType: media.mimeType,
        sizeBytes: media.sizeBytes,
        filename: media.filename,
      });
      continue;
    }

    if (!spilledToFilesApi) {
      spilledToFilesApi = true;
      for (const pooled of inlinePool) {
        blocks[pooled.index] = await uploadBufferToGeminiFiles(
          ai,
          pooled,
          uploadedGeminiFileNames,
          signal
        );
      }
      inlinePool.length = 0;
    }

    blocks[i] = await uploadBufferToGeminiFiles(ai, media, uploadedGeminiFileNames, signal);
  }

  for (const pooled of inlinePool) {
    blocks[pooled.index] = buildInlineBlock(pooled.mimeType, pooled.buffer);
  }
  inlinePool.length = 0;
  prepLogger.debug?.("Prepared media blocks:", { count: blocks.length });

  return { blocks, firstSourceAsset };
}

export async function prepareFromResolvedBuffers(params: {
  ai: GoogleGenAI;
  images: readonly ResolvedReferenceMedia[];
  uploadedGeminiFileNames: string[];
  signal?: AbortSignal;
}): Promise<PreparedInputMediaBlock[]> {
  const { ai, images, uploadedGeminiFileNames, signal } = params;
  const totalBytes = images.reduce((sum, img) => sum + img.sizeBytes, 0);
  if (totalBytes <= INLINE_REF_MEDIA_THRESHOLD_BYTES) {
    return images.map((img) => buildInlineBlock(img.mimeType, img.buffer));
  }

  const blocks: PreparedInputMediaBlock[] = [];
  for (const img of images) {
    blocks.push(await uploadBufferToGeminiFiles(ai, img, uploadedGeminiFileNames, signal));
  }
  return blocks;
}
