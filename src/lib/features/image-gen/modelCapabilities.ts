/**
 * Single Source of Truth (SSOT) for Nano Banana 3 & Nano Banana 2 image model capabilities,
 * Rank + BYOK access control, and deterministic settings coercion.
 */

export const DEFAULT_NB3_MODEL = "gemini-nano-banana-3" as const;
export const DEFAULT_NB2_BACKUP_MODEL = "gemini-nano-banana-2.1" as const;
export const LEGACY_NB2_FLASH_MODEL = "gemini-3.1-flash-image" as const;

export const ACTIVE_IMAGE_MODEL_IDS = [
  DEFAULT_NB3_MODEL,
  DEFAULT_NB2_BACKUP_MODEL,
  LEGACY_NB2_FLASH_MODEL,
] as const;

export type ActiveImageModelId = (typeof ACTIVE_IMAGE_MODEL_IDS)[number];
export const ACTIVE_IMAGE_MODEL_SET: ReadonlySet<string> = new Set<string>(ACTIVE_IMAGE_MODEL_IDS);

export const STUDIO_MODES = [
  "create",
  "edit_mask",
  "upscale",
  "svg_layering",
  "layers",
  "perception",
] as const;

export type StudioMode = (typeof STUDIO_MODES)[number];
export type ImageResolution = "0.5K" | "1K" | "2K" | "4K" | "8K";
export type ImageOutputMime = "image/png" | "image/jpeg";
export type ImageBackgroundMode = "auto" | "transparent" | "opaque";
export type ImageThinkingLevel = "minimal" | "medium" | "high";
export type PerceptionType = "segmentation" | "depth" | "normals";
export type LayersPreset = "decompose" | "object_cutout";
export type SearchGroundingType = "web_search" | "image_search";

export const COMMON_ASPECT_RATIOS = ["1:1", "16:9", "9:16", "4:3", "3:4"] as const;
export const EXTENDED_ASPECT_RATIOS = [
  "3:2",
  "2:3",
  "21:9",
  "5:4",
  "4:5",
  "1:4",
  "4:1",
  "1:8",
  "8:1",
] as const;
export const ALL_ASPECT_RATIOS = [...COMMON_ASPECT_RATIOS, ...EXTENDED_ASPECT_RATIOS] as const;
export type ImageAspectRatioValue = (typeof ALL_ASPECT_RATIOS)[number];
export type StudioAspectRatio = "auto" | ImageAspectRatioValue;

export type CapabilityDenialReason =
  | "REQUIRES_PRO_OR_BYOK"
  | "REQUIRES_NB3_MODEL"
  | "REQUIRES_NB2_FLASH_MODEL"
  | "TRANSPARENT_REQUIRES_PNG"
  | "UPSCALE_8K_REQUIRES_2K_INPUT"
  | "MODE_FORBIDS_GROUNDING"
  | "MODE_FORBIDS_BATCH"
  | "SVG_MIN_THINKING_MEDIUM";

export interface ImageAccessContext {
  rank: "not_whitelisted" | "basic" | "pro" | "admin";
  hasByokKey: boolean;
}

export interface StudioAccessCheckInput {
  model: ActiveImageModelId;
  mode: StudioMode;
  resolution?: ImageResolution;
  mimeType?: ImageOutputMime;
  background?: ImageBackgroundMode;
  thinkingLevel?: ImageThinkingLevel;
  useHardMask?: boolean;
  searchTypes?: ReadonlyArray<SearchGroundingType>;
  batchSize?: number;
}

export interface AccessDecision {
  allowed: boolean;
  reason?: CapabilityDenialReason;
  httpStatus?: 400 | 403;
  message?: string;
}

export interface StudioSettingsSnapshot {
  model: ActiveImageModelId;
  mode: StudioMode;
  resolution: ImageResolution;
  mimeType: ImageOutputMime;
  background: ImageBackgroundMode;
  thinkingLevel: ImageThinkingLevel;
  searchTypes: ReadonlyArray<SearchGroundingType>;
  batchSize: number;
  hasMaskOverlay: boolean;
}

export interface ModelCapabilitySpec {
  id: ActiveImageModelId;
  displayName: string;
  resolutions: readonly ImageResolution[];
  supportsTransparent: boolean;
  supportsOpaqueBackground: boolean;
  supportsLosslessPng: boolean;
  supportsHardMask: boolean;
  supportsUpscale: boolean;
  supportsSvgLayering: boolean;
  supportsLayerDecompose: boolean;
  supportsDensePerception: boolean;
  supportsSearchGrounding: boolean;
  supportedThinkingLevels: readonly ImageThinkingLevel[];
  maxReferenceImages: number;
  requiresProOrByok: boolean;
}

const NB2_SHARED_SPEC = {
  supportsTransparent: false,
  supportsOpaqueBackground: false,
  supportsLosslessPng: false,
  supportsHardMask: false,
  supportsUpscale: false,
  supportsSvgLayering: false,
  supportsLayerDecompose: false,
  supportsDensePerception: false,
  supportsSearchGrounding: true,
  supportedThinkingLevels: ["minimal", "medium", "high"] as const,
  maxReferenceImages: 14,
  requiresProOrByok: false,
};

