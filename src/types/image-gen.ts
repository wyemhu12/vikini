// src/types/image-gen.ts
// Facade: re-exports authoritative types from lib/features/image-gen/core/types.ts

export type {
  ImageGenOptions,
  ImageGenResult,
  ImageGenProvider,
  ImageEditOptions,
  ImageGenStyle,
  StudioImageRecord,
  BatchQuotaInfo,
  StudioLayerAsset,
  StudioSvgAsset,
  StudioGroundingCitation,
  StudioGroundingMeta,
  StudioSourceAsset,
  StudioPerceptionMeta,
  ResolvedReferenceImage,
} from "@/lib/features/image-gen/core/types";

export type {
  ActiveImageModelId,
  StudioMode,
  ImageResolution,
  ImageOutputMime,
  ImageBackgroundMode,
  ImageThinkingLevel,
  PerceptionType,
  LayersPreset,
  SearchGroundingType,
  StudioAspectRatio,
  ImageAspectRatioValue,
  StudioSettingsSnapshot,
  AccessDecision,
  ImageAccessContext,
  CapabilityDenialReason,
} from "@/lib/features/image-gen/modelCapabilities";
