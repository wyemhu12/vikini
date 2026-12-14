import {
  ALL_ASPECT_RATIOS,
  DEFAULT_NB2_BACKUP_MODEL,
  DEFAULT_NB3_MODEL,
  IMAGE_MODEL_CAPABILITIES,
  LEGACY_NB2_FLASH_MODEL,
  NB3_ONLY_MODES,
  canUseNb3Features,
  getModeAllowsBatch,
  getModeSupportsGrounding,
  isActiveImageModelId,
  resolveDefaultStudioModel,
  type AccessDecision,
  type ActiveImageModelId,
  type CapabilityDenialReason,
  type CustomDimensions,
  type ImageAccessContext,
  type ImageAspectRatioValue,
  type ImageBackgroundMode,
  type ImageOutputMime,
  type ImageResolution,
  type ImageThinkingLevel,
  type StudioAccessCheckInput,
  type StudioMode,
  type StudioSettingsSnapshot,
} from "./modelCapabilities";

const MIN_CUSTOM_DIM_PX = 256;
const MAX_CUSTOM_DIM_PX = 8192;
const MAX_CUSTOM_ASPECT_RATIO = 8;
const CUSTOM_DIM_ALLOWED_MODES: ReadonlySet<StudioMode> = new Set([
  "create",
  "edit_mask",
  "svg_layering",
]);

function deny(
  httpStatus: 400 | 403,
  reason: CapabilityDenialReason,
  message: string
): AccessDecision {
  return { allowed: false, httpStatus, reason, message };
}

function checkNb3Requirement(
  proOrByok: boolean,
  model: ActiveImageModelId,
  proMsg: string,
  nb3Msg: string
): AccessDecision | null {
  if (!proOrByok) {
    return deny(403, "REQUIRES_PRO_OR_BYOK", proMsg);
  }
  if (model !== DEFAULT_NB3_MODEL) {
    return deny(400, "REQUIRES_NB3_MODEL", nb3Msg);
  }
  return null;
}

export function validateCustomDimensions(dims: CustomDimensions | null | undefined): {
  valid: boolean;
  reason?: string;
} {
  if (!dims) {
    return { valid: true };
  }
  const { width, height } = dims;
  if (!Number.isInteger(width) || !Number.isInteger(height)) {
    return { valid: false, reason: "Custom width and height must be integers." };
  }
  if (
    width < MIN_CUSTOM_DIM_PX ||
    width > MAX_CUSTOM_DIM_PX ||
    height < MIN_CUSTOM_DIM_PX ||
    height > MAX_CUSTOM_DIM_PX
  ) {
    return { valid: false, reason: "Custom width and height must be between 256 and 8192 px." };
  }
  const ratio = Math.max(width / height, height / width);
  if (ratio > MAX_CUSTOM_ASPECT_RATIO) {
    return { valid: false, reason: "Custom dimension aspect ratio cannot exceed 8:1." };
  }
  return { valid: true };
}

export function isModeSupportsCustomDimensions(mode: StudioMode): boolean {
  return CUSTOM_DIM_ALLOWED_MODES.has(mode);
}

export function getDisabledAspectRatios(
  model: ActiveImageModelId
): readonly ImageAspectRatioValue[] {
  const supported = new Set<string>(IMAGE_MODEL_CAPABILITIES[model].supportedAspectRatios);
  return ALL_ASPECT_RATIOS.filter((ratio) => !supported.has(ratio));
}

function checkResolutionAndFormat(
  input: StudioAccessCheckInput,
  proOrByok: boolean
): AccessDecision | null {
  if (input.resolution === "8K") {
    const err = checkNb3Requirement(
      proOrByok,
      input.model,
      "8K output requires Pro/Admin rank or Gemini BYOK.",
      "8K output is only supported on Nano Banana 3."
    );
    if (err) return err;
  } else if (input.resolution === "4K" && !proOrByok) {
    return deny(403, "REQUIRES_PRO_OR_BYOK", "4K output requires Pro/Admin rank or Gemini BYOK.");
  } else if (input.resolution === "0.5K" && input.model !== LEGACY_NB2_FLASH_MODEL) {
    return deny(
      400,
      "REQUIRES_NB2_FLASH_MODEL",
      "0.5K resolution is only supported on Nano Banana 2."
    );
  }
  if (input.background && input.background !== "auto") {
    const err = checkNb3Requirement(
      proOrByok,
      input.model,
      "Background control requires Pro/Admin rank or Gemini BYOK.",
      "Background modes require Nano Banana 3."
    );
    if (err) return err;
  }
  if (input.background === "transparent" && input.mimeType === "image/jpeg") {
    return deny(400, "TRANSPARENT_REQUIRES_PNG", "Transparent background requires image/png.");
  }
  if (input.mimeType === "image/png") {
    const err = checkNb3Requirement(
      proOrByok,
      input.model,
      "Lossless PNG option requires Pro/Admin rank or Gemini BYOK.",
      "Lossless PNG option requires Nano Banana 3."
    );
    if (err) return err;
  }
  return null;
}

