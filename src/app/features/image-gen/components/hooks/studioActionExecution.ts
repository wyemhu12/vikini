import type { StudioMode } from "@/lib/features/image-gen/modelCapabilities";
import {
  buildGenerateImageBody,
  parseImageApiResponse,
  postGenerateImageRequest,
  resolveBatchFailureReason,
  uploadReferenceImages,
} from "@/lib/features/image-gen/studioHelpers";
import type { GeneratedImage, UseImageStudioActionsParams } from "./imageStudioTypes";

export interface ExecuteStudioGenerationParams {
  mode: StudioMode;
  conversationId: string;
  finalPrompt: string;
  apiKey: string;
  effectiveBatch: number;
  activeSourcePath?: string;
  referenceImages: File[];
  sourceImage?: GeneratedImage | null;
  hasMaskStroke?: boolean;
  exportMaskFile?: () => Promise<File | null>;
  onEditMaskSuccess?: () => void;
  options: {
    model: UseImageStudioActionsParams["model"];
    aspectRatio: string;
    resolution: UseImageStudioActionsParams["resolution"];
    mimeType?: UseImageStudioActionsParams["mimeType"];
    background?: UseImageStudioActionsParams["background"];
    thinkingLevel?: UseImageStudioActionsParams["thinkingLevel"];
    searchTypes?: UseImageStudioActionsParams["searchTypes"];
    layersPreset?: UseImageStudioActionsParams["layersPreset"];
    targetLayerCount?: number;
    perceptionType?: UseImageStudioActionsParams["perceptionType"];
    style: string;
    isEnhancerOn: boolean;
  };
  isUnmounted: () => boolean;
  onProgress: (current: number, total: number) => void;
  t: (key: string) => string;
}

async function executeEditMaskAction(params: ExecuteStudioGenerationParams): Promise<number> {
  let maskStoragePath: string | undefined;
  let baseStoragePath = params.activeSourcePath;
  if (!baseStoragePath && params.referenceImages.length > 0) {
    const uploadedBase = await uploadReferenceImages(
      [params.referenceImages[0]],
      params.conversationId,
      params.t("studioRefUploadFailed"),
      "base_image"
    );
    baseStoragePath = uploadedBase[0];
  }
  if (params.hasMaskStroke && params.exportMaskFile) {
    const maskFile = await params.exportMaskFile();
    if (maskFile) {
      const uploadedMask = await uploadReferenceImages(
        [maskFile],
        params.conversationId,
        params.t("studioRefUploadFailed"),
        "mask"
      );
      maskStoragePath = uploadedMask[0];
    }
  }
  const res = await fetch("/api/edit-image-multi", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": params.apiKey },
    body: JSON.stringify({
      conversationId: params.conversationId,
      prompt: params.finalPrompt,
      previousInteractionId: !maskStoragePath ? params.sourceImage?.interactionId : undefined,
      baseImageStoragePath: baseStoragePath,
      maskStoragePath,
      options: {
        model: params.options.model,
        aspectRatio: params.options.aspectRatio,
        resolution: params.options.resolution,
        mimeType: params.options.mimeType,
        background: params.options.background,
        thinkingLevel: params.options.thinkingLevel,
        searchTypes: params.options.searchTypes,
      },
    }),
  });
  const json = await parseImageApiResponse(res, params.t("studioGenerateFailed"));
  if (json.success) {
    params.onEditMaskSuccess?.();
    return 1;
  }
  return 0;
}

async function executeStandardGenerateAction(
  params: ExecuteStudioGenerationParams
): Promise<number> {
  let successCount = 0;
  const sendOne = async () => {
    const referenceImagePaths =
      params.referenceImages.length > 0
        ? await uploadReferenceImages(
            params.referenceImages,
            params.conversationId,
            params.t("studioRefUploadFailed")
          )
        : [];
    if (params.isUnmounted()) return { success: false };

    const genMode = params.mode as Exclude<StudioMode, "edit_mask">;
    const body = buildGenerateImageBody({
      prompt: params.finalPrompt,
      conversationId: params.conversationId,
      model: params.options.model,
      mode: genMode,
      sourceStoragePath: params.activeSourcePath,
      aspectRatio: params.options.aspectRatio,
      resolution: params.options.resolution,
      mimeType: params.options.mimeType,
      background: params.options.background,
      thinkingLevel: params.options.thinkingLevel,
      searchTypes: params.options.searchTypes,
      layersPreset: params.options.layersPreset,
      targetLayerCount: params.options.targetLayerCount,
      perceptionType: params.options.perceptionType,
      style: params.options.style,
      isEnhancerOn: params.options.isEnhancerOn,
      referenceImagePaths,
      batchSize: params.effectiveBatch > 1 ? params.effectiveBatch : undefined,
    });
    const json = await postGenerateImageRequest(body, params.apiKey, "Generation failed");
    if (json.success) {
      successCount++;
      if (params.effectiveBatch > 1 && !params.isUnmounted()) {
        params.onProgress(successCount, params.effectiveBatch);
      }
    }
    return json;
  };

  if (params.effectiveBatch > 1) {
    params.onProgress(1, params.effectiveBatch);
    const results = await Promise.allSettled(
      Array.from({ length: params.effectiveBatch }, () => sendOne())
    );
    const batchError = resolveBatchFailureReason(
      results,
      successCount,
      params.t("studioGenerateFailed")
    );
    if (batchError) throw batchError;
  } else {
    await sendOne();
  }
  return successCount;
}

export async function executeStudioGeneration(
  params: ExecuteStudioGenerationParams
): Promise<number> {
  if (params.mode === "edit_mask") {
    return executeEditMaskAction(params);
  }
  return executeStandardGenerateAction(params);
}
