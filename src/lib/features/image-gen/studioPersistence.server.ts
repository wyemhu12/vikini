import type { SupabaseClient } from "@supabase/supabase-js";
import { saveMessage } from "@/lib/features/chat/messages";
import { removeOwnedStoragePaths } from "@/lib/features/chat/storageCleanup";
import { AppError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import type { Message } from "@/types/chat";
import type { StudioLayerAsset, StudioSourceAsset, StudioSvgAsset } from "./core/types";
import { probeImageDimensions } from "./imageDimensionProbe";
import type { ParsedInteractionResult } from "./interactionsResponseParser";
import type {
  ActiveImageModelId,
  ImageBackgroundMode,
  ImageOutputMime,
  ImageResolution,
  ImageThinkingLevel,
  PerceptionType,
  StudioMode,
} from "./modelCapabilities";
import { REFERENCE_IMAGE_BUCKET } from "./referenceImageStorage";
import { sanitizeSvgMarkup } from "./svgSanitizer";

const persistLogger = logger.withContext("studioPersistence");
const SIGNED_URL_EXPIRY_SECONDS = 315_360_000; // 10 years

export interface PersistStudioInput {
  supabase: SupabaseClient;
  userId: string;
  conversationId: string;
  mode: StudioMode;
  prompt: string;
  originalPrompt?: string;
  enhancedPrompt?: string;
  model: ActiveImageModelId;
  aspectRatio?: string;
  resolution?: ImageResolution;
  mimeType?: ImageOutputMime;
  background?: ImageBackgroundMode;
  thinkingLevel?: ImageThinkingLevel;
  style?: string;
  enhancer?: boolean;
  referenceImageCount?: number;
  perceptionType?: PerceptionType;
  parentMessageId?: string;
  editDepth?: number;
  sourceAssetInput?: { buffer: Buffer; mimeType: string };
  parsed: ParsedInteractionResult;
}

export interface PersistedStudioOutput {
  messages: Message[];
  primaryUrl: string;
  storagePath: string;
}

function isStorageSizeLimitError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("413") ||
    lower.includes("maximum allowed size") ||
    lower.includes("payload too large") ||
    lower.includes("entity too large")
  );
}

