import type {
  BatchQuotaInfo,
  StudioGroundingMeta,
  StudioImageRecord as GeneratedImage,
  StudioLayerAsset,
  StudioPerceptionMeta,
  StudioSourceAsset,
  StudioSvgAsset,
} from "./core/types";
import {
  DEFAULT_NB2_BACKUP_MODEL,
  IMAGE_MODEL_CAPABILITIES,
  isActiveImageModelId,
  isLegacyImageModel,
  isOpenUncensoredImageModel,
  isResolutionSupportedByModel,
  type ActiveImageModelId,
  type CustomDimensions,
  type ImageBackgroundMode,
  type ImageOutputMime,
  type ImageResolution,
  type ImageThinkingLevel,
  type LayersPreset,
  type PerceptionType,
  type SearchGroundingType,
  type StudioMode,
} from "./modelCapabilities";
import { isModeSupportsCustomDimensions } from "./studioAccessPolicy";
import type { FrontendMessage } from "@/lib/features/chat/conversationListHelpers";
import type { TranslationKey } from "@/lib/utils/translations";

export type { BatchQuotaInfo, GeneratedImage };
export {
  ReferenceImageUploadError,
  buildVariationPrompt,
  fetchStudioBatchQuota,
  parseImageApiResponse,
  postGenerateImageRequest,
  requestImageVariation,
  resolveBatchFailureReason,
  uploadReferenceImages,
  type ImageApiJsonPayload,
} from "./studioNetworkHelpers";

export interface StudioErrorDisplay {
  message: string;
  suggestion?: string;
}

const ERROR_CLASSIFIERS: ReadonlyArray<{
  patterns: readonly string[];
  msgKey: TranslationKey;
  sugKey: TranslationKey;
}> = [
  {
    patterns: ["safety", "blocked"],
    msgKey: "studioErrorSafety",
    sugKey: "studioErrorSafetySuggestion",
  },
  {
    patterns: ["rate limit", "429", "too many"],
    msgKey: "studioErrorRateLimit",
    sugKey: "studioErrorRateLimitSuggestion",
  },
  {
    patterns: ["content policy", "recitation"],
    msgKey: "studioErrorContentPolicy",
    sugKey: "studioErrorContentPolicySuggestion",
  },
  {
    patterns: ["504", "timeout", "timed out", "gateway"],
    msgKey: "studioErrorTimeout",
    sugKey: "studioErrorTimeoutSuggestion",
  },
];

/** Classify raw error messages into user-friendly i18n messages + suggestions. */
export function classifyStudioError(
  errorMsg: string,
  t: (key: TranslationKey) => string
): StudioErrorDisplay {
  const lower = errorMsg.toLowerCase();
  const match = ERROR_CLASSIFIERS.find((c) => c.patterns.some((p) => lower.includes(p)));
  if (match) return { message: t(match.msgKey), suggestion: t(match.sugKey) };
  if (lower.includes("40mb")) return { message: t("studioRefFileTooLarge") };
  if (lower.includes("1500 characters") || lower.includes("1,500-character")) {
    return { message: t("studioPromptMaxCharsExceeded") };
  }
  return { message: errorMsg || t("studioGenerateFailed") };
}

/** Maps assistant image/SVG messages into reverse-chronological StudioImageRecord items. */
export function mapMessagesToGeneratedImages(
  messages: readonly FrontendMessage[]
): GeneratedImage[] {
  return messages
    .filter((msg) => {
      if (msg.role !== "assistant" || !msg.meta) return false;
      const svgAsset = msg.meta.svgAsset as { storagePath?: string } | undefined;
      return Boolean(msg.meta.imageUrl) || Boolean(svgAsset?.storagePath);
    })
    .map((msg) => {
      const meta = msg.meta!;
      const opts = (meta.originalOptions || {}) as Record<string, unknown>;
      const model = typeof opts.model === "string" ? opts.model : undefined;
      const svgAsset = meta.svgAsset as StudioSvgAsset | undefined;
      const url = typeof meta.imageUrl === "string" ? meta.imageUrl : "";
      const background = opts.background as ImageBackgroundMode | undefined;
      const layers = Array.isArray(meta.layers) ? (meta.layers as StudioLayerAsset[]) : undefined;
      return {
        id: msg.id,
        url,
        prompt: (meta.prompt as string | undefined) || msg.content || "Unknown prompt",
        studioMode: meta.studioMode as StudioMode | undefined,
        aspectRatio: opts.aspectRatio as string | undefined,
        customDimensions: opts.customDimensions as CustomDimensions | undefined,
        resolution: opts.resolution as ImageResolution | undefined,
        mimeType: opts.mimeType as ImageOutputMime | undefined,
        background,
        thinkingLevel: opts.thinkingLevel as ImageThinkingLevel | undefined,
        style: opts.style as string | undefined,
        model,
        enhancer: opts.enhancer as boolean | undefined,
        originalPrompt: meta.originalPrompt as string | undefined,
        enhancedPrompt: meta.enhancedPrompt as string | undefined,
        isFavorite: !!meta.is_favorite,
        parentMessageId: meta.parentMessageId as string | undefined,
        editDepth: meta.editDepth as number | undefined,
        upscaleBatchGroupId: meta.upscaleBatchGroupId as string | undefined,
        upscaleIndex: meta.upscaleIndex as number | undefined,
        upscaleTotal: meta.upscaleTotal as number | undefined,
        tags: Array.isArray(meta.tags) ? (meta.tags as string[]) : undefined,
        aiComment: meta.aiComment as string | undefined,
        thoughtSummary: meta.thoughtSummary as string | undefined,
        interactionId: meta.interactionId as string | undefined,
        hasAlpha: background === "transparent" || (layers && layers.length > 0) || undefined,
        hasSvgOnlyPreview:
          Boolean(meta.hasSvgOnlyPreview || (!url && svgAsset?.storagePath)) || undefined,
        svgAsset,
        layers,
        perception: meta.perception as StudioPerceptionMeta | undefined,
        sourceAsset: meta.sourceAsset as StudioSourceAsset | undefined,
        grounding: meta.grounding as StudioGroundingMeta | undefined,
        isLegacyModel: model ? isLegacyImageModel(model) || undefined : undefined,
        storagePath:
          ((meta.attachment as Record<string, unknown> | undefined)?.storagePath as
            | string
            | undefined) || (meta.storagePath as string | undefined),
      };
    })
    .reverse();
}

