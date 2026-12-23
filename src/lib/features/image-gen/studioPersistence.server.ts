import type { SupabaseClient } from "@supabase/supabase-js";
import { saveMessage } from "@/lib/features/chat/messages";
import type { Message } from "@/types/chat";
import type { StudioLayerAsset, StudioSourceAsset, StudioSvgAsset } from "./core/types";
import { probeImageDimensions } from "./imageDimensionProbe";
import type { ParsedInteractionResult } from "./interactionsResponseParser";
import type {
  ActiveImageModelId,
  CustomDimensions,
  ImageBackgroundMode,
  ImageOutputMime,
  ImageResolution,
  ImageThinkingLevel,
  PerceptionType,
  StudioMode,
} from "./modelCapabilities";
import { rollbackUploadedAndSaved, uploadAndSignAsset } from "./studioStorageUpload.server";
import { sanitizeSvgMarkup } from "./svgSanitizer";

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
  customDimensions?: CustomDimensions;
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

type PersistedOutputMime = "image/png" | "image/jpeg" | "image/webp";

function mimeToExt(mime: PersistedOutputMime): "png" | "jpg" | "webp" {
  if (mime === "image/jpeg") return "jpg";
  if (mime === "image/webp") return "webp";
  return "png";
}

export interface PersistedStudioOutput {
  messages: Message[];
  primaryUrl: string;
  storagePath: string;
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
      ...(input.customDimensions ? { customDimensions: input.customDimensions } : {}),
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
        mimeType: PersistedOutputMime;
        width?: number;
        height?: number;
      }> = [];

      for (let i = 0; i < total; i++) {
        const img = parsed.images[i];
        const buf = Buffer.from(img.dataBase64, "base64");
        const dims = probeImageDimensions(buf);
        const ext = mimeToExt(img.mimeType);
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
    let primaryMime: PersistedOutputMime = "image/png";
    let primaryWidth: number | undefined;
    let primaryHeight: number | undefined;

    if (parsed.images[0]) {
      const first = parsed.images[0];
      const buf = Buffer.from(first.dataBase64, "base64");
      const dims = probeImageDimensions(buf);
      primaryMime = first.mimeType;
      primaryWidth = dims?.width;
      primaryHeight = dims?.height;
      const ext = mimeToExt(primaryMime);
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
        contentType: "text/plain",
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
      primaryMime === "image/png" && (input.background === "transparent" || mode === "layers");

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

export interface StudioBatchExecutionResult {
  messages: Message[];
  primaryUrl: string;
  partialFailures: number;
}

export async function runAndPersistStudioBatch(params: {
  batchSize: number;
  runSingle: () => Promise<PersistedStudioOutput>;
}): Promise<StudioBatchExecutionResult> {
  const count = Math.max(1, params.batchSize);
  if (count === 1) {
    const single = await params.runSingle();
    return { messages: single.messages, primaryUrl: single.primaryUrl, partialFailures: 0 };
  }

  const results = await Promise.allSettled(Array.from({ length: count }, () => params.runSingle()));
  const fulfilled = results.filter(
    (r): r is PromiseFulfilledResult<PersistedStudioOutput> => r.status === "fulfilled"
  );

  if (fulfilled.length === 0) {
    const firstRejected = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
    throw firstRejected ? firstRejected.reason : new Error("Image generation failed");
  }

  return {
    messages: fulfilled.flatMap((r) => r.value.messages),
    primaryUrl: fulfilled[0].value.primaryUrl,
    partialFailures: count - fulfilled.length,
  };
}
