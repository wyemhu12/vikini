import {
  isModeSupportsCustomDimensions,
  type StudioMode,
} from "@/lib/features/image-gen/modelCapabilities";
import {
  buildGenerateImageBody,
  parseImageApiResponse,
  postGenerateImageRequest,
  resolveBatchFailureReason,
  uploadReferenceImages,
} from "@/lib/features/image-gen/studioHelpers";
import { isStudioImageFile } from "@/lib/features/image-gen/studioMediaValidation";
import type { CustomDimensions } from "@/types/image-gen";
import type {
  GeneratedImage,
  StudioExecutionResult,
  StudioSourceHandoff,
  UseImageStudioActionsParams,
} from "./imageStudioTypes";

export interface ExecuteStudioGenerationParams {
  mode: StudioMode;
  conversationId: string;
  finalPrompt: string;
  apiKey: string;
  effectiveBatch: number;
  activeSourcePath?: string;
  referenceImages: File[];
  sourceImage?: GeneratedImage | null;
  sourceHandoff?: StudioSourceHandoff | null;
  continueEditTurn?: boolean;
  hasMaskStroke?: boolean;
  exportMaskFile?: () => Promise<File | null>;
  exportVisualMarkupFile?: (imageUrl: string) => Promise<File>;
  onEditMaskSuccess?: () => void;
  onMarkupSuccess?: () => void;
  options: {
    model: UseImageStudioActionsParams["model"];
    aspectRatio: string;
    customDimensions?: CustomDimensions | null;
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

async function executeEditMaskAction(
  params: ExecuteStudioGenerationParams
): Promise<StudioExecutionResult> {
  let maskStoragePath: string | undefined;
  let baseStoragePath = params.activeSourcePath;
  let promotedIdx = -1;

  if (!baseStoragePath && params.referenceImages.length > 0) {
    promotedIdx = params.referenceImages.findIndex((f) => isStudioImageFile(f));
    if (promotedIdx === -1) {
      throw new Error(params.t("studioEditRequiresImage"));
    }
    const uploadedBase = await uploadReferenceImages(
      [params.referenceImages[promotedIdx]],
      params.conversationId,
      params.t("studioRefUploadFailed"),
      "base_image"
    );
    baseStoragePath = uploadedBase[0];
  }

  const remainingRefs = params.referenceImages.filter((_, idx) => idx !== promotedIdx);
  const additionalRefPaths =
    remainingRefs.length > 0
      ? await uploadReferenceImages(
          remainingRefs,
          params.conversationId,
          params.t("studioRefUploadFailed")
        )
      : [];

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

  const isExternalHandoff = Boolean(
    params.sourceHandoff?.storagePath &&
    params.sourceHandoff.storagePath !== params.sourceImage?.storagePath
  );
  const shouldContinue = params.continueEditTurn !== false;
  const resolvedInteractionId = isExternalHandoff
    ? params.sourceHandoff?.interactionId
    : params.sourceImage?.interactionId;
  const previousInteractionId =
    !maskStoragePath && shouldContinue ? resolvedInteractionId : undefined;
  const parentMessageId = isExternalHandoff ? undefined : params.sourceImage?.id;

  const canCustomDims =
    isModeSupportsCustomDimensions("edit_mask") && Boolean(params.options.customDimensions);

  const res = await fetch("/api/edit-image-multi", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": params.apiKey },
    body: JSON.stringify({
      conversationId: params.conversationId,
      prompt: params.finalPrompt,
      parentMessageId,
      previousInteractionId,
      baseImageStoragePath: baseStoragePath,
      maskStoragePath,
      options: {
        model: params.options.model,
        aspectRatio: params.options.aspectRatio,
        ...(canCustomDims ? { customDimensions: params.options.customDimensions } : {}),
        resolution: params.options.resolution,
        mimeType: params.options.mimeType,
        background: params.options.background,
        thinkingLevel: params.options.thinkingLevel,
        searchTypes: params.options.searchTypes,
        ...(additionalRefPaths.length > 0 ? { referenceImagePaths: additionalRefPaths } : {}),
      },
    }),
  });
  const json = await parseImageApiResponse(res, params.t("studioGenerateFailed"));
  if (json.success) {
    params.onEditMaskSuccess?.();
    return { successCount: 1, upscaledCount: 0, createdCount: 1 };
  }
  return { successCount: 0, upscaledCount: 0, createdCount: 0 };
}

async function executeStandardGenerateAction(
  params: ExecuteStudioGenerationParams
): Promise<StudioExecutionResult> {
  const genMode = params.mode as Exclude<StudioMode, "edit_mask">;
  const isVisualMarkup =
    genMode === "layers" && params.options.layersPreset === "visual_markup_cutout";
  let successCount = 0;
  let upscaledCount = 0;
  let createdCount = 0;

  const sendOne = async () => {
    let markupStoragePath: string | undefined;
    if (isVisualMarkup) {
      const markupUrl = params.sourceHandoff?.url || params.sourceImage?.url;
      if (!markupUrl || !params.exportVisualMarkupFile) {
        throw new Error(params.t("studioMarkupExportFailed"));
      }
      const markupFile = await params.exportVisualMarkupFile(markupUrl);
      const uploadedMarkup = await uploadReferenceImages(
        [markupFile],
        params.conversationId,
        params.t("studioRefUploadFailed"),
        "markup"
      );
      markupStoragePath = uploadedMarkup[0];
    }

    const referenceImagePaths =
      !isVisualMarkup && params.referenceImages.length > 0
        ? await uploadReferenceImages(
            params.referenceImages,
            params.conversationId,
            params.t("studioRefUploadFailed")
          )
        : [];
    if (params.isUnmounted()) return { success: false };

    const body = buildGenerateImageBody({
      prompt: params.finalPrompt,
      conversationId: params.conversationId,
      model: params.options.model,
      mode: genMode,
      sourceStoragePath: params.activeSourcePath,
      markupStoragePath,
      aspectRatio: params.options.aspectRatio,
      customDimensions: params.options.customDimensions,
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
      successCount += 1;
      const msgList = (json.data as { messages?: unknown[] } | undefined)?.messages;
      const batchMsgCount = Array.isArray(msgList) && msgList.length > 0 ? msgList.length : 1;
      createdCount += batchMsgCount;
      if (genMode === "upscale") {
        upscaledCount += batchMsgCount;
      }
      if (isVisualMarkup) {
        params.onMarkupSuccess?.();
      }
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
  return { successCount, upscaledCount, createdCount };
}

export async function executeStudioGeneration(
  params: ExecuteStudioGenerationParams
): Promise<StudioExecutionResult> {
  if (params.mode === "edit_mask") {
    return executeEditMaskAction(params);
  }
  return executeStandardGenerateAction(params);
}