async function uploadAndSignAsset(params: {
  supabase: SupabaseClient;
  userId: string;
  conversationId: string;
  prefix: string;
  ext: string;
  buffer: Buffer;
  contentType: string;
  downloadFilename?: string;
  uploadedPaths: string[];
}): Promise<{ storagePath: string; signedUrl: string }> {
  const { supabase, userId, conversationId, prefix, ext, buffer, contentType, downloadFilename } =
    params;
  const uuid = crypto.randomUUID();
  const storagePath = `${userId}/${conversationId}/${prefix}-${uuid}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(REFERENCE_IMAGE_BUCKET)
    .upload(storagePath, buffer, { contentType, upsert: false });

  if (uploadError) {
    const errMsg = uploadError.message || "Upload failed";
    if (isStorageSizeLimitError(errMsg)) {
      throw new AppError(
        "Output asset exceeds storage file size limit (try JPEG for 8K or increase Supabase bucket limit).",
        413,
        "OUTPUT_TOO_LARGE"
      );
    }
    throw new AppError(`Failed to upload generated asset: ${errMsg}`, 500, "STORAGE_UPLOAD_FAILED");
  }

  params.uploadedPaths.push(storagePath);

  const signOptions = downloadFilename ? { download: downloadFilename } : undefined;
  const { data: signedData, error: signedError } = await supabase.storage
    .from(REFERENCE_IMAGE_BUCKET)
    .createSignedUrl(storagePath, SIGNED_URL_EXPIRY_SECONDS, signOptions);

  if (signedError || !signedData?.signedUrl) {
    const {
      data: { publicUrl },
    } = supabase.storage.from(REFERENCE_IMAGE_BUCKET).getPublicUrl(storagePath);
    return { storagePath, signedUrl: publicUrl };
  }

  return { storagePath, signedUrl: signedData.signedUrl };
}

async function rollbackUploadedAndSaved(
  supabase: SupabaseClient,
  userId: string,
  uploadedPaths: string[],
  savedMessageIds: string[]
): Promise<void> {
  if (savedMessageIds.length > 0) {
    try {
      const { error } = await supabase.from("messages").delete().in("id", savedMessageIds);
      if (error) {
        persistLogger.error("Rollback DB delete failed:", error);
      }
    } catch (err: unknown) {
      persistLogger.error("Rollback DB delete threw:", err);
    }
  }
  if (uploadedPaths.length > 0) {
    await removeOwnedStoragePaths(supabase, userId, uploadedPaths);
  }
}

export async function persistStudioOutputs(
  input: PersistStudioInput
): Promise<PersistedStudioOutput> {
  const { supabase, userId, conversationId, mode, parsed } = input;
  const uploadedPaths: string[] = [];
  const savedMessageIds: string[] = [];
  const savedMessages: Message[] = [];

  try {
    const safeOptions = {
      model: input.model,
      aspectRatio: input.aspectRatio,
      resolution: input.resolution,
      mimeType: input.mimeType,
      background: input.background,
      thinkingLevel: input.thinkingLevel,
      style: input.style,
      enhancer: input.enhancer,
      ...(input.referenceImageCount ? { referenceImageCount: input.referenceImageCount } : {}),
    };

    let sourceAsset: StudioSourceAsset | undefined;
    if (input.sourceAssetInput) {
      const srcExt = input.sourceAssetInput.mimeType.includes("jpeg") ? "jpg" : "png";
      const uploadedSrc = await uploadAndSignAsset({
        supabase,
        userId,
        conversationId,
        prefix: "src",
        ext: srcExt,
        buffer: input.sourceAssetInput.buffer,
        contentType: input.sourceAssetInput.mimeType,
        uploadedPaths,
      });
      sourceAsset = { storagePath: uploadedSrc.storagePath, url: uploadedSrc.signedUrl };
    }

    // 1. Multi-image Upscale: upload all 1..N images and save N separate messages with atomic rollback
    if (mode === "upscale") {
      const batchGroupId = crypto.randomUUID();
      const total = parsed.images.length;
      const uploadedUpscaled: Array<{
        storagePath: string;
        signedUrl: string;
        mimeType: "image/png" | "image/jpeg";
        width?: number;
        height?: number;
      }> = [];

      for (let i = 0; i < total; i++) {
        const img = parsed.images[i];
        const buf = Buffer.from(img.dataBase64, "base64");
        const dims = probeImageDimensions(buf);
        const ext = img.mimeType === "image/jpeg" ? "jpg" : "png";
        const up = await uploadAndSignAsset({
          supabase,
          userId,
          conversationId,
          prefix: "gen",
          ext,
          buffer: buf,
          contentType: img.mimeType,
          uploadedPaths,
        });
        uploadedUpscaled.push({
          storagePath: up.storagePath,
          signedUrl: up.signedUrl,
          mimeType: img.mimeType,
          width: dims?.width,
          height: dims?.height,
        });
      }

      for (let i = 0; i < total; i++) {
        const item = uploadedUpscaled[i];
        const label = `Upscale ${input.resolution ?? "4K"} (${i + 1}/${total})`;
        const meta = {
          type: "image_gen",
          studioMode: "upscale",
          upscaleBatchGroupId: batchGroupId,
          upscaleIndex: i,
          upscaleTotal: total,
          prompt: label,
          imageUrl: item.signedUrl,
          interactionId: parsed.interactionId || undefined,
          originalOptions: safeOptions,
          usage: parsed.usage,
          sourceAsset,
          attachment: {
            url: item.signedUrl,
            storagePath: item.storagePath,
            mimeType: item.mimeType,
            width: item.width,
            height: item.height,
          },
        };
        const msg = await saveMessage(
          userId,
          conversationId,
          "assistant",
          `Generated Image: ${label}`,
          meta
        );
        if (!msg) throw new Error("Failed to save upscaled message");
        savedMessageIds.push(msg.id);
        savedMessages.push(msg);
      }

      return {
        messages: savedMessages,
        primaryUrl: uploadedUpscaled[0]?.signedUrl ?? "",
        storagePath: uploadedUpscaled[0]?.storagePath ?? "",
      };
    }

    // 2. Standard / Edit / SVG / Layers / Perception single-message persistence
    let primaryUrl = "";
    let primaryStoragePath = "";
    let primaryMime: "image/png" | "image/jpeg" = "image/png";
    let primaryWidth: number | undefined;
    let primaryHeight: number | undefined;

    if (parsed.images[0]) {
      const first = parsed.images[0];
      const buf = Buffer.from(first.dataBase64, "base64");
      const dims = probeImageDimensions(buf);
      primaryMime = first.mimeType;
      primaryWidth = dims?.width;
      primaryHeight = dims?.height;
      const ext = primaryMime === "image/jpeg" ? "jpg" : "png";
      const uploadedPrimary = await uploadAndSignAsset({
        supabase,
        userId,
        conversationId,
        prefix: mode === "edit_mask" ? "edit-multi" : "gen",
        ext,
        buffer: buf,
        contentType: primaryMime,
        uploadedPaths,
      });
      primaryUrl = uploadedPrimary.signedUrl;
      primaryStoragePath = uploadedPrimary.storagePath;
    }

    let svgAsset: StudioSvgAsset | undefined;
    let hasSvgOnlyPreview = false;
    if (mode === "svg_layering" && parsed.svgText) {
      const sanitized = sanitizeSvgMarkup(parsed.svgText);
      const svgBuffer = Buffer.from(sanitized.sanitizedSvg, "utf8");
      const uploadedSvg = await uploadAndSignAsset({
        supabase,
        userId,
        conversationId,
        prefix: "svg",
        ext: "svg",
        buffer: svgBuffer,
        // Stored XSS prevention: upload as text/plain + signed download disposition
        contentType: "text/plain; charset=utf-8",
        downloadFilename: "vikini-layered.svg",
        uploadedPaths,
      });
      svgAsset = {
        storagePath: uploadedSvg.storagePath,
        downloadUrl: uploadedSvg.signedUrl,
        sizeBytes: sanitized.sizeBytes,
        layerCount: sanitized.layerTree.length,
      };
      if (!primaryUrl) {
        hasSvgOnlyPreview = true;
      }
    }

    let layers: StudioLayerAsset[] | undefined;
    if (mode === "layers" && parsed.layers && parsed.layers.length > 0) {
      layers = [];
      for (const layer of parsed.layers) {
        const buf = Buffer.from(layer.dataBase64, "base64");
        const dims = probeImageDimensions(buf);
        const uploadedLayer = await uploadAndSignAsset({
          supabase,
          userId,
          conversationId,
          prefix: `layer-${layer.index}`,
          ext: "png",
          buffer: buf,
          contentType: "image/png",
          uploadedPaths,
        });
        layers.push({
          index: layer.index,
          label: layer.label,
          isBackground: layer.isBackground,
          storagePath: uploadedLayer.storagePath,
          url: uploadedLayer.signedUrl,
          width: dims?.width,
          height: dims?.height,
        });
      }
    }

    const msgType = mode === "edit_mask" ? "image_edit" : "image_gen";
    const hasAlpha =
      primaryMime === "image/png" &&
      (input.background === "transparent" || (mode === "layers" && (layers?.length ?? 0) > 1));

    const meta: Record<string, unknown> = {
      type: msgType,
      studioMode: mode,
      prompt: input.prompt,
      imageUrl: primaryUrl,
      ...(hasSvgOnlyPreview ? { hasSvgOnlyPreview: true } : {}),
      ...(hasAlpha ? { hasAlpha: true } : {}),
      originalOptions: safeOptions,
      originalPrompt: input.originalPrompt,
      enhancedPrompt: input.enhancedPrompt,
      aiComment: parsed.aiComment,
      thoughtSummary: parsed.thoughtSummary,
      interactionId: parsed.interactionId || undefined,
      parentMessageId: input.parentMessageId,
      editDepth: input.editDepth,
      usage: parsed.usage,
      grounding: parsed.grounding,
      svgAsset,
      layers,
      sourceAsset,
      ...(mode === "perception"
        ? {
            perception: {
              type: input.perceptionType ?? "segmentation",
              targetPrompt: input.prompt || undefined,
            },
          }
        : {}),
      ...(primaryStoragePath
        ? {
            attachment: {
              url: primaryUrl,
              storagePath: primaryStoragePath,
              mimeType: primaryMime,
              width: primaryWidth,
              height: primaryHeight,
            },
          }
        : {}),
    };

    const msg = await saveMessage(
      userId,
      conversationId,
      "assistant",
      `${mode === "edit_mask" ? "Edited Image" : "Generated Image"}: ${input.prompt}`,
      meta
    );
    if (!msg) {
      throw new Error("Failed to save studio message");
    }
    savedMessageIds.push(msg.id);
    savedMessages.push(msg);

    return { messages: savedMessages, primaryUrl, storagePath: primaryStoragePath };
  } catch (err: unknown) {
    await rollbackUploadedAndSaved(supabase, userId, uploadedPaths, savedMessageIds);
    throw err;
  }
}