export function canSubmitStudioMode(params: {
  mode: StudioMode;
  prompt: string;
  inputImageCount: number;
  layersPreset?: LayersPreset;
  hasMarkupStroke?: boolean;
  effectivePrompt?: string;
  maxPromptChars?: number;
}): boolean {
  const hasPrompt = params.prompt.trim().length > 0;
  if (typeof params.maxPromptChars === "number") {
    const checkText = params.effectivePrompt ?? params.prompt;
    if (checkText.trim().length > params.maxPromptChars) return false;
  }
  switch (params.mode) {
    case "create":
    case "svg_layering":
      return hasPrompt;
    case "edit_mask":
      return hasPrompt && params.inputImageCount >= 1;
    case "layers":
      return params.layersPreset === "visual_markup_cutout"
        ? params.inputImageCount >= 1 && Boolean(params.hasMarkupStroke)
        : params.inputImageCount >= 1;
    case "upscale":
    case "perception":
      return params.inputImageCount >= 1;
    default:
      return hasPrompt;
  }
}

export function buildFinalPrompt(prompt: string, negativePrompt: string): string {
  const trimmedNeg = negativePrompt.trim();
  return trimmedNeg ? `${prompt}\nDo NOT include: ${trimmedNeg}` : prompt;
}

export function estimateGenerationSeconds(
  model: string,
  numberOfImages: number,
  mediaOverheadSeconds = 0
): number {
  const perImageSec =
    model === "gemini-nano-banana-3"
      ? 22
      : model === "gemini-nano-banana-2.1"
        ? 14
        : isOpenUncensoredImageModel(model)
          ? 25
          : 12;
  return perImageSec * Math.max(1, numberOfImages) + Math.max(0, mediaOverheadSeconds);
}

export function buildGenerateImageBody(params: {
  prompt: string;
  conversationId: string;
  model: string;
  mode?: Exclude<StudioMode, "edit_mask">;
  sourceStoragePath?: string;
  markupStoragePath?: string;
  aspectRatio: string;
  customDimensions?: CustomDimensions | null;
  resolution: string;
  mimeType?: ImageOutputMime;
  background?: ImageBackgroundMode;
  thinkingLevel?: ImageThinkingLevel;
  searchTypes?: SearchGroundingType[];
  layersPreset?: LayersPreset;
  targetLayerCount?: number;
  perceptionType?: PerceptionType;
  style: string;
  isEnhancerOn: boolean;
  referenceImagePaths?: string[];
  batchSize?: number;
}): Record<string, unknown> {
  const mode = params.mode ?? "create";
  const resolvedModel: ActiveImageModelId = isActiveImageModelId(params.model)
    ? params.model
    : DEFAULT_NB2_BACKUP_MODEL;
  const cap = IMAGE_MODEL_CAPABILITIES[resolvedModel];
  const allowRefs = cap.maxReferenceImages > 0;
  const canSetRes = isResolutionSupportedByModel(resolvedModel, params.resolution);
  const canSetCustomDims =
    cap.supportsCustomDimensions &&
    isModeSupportsCustomDimensions(mode) &&
    Boolean(params.customDimensions);
  const options: Record<string, unknown> = {
    model: params.model,
    aspectRatio: mode === "upscale" ? undefined : params.aspectRatio,
    ...(canSetCustomDims ? { customDimensions: params.customDimensions } : {}),
    resolution: canSetRes ? params.resolution : undefined,
    mimeType: cap.supportsLosslessPng ? params.mimeType : undefined,
    background: cap.supportsTransparent ? params.background : undefined,
    thinkingLevel: cap.supportedThinkingLevels.length > 0 ? params.thinkingLevel : undefined,
    searchTypes:
      cap.supportsSearchGrounding && params.searchTypes?.length ? params.searchTypes : undefined,
    layersPreset: mode === "layers" ? params.layersPreset : undefined,
    targetLayerCount: mode === "layers" ? params.targetLayerCount : undefined,
    perceptionType: mode === "perception" ? params.perceptionType : undefined,
    style: mode === "create" && params.style !== "none" ? params.style : undefined,
    enhancer: mode === "upscale" ? false : params.isEnhancerOn,
    referenceImagePaths:
      allowRefs && params.referenceImagePaths?.length ? params.referenceImagePaths : undefined,
  };
  const body: Record<string, unknown> = {
    prompt: params.prompt,
    conversationId: params.conversationId,
    mode,
    ...(allowRefs && params.sourceStoragePath
      ? { sourceStoragePath: params.sourceStoragePath }
      : {}),
    ...(mode === "layers" &&
    params.layersPreset === "visual_markup_cutout" &&
    params.markupStoragePath
      ? { markupStoragePath: params.markupStoragePath }
      : {}),
    options,
  };
  if (mode === "create" && params.batchSize && params.batchSize > 1) {
    body.batchSize = params.batchSize;
  }
  return body;
}