export const IMAGE_MODEL_CAPABILITIES: Record<ActiveImageModelId, ModelCapabilitySpec> = {
  [DEFAULT_NB3_MODEL]: {
    id: DEFAULT_NB3_MODEL,
    displayName: "Nano Banana 3",
    resolutions: ["1K", "2K", "4K", "8K"],
    supportsTransparent: true,
    supportsOpaqueBackground: true,
    supportsLosslessPng: true,
    supportsHardMask: true,
    supportsUpscale: true,
    supportsSvgLayering: true,
    supportsLayerDecompose: true,
    supportsDensePerception: true,
    supportsSearchGrounding: true,
    supportedThinkingLevels: ["minimal", "medium", "high"],
    maxReferenceImages: 14,
    requiresProOrByok: true,
  },
  [DEFAULT_NB2_BACKUP_MODEL]: {
    ...NB2_SHARED_SPEC,
    id: DEFAULT_NB2_BACKUP_MODEL,
    displayName: "Nano Banana 2.1",
    resolutions: ["1K", "2K", "4K"],
  },
  [LEGACY_NB2_FLASH_MODEL]: {
    ...NB2_SHARED_SPEC,
    id: LEGACY_NB2_FLASH_MODEL,
    displayName: "Nano Banana 2",
    resolutions: ["0.5K", "1K", "2K", "4K"],
  },
};

const LEGACY_DISPLAY_NAMES: Record<string, string> = {
  "gemini-3-pro-image": "Nano Banana Pro (Legacy)",
  "gemini-3-pro-image-preview": "Nano Banana Pro (Legacy)",
  "gpt-image-2": "GPT Image 2 (Legacy)",
  "dall-e-3": "DALL-E 3 (Legacy)",
  "black-forest-labs/flux-schnell": "Flux Schnell (Legacy)",
};

const NB3_ONLY_MODES: ReadonlySet<StudioMode> = new Set<StudioMode>([
  "upscale",
  "svg_layering",
  "layers",
  "perception",
]);

export function isActiveImageModelId(modelId: unknown): modelId is ActiveImageModelId {
  return typeof modelId === "string" && ACTIVE_IMAGE_MODEL_SET.has(modelId.trim());
}

export function isLegacyImageModel(modelId: unknown): boolean {
  const raw = typeof modelId === "string" ? modelId.trim() : "";
  return !raw || !ACTIVE_IMAGE_MODEL_SET.has(raw);
}

export function resolveImageModelDisplay(modelId: unknown): { label: string; isLegacy: boolean } {
  const raw = typeof modelId === "string" ? modelId.trim() : "";
  if (isActiveImageModelId(raw)) {
    return { label: IMAGE_MODEL_CAPABILITIES[raw].displayName, isLegacy: false };
  }
  if (!raw) return { label: "Legacy", isLegacy: true };
  return { label: LEGACY_DISPLAY_NAMES[raw] ?? `${raw} (Legacy)`, isLegacy: true };
}

export function canUseNb3Features(ctx: ImageAccessContext): boolean {
  if (ctx.rank === "not_whitelisted") return false;
  return ctx.rank === "pro" || ctx.rank === "admin" || ctx.hasByokKey;
}

export function resolveDefaultStudioModel(ctx: ImageAccessContext): ActiveImageModelId {
  return canUseNb3Features(ctx) ? DEFAULT_NB3_MODEL : DEFAULT_NB2_BACKUP_MODEL;
}

export function coerceSelectableStudioModel(
  requestedModel: unknown,
  ctx: ImageAccessContext
): ActiveImageModelId {
  const raw = typeof requestedModel === "string" ? requestedModel.trim() : "";
  if (!isActiveImageModelId(raw)) return resolveDefaultStudioModel(ctx);
  if (raw === DEFAULT_NB3_MODEL && !canUseNb3Features(ctx)) return DEFAULT_NB2_BACKUP_MODEL;
  return raw;
}

export function isResolutionSupportedByModel(
  model: ActiveImageModelId,
  resolution: string
): boolean {
  return (IMAGE_MODEL_CAPABILITIES[model].resolutions as readonly string[]).includes(resolution);
}

export function isModeSupportedByModel(model: ActiveImageModelId, mode: StudioMode): boolean {
  return mode === "create" || mode === "edit_mask" || model === DEFAULT_NB3_MODEL;
}

export function getModeSupportsGrounding(mode: StudioMode): boolean {
  return mode !== "upscale" && mode !== "svg_layering";
}

export function getModeAllowsBatch(mode: StudioMode): boolean {
  return mode === "create";
}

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
  if (!proOrByok) return deny(403, "REQUIRES_PRO_OR_BYOK", proMsg);
  if (model !== DEFAULT_NB3_MODEL) return deny(400, "REQUIRES_NB3_MODEL", nb3Msg);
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
  if (IMAGE_MODEL_CAPABILITIES[input.model].requiresProOrByok && !proOrByok) {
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
  };
}