export function evaluateImageStudioAccess(
  ctx: ImageAccessContext,
  input: StudioAccessCheckInput
): AccessDecision {
  if (ctx.rank === "not_whitelisted") {
    return deny(403, "REQUIRES_PRO_OR_BYOK", "Access pending approval.");
  }
  const proOrByok = canUseNb3Features(ctx);
  const cap = IMAGE_MODEL_CAPABILITIES[input.model];
  if (cap.requiresProOrByok && !proOrByok) {
    return deny(
      403,
      "REQUIRES_PRO_OR_BYOK",
      "Nano Banana 3 requires Pro/Admin rank or Gemini BYOK."
    );
  }
  if (
    typeof input.batchSize === "number" &&
    input.batchSize > 1 &&
    !getModeAllowsBatch(input.mode)
  ) {
    return deny(400, "MODE_FORBIDS_BATCH", "Batch generation (>1) is only allowed in Create mode.");
  }
  if (NB3_ONLY_MODES.has(input.mode) || input.useHardMask) {
    const err = checkNb3Requirement(
      proOrByok,
      input.model,
      "NB3 specialized tools require Pro/Admin rank or Gemini BYOK.",
      "This tool is only supported on Nano Banana 3."
    );
    if (err) return err;
  }
  if (input.aspectRatio && input.aspectRatio !== "auto") {
    const supported = cap.supportedAspectRatios as readonly string[];
    if (!supported.includes(input.aspectRatio)) {
      return deny(
        400,
        "UNSUPPORTED_ASPECT_RATIO",
        `Aspect ratio '${input.aspectRatio}' is not supported.`
      );
    }
  }
  if (input.customDimensions) {
    if (!isModeSupportsCustomDimensions(input.mode)) {
      return deny(
        400,
        "CUSTOM_DIMENSIONS_MODE_FORBIDDEN",
        "Custom dimensions are not available in this mode."
      );
    }
    const dimCheck = validateCustomDimensions(input.customDimensions);
    if (!dimCheck.valid) {
      return deny(
        400,
        "INVALID_CUSTOM_DIMENSIONS",
        dimCheck.reason || "Invalid custom dimensions."
      );
    }
  }
  const resFormatErr = checkResolutionAndFormat(input, proOrByok);
  if (resFormatErr) return resFormatErr;

  if (input.mode === "svg_layering" && input.thinkingLevel === "minimal") {
    return deny(400, "SVG_MIN_THINKING_MEDIUM", "Layered SVG requires medium or high thinking.");
  }
  if (input.searchTypes && input.searchTypes.length > 0 && !getModeSupportsGrounding(input.mode)) {
    return deny(
      400,
      "MODE_FORBIDS_GROUNDING",
      "Search grounding is disabled in Upscale/SVG modes."
    );
  }
  if ((input.pdfCount ?? 0) > 0) {
    if (!cap.supportsPdfReference) {
      return deny(400, "REQUIRES_NB3_MODEL", "PDF references require Nano Banana 3.");
    }
    if (input.mode !== "create" && input.mode !== "edit_mask" && input.mode !== "svg_layering") {
      return deny(400, "MODE_FORBIDS_MEDIA_TYPE", "PDF references are not allowed in this mode.");
    }
  }
  if ((input.videoCount ?? 0) > 0) {
    if (!cap.supportsVideoReference) {
      return deny(
        400,
        "MODE_FORBIDS_MEDIA_TYPE",
        "Video references are not supported on this model."
      );
    }
    if (input.mode !== "create" && input.mode !== "edit_mask") {
      return deny(
        400,
        "MODE_FORBIDS_MEDIA_TYPE",
        "Video references are only allowed in Create and Edit modes."
      );
    }
  }
  return { allowed: true };
}

export function coerceStudioSettingsForAccess(
  snapshot: StudioSettingsSnapshot,
  ctx: ImageAccessContext,
  options?: { userSelectedModel?: boolean }
): StudioSettingsSnapshot {
  const proOrByok = canUseNb3Features(ctx);
  let nextModel: ActiveImageModelId = snapshot.model;

  if (!isActiveImageModelId(nextModel)) {
    nextModel = resolveDefaultStudioModel(ctx);
  } else if (nextModel === DEFAULT_NB3_MODEL && !proOrByok) {
    nextModel = DEFAULT_NB2_BACKUP_MODEL;
  } else if (!options?.userSelectedModel && proOrByok && nextModel !== DEFAULT_NB3_MODEL) {
    nextModel = DEFAULT_NB3_MODEL;
  }

  const isNb3 = nextModel === DEFAULT_NB3_MODEL;
  const nextMode: StudioMode =
    NB3_ONLY_MODES.has(snapshot.mode) && !isNb3 ? "create" : snapshot.mode;
  const nextHasMaskOverlay = isNb3 && nextMode === "edit_mask" ? snapshot.hasMaskOverlay : false;

  let nextResolution: ImageResolution = snapshot.resolution;
  if (nextResolution === "8K" && !isNb3) nextResolution = proOrByok ? "4K" : "2K";
  if (nextResolution === "4K" && !proOrByok) nextResolution = "2K";
  if (nextResolution === "0.5K" && nextModel !== LEGACY_NB2_FLASH_MODEL) nextResolution = "1K";

  const nextBackground: ImageBackgroundMode = isNb3 ? snapshot.background : "auto";
  const nextMimeType: ImageOutputMime =
    nextBackground === "transparent" ? "image/png" : isNb3 ? snapshot.mimeType : "image/jpeg";
  const nextThinkingLevel: ImageThinkingLevel =
    nextMode === "svg_layering" && snapshot.thinkingLevel === "minimal"
      ? "medium"
      : snapshot.thinkingLevel;

  const nextCustomDimensions = isModeSupportsCustomDimensions(nextMode)
    ? snapshot.customDimensions
    : null;

  return {
    model: nextModel,
    mode: nextMode,
    resolution: nextResolution,
    mimeType: nextMimeType,
    background: nextBackground,
    thinkingLevel: nextThinkingLevel,
    searchTypes: getModeSupportsGrounding(nextMode) ? [...snapshot.searchTypes] : [],
    batchSize: getModeAllowsBatch(nextMode) ? snapshot.batchSize : 1,
    hasMaskOverlay: nextHasMaskOverlay,
    ...(snapshot.customDimensions !== undefined ? { customDimensions: nextCustomDimensions } : {}),
  };
}
