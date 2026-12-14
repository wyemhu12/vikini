/**
 * Image Generation Core Types
 * Defines interfaces for Nano Banana 3 & Nano Banana 2 image studio domain.
 */

import type {
  ActiveImageModelId,
  CustomDimensions,
  ImageAspectRatioValue,
  ImageBackgroundMode,
  ImageOutputMime,
  ImageResolution,
  ImageThinkingLevel,
  LayersPreset,
  PerceptionType,
  SearchGroundingType,
  StudioAspectRatio,
  StudioMode,
} from "../modelCapabilities";

export interface ResolvedReferenceImage {
  buffer: Buffer;
  mimeType: string;
  sizeBytes: number;
  filename?: string;
}

export type ResolvedReferenceMedia = ResolvedReferenceImage;

export interface StudioLayerAsset {
  index: number;
  label: string;
  isBackground: boolean;
  storagePath: string;
  url: string;
  width?: number;
  height?: number;
}

export interface StudioSvgAsset {
  storagePath: string;
  downloadUrl: string;
  sizeBytes: number;
  layerCount: number;
}

export interface StudioGroundingCitation {
  title?: string;
  url: string;
  imageUrl?: string;
}

export interface StudioGroundingMeta {
  searchTypes: SearchGroundingType[];
  suggestionsLinks: string[];
  citations: StudioGroundingCitation[];
}

export interface StudioSourceAsset {
  storagePath: string;
  url: string;
}

export interface StudioPerceptionMeta {
  type: PerceptionType;
  targetPrompt?: string;
}

export interface StudioImageRecord {
  id?: string;
  url: string;
  prompt: string;
  studioMode?: StudioMode;
  aspectRatio?: string;
  customDimensions?: CustomDimensions;
  resolution?: ImageResolution;
  mimeType?: ImageOutputMime;
  background?: ImageBackgroundMode;
  thinkingLevel?: ImageThinkingLevel;
  style?: string;
  model?: string;
  enhancer?: boolean;
  originalPrompt?: string;
  enhancedPrompt?: string;
  isFavorite?: boolean;
  parentMessageId?: string;
  editDepth?: number;
  tags?: string[];
  aiComment?: string;
  thoughtSummary?: string;
  storagePath?: string;
  interactionId?: string;
  hasAlpha?: boolean;
  hasSvgOnlyPreview?: boolean;
  svgAsset?: StudioSvgAsset;
  layers?: StudioLayerAsset[];
  perception?: StudioPerceptionMeta;
  sourceAsset?: StudioSourceAsset;
  grounding?: StudioGroundingMeta;
  upscaleBatchGroupId?: string;
  upscaleIndex?: number;
  upscaleTotal?: number;
  isLegacyModel?: boolean;
}

export interface BatchQuotaInfo {
  rank: string;
  maxBatchSize: number;
  quotas: Record<number, { limit: number; used: number; remaining: number }>;
}

export type ImageGenStyle =
  | "none"
  | "photorealistic"
  | "anime"
  | "digital-art"
  | "cinematic"
  | "3d-render"
  | "watercolor"
  | "oil-painting"
  | "sketch-pencil"
  | "pop-art"
  | "minimalist"
  | "surrealist"
  | "pixel-art"
  | "isometric"
  | "low-poly"
  | "steampunk"
  | "cyberpunk"
  | "fantasy-art"
  | "art-nouveau";

export interface ImageGenOptions {
  aspectRatio?: StudioAspectRatio | ImageAspectRatioValue;
  customDimensions?: CustomDimensions;
  resolution?: ImageResolution;
  mimeType?: ImageOutputMime;
  background?: ImageBackgroundMode;
  thinkingLevel?: ImageThinkingLevel;
  searchTypes?: SearchGroundingType[];
  layersPreset?: LayersPreset;
  targetLayerCount?: number;
  perceptionType?: PerceptionType;
  numberOfImages?: number;
  style?: ImageGenStyle | string;
  enhancer?: boolean;
  enhancerModel?: string;
  model?: ActiveImageModelId | string;
  referenceImagePaths?: string[];
  resolvedReferenceImages?: ResolvedReferenceImage[];
}

export interface ImageGenResult {
  url: string;
  provider: string;
  aiComment?: string;
  thoughtSummary?: string;
  interactionId?: string;
  mimeType?: ImageOutputMime;
  dataBase64?: string;
  svgText?: string;
  layers?: Array<{
    index: number;
    label: string;
    isBackground: boolean;
    dataBase64: string;
    mimeType: "image/png";
  }>;
  grounding?: StudioGroundingMeta;
  metadata?: {
    mimeType?: string;
    [key: string]: unknown;
  };
}

export interface ImageGenProvider {
  id: string;
  generate(prompt: string, options?: ImageGenOptions, apiKey?: string): Promise<ImageGenResult[]>;
}

export interface ImageEditOptions {
  sourceImageUrl: string;
  editPrompt: string;
  model?: string;
  aspectRatio?: string;
}
