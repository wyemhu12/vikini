import {
  IMAGE_MODEL_CAPABILITIES,
  isActiveImageModelId,
  type StudioMode,
} from "@/lib/features/image-gen/modelCapabilities";
import { isModeSupportsCustomDimensions } from "@/lib/features/image-gen/studioAccessPolicy";
import {
  buildGenerateImageBody,
  parseImageApiResponse,
  postGenerateImageRequest,
  uploadReferenceImages,
} from "@/lib/features/image-gen/studioHelpers";
import { isStudioImageFile } from "@/lib/features/image-gen/studioMediaValidation";
import type { CustomDimensions } from "@/types/image-gen";
import type { TranslationKey } from "@/lib/utils/translations";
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
  t: (key: TranslationKey) => string;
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
    headers: { "Content-Type": "application/json" },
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
  let partialFailures = 0;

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

  const allowsReferences = isActiveImageModelId(params.options.model)
    ? IMAGE_MODEL_CAPABILITIES[params.options.model].maxReferenceImages > 0
    : true;
  const referenceImagePaths =
    !isVisualMarkup && allowsReferences && params.referenceImages.length > 0
      ? await uploadReferenceImages(
          params.referenceImages,
          params.conversationId,
          params.t("studioRefUploadFailed")
        )
      : [];
  if (params.isUnmounted()) {
    return {
      success: false,
      successCount: 0,
      upscaledCount: 0,
      createdCount: 0,
    } as unknown as StudioExecutionResult;
  }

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

  if (params.effectiveBatch > 1) {
    params.onProgress(1, params.effectiveBatch);
  }
  const json = await postGenerateImageRequest(body, params.t("studioGenerateFailed"));
  if (json.success) {
    successCount = 1;
    const resData = json.data as { messages?: unknown[]; partialFailures?: number } | undefined;
    const msgList = resData?.messages;
    const batchMsgCount = Array.isArray(msgList) && msgList.length > 0 ? msgList.length : 1;
    createdCount = batchMsgCount;
    if (typeof resData?.partialFailures === "number" && resData.partialFailures > 0) {
      partialFailures = resData.partialFailures;
    }
    if (genMode === "upscale") {
      upscaledCount = batchMsgCount;
    }
    if (isVisualMarkup) {
      params.onMarkupSuccess?.();
    }
  }
  return {
    successCount,
    upscaledCount,
    createdCount,
    ...(partialFailures > 0 ? { partialFailures } : {}),
  };
}

export async function executeStudioGeneration(
  params: ExecuteStudioGenerationParams
): Promise<StudioExecutionResult> {
  if (params.mode === "edit_mask") {
    return executeEditMaskAction(params);
  }
  return executeStandardGenerateAction(params);
}
