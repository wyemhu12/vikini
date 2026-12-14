/**
 * Single Source of Truth (SSOT) for Nano Banana 3 & Nano Banana 2 image model capabilities
 * and Rank + BYOK access control (delegating policy evaluation to studioAccessPolicy).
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
export type LayersPreset =
  | "decompose"
  | "object_cutout"
  | "multi_object_cutout"
  | "visual_markup_cutout";
export type SearchGroundingType = "web_search" | "image_search";
export type StudioMediaKind = "image" | "pdf" | "video";

export interface CustomDimensions {
  width: number;
  height: number;
}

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
  | "SVG_MIN_THINKING_MEDIUM"
  | "UNSUPPORTED_ASPECT_RATIO"
  | "INVALID_CUSTOM_DIMENSIONS"
  | "CUSTOM_DIMENSIONS_MODE_FORBIDDEN"
  | "MODE_FORBIDS_MEDIA_TYPE"
  | "MEDIA_COUNT_EXCEEDED";

export interface ImageAccessContext {
  rank: "not_whitelisted" | "basic" | "pro" | "admin";
  hasByokKey: boolean;
}

export interface StudioAccessCheckInput {
  model: ActiveImageModelId;
  mode: StudioMode;
  aspectRatio?: StudioAspectRatio;
  customDimensions?: CustomDimensions | null;
  resolution?: ImageResolution;
  mimeType?: ImageOutputMime;
  background?: ImageBackgroundMode;
  thinkingLevel?: ImageThinkingLevel;
  useHardMask?: boolean;
  searchTypes?: ReadonlyArray<SearchGroundingType>;
  batchSize?: number;
  pdfCount?: number;
  videoCount?: number;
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
  customDimensions?: CustomDimensions | null;
}

export interface ModelCapabilitySpec {
  id: ActiveImageModelId;
  displayName: string;
  resolutions: readonly ImageResolution[];
  supportedAspectRatios: readonly ImageAspectRatioValue[];
  supportsTransparent: boolean;
  supportsOpaqueBackground: boolean;
  supportsLosslessPng: boolean;
  supportsHardMask: boolean;
  supportsUpscale: boolean;
  supportsSvgLayering: boolean;
  supportsLayerDecompose: boolean;
  supportsDensePerception: boolean;
  supportsSearchGrounding: boolean;
  supportsPdfReference: boolean;
  supportsVideoReference: boolean;
  supportedThinkingLevels: readonly ImageThinkingLevel[];
  maxReferenceImages: number;
  requiresProOrByok: boolean;
}

const NB2_SHARED_SPEC = {
  supportedAspectRatios: ALL_ASPECT_RATIOS,
  supportsTransparent: false,
  supportsOpaqueBackground: false,
  supportsLosslessPng: false,
  supportsHardMask: false,
  supportsUpscale: false,
  supportsSvgLayering: false,
  supportsLayerDecompose: false,
  supportsDensePerception: false,
  supportsSearchGrounding: true,
  supportsPdfReference: false,
  supportsVideoReference: true,
  supportedThinkingLevels: ["minimal", "medium", "high"] as const,
  maxReferenceImages: 14,
  requiresProOrByok: false,
};

export const IMAGE_MODEL_CAPABILITIES: Record<ActiveImageModelId, ModelCapabilitySpec> = {
  [DEFAULT_NB3_MODEL]: {
    id: DEFAULT_NB3_MODEL,
    displayName: "Nano Banana 3",
    resolutions: ["1K", "2K", "4K", "8K"],
    supportedAspectRatios: ALL_ASPECT_RATIOS,
    supportsTransparent: true,
    supportsOpaqueBackground: true,
    supportsLosslessPng: true,
    supportsHardMask: true,
    supportsUpscale: true,
    supportsSvgLayering: true,
    supportsLayerDecompose: true,
    supportsDensePerception: true,
    supportsSearchGrounding: true,
    supportsPdfReference: true,
    supportsVideoReference: true,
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

export const NB3_ONLY_MODES: ReadonlySet<StudioMode> = new Set<StudioMode>([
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

export {
  coerceStudioSettingsForAccess,
  evaluateImageStudioAccess,
  getDisabledAspectRatios,
  isModeSupportsCustomDimensions,
  validateCustomDimensions,
} from "./studioAccessPolicy";
