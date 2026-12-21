import { ValidationError } from "@/lib/utils/errors";
import {
  DEFAULT_NB3_MODEL,
  getModeSupportsGrounding,
  type ActiveImageModelId,
  type CustomDimensions,
  type ImageBackgroundMode,
  type ImageOutputMime,
  type ImageResolution,
  type ImageThinkingLevel,
  type LayersPreset,
  type PerceptionType,
  type SearchGroundingType,
  type StudioAspectRatio,
  type StudioMode,
} from "./modelCapabilities";
import { isModeSupportsCustomDimensions } from "./studioAccessPolicy";
import type {
  PreparedInputImageBlock,
  PreparedInputMediaBlock,
} from "./nb3MediaPreparation.server";
import { normalizePromptForMode } from "./studioPromptTemplates";

export type {
  PreparedInputImageBlock,
  PreparedInputMediaBlock,
} from "./nb3MediaPreparation.server";

export interface TextInputBlock {
  type: "text";
  text: string;
}

export interface BuildInteractionPayloadInput {
  model: ActiveImageModelId;
  mode: StudioMode;
  prompt?: string;
  systemInstruction?: string;
  aspectRatio?: StudioAspectRatio;
  customDimensions?: CustomDimensions;
  resolution?: ImageResolution;
  mimeType?: ImageOutputMime;
  background?: ImageBackgroundMode;
  thinkingLevel?: ImageThinkingLevel | string;
  previousInteractionId?: string;
  inputImages?: PreparedInputMediaBlock[];
  baseImage?: PreparedInputImageBlock;
  maskImage?: PreparedInputImageBlock;
  searchTypes?: ReadonlyArray<SearchGroundingType>;
  layersPreset?: LayersPreset;
  targetLayerCount?: number;
  perceptionType?: PerceptionType;
}

export interface InteractionImageResponseFormat {
  type: "image";
  aspect_ratio?: string;
  image_size?: string;
  mime_type?: "image/png" | "image/jpeg";
  background?: ImageBackgroundMode;
}

export interface BuiltInteractionPayload {
  model: ActiveImageModelId;
  input: string | Array<TextInputBlock | PreparedInputMediaBlock>;
  system_instruction?: string;
  previous_interaction_id?: string;
  generation_config?: {
    thinking_level?: ImageThinkingLevel;
    thinking_summaries?: "auto" | "none";
    image_config?: {
      task?: "upscale" | "svg_layering";
    };
  };
  response_format:
    | InteractionImageResponseFormat
    | Array<{ type: "text" } | InteractionImageResponseFormat>;
  tools?: Array<{
    type: "google_search";
    search_types: SearchGroundingType[];
  }>;
  safety_settings: Array<{
    type: "hate_speech" | "dangerous_content" | "harassment" | "sexually_explicit";
    threshold: "off";
  }>;
}

function mapResolutionToApiSize(resolution?: ImageResolution): string | undefined {
  if (!resolution) return undefined;
  if (resolution === "0.5K") return "512";
  return resolution;
}

export function buildInteractionRequest(
  params: BuildInteractionPayloadInput
): BuiltInteractionPayload {
  const isNb3 = params.model === DEFAULT_NB3_MODEL;
  const thinking = params.thinkingLevel ?? "medium";

  if (thinking === "low") {
    throw new ValidationError("thinking_level 'low' is unsupported on Nano Banana models");
  }
  if (thinking !== "minimal" && thinking !== "medium" && thinking !== "high") {
    throw new ValidationError(`Invalid thinking_level: ${String(thinking)}`);
  }
  if (params.mode === "svg_layering" && thinking === "minimal") {
    throw new ValidationError("svg_layering requires thinking_level 'medium' or 'high'");
  }
  if (params.background === "transparent" && params.mimeType === "image/jpeg") {
    throw new ValidationError("Transparent background requires image/png mime_type");
  }

  const safety_settings: BuiltInteractionPayload["safety_settings"] = [
    { type: "hate_speech", threshold: "off" },
    { type: "sexually_explicit", threshold: "off" },
    { type: "dangerous_content", threshold: "off" },
    { type: "harassment", threshold: "off" },
  ];

  // Upscale mode: image-only inputs, no prompt, no aspect_ratio, no tools, no previous_interaction_id
  if (params.mode === "upscale") {
    const imgs = params.inputImages ?? [];
    if (imgs.length === 0) {
      throw new ValidationError("Upscale mode requires 1 to 14 input images");
    }
    const imageSize = mapResolutionToApiSize(params.resolution ?? "4K") ?? "4K";
    const format: InteractionImageResponseFormat = {
      type: "image",
      image_size: imageSize,
      ...(params.mimeType ? { mime_type: params.mimeType } : {}),
    };

    return {
      model: params.model,
      input: imgs,
      generation_config: {
        image_config: { task: "upscale" },
      },
      response_format: format,
      safety_settings,
    };
  }

  const normalizedPrompt = normalizePromptForMode({
    mode: params.mode,
    prompt: params.prompt,
    layersPreset: params.layersPreset,
    targetLayerCount: params.targetLayerCount,
    perceptionType: params.perceptionType,
    customDimensions: params.customDimensions,
  });

  if (!normalizedPrompt) {
    throw new ValidationError("Prompt is required for this mode");
  }

  const effectiveCustomDims =
    params.customDimensions && isModeSupportsCustomDimensions(params.mode)
      ? params.customDimensions
      : undefined;

  const imageFormat: InteractionImageResponseFormat = { type: "image" };
  if (!effectiveCustomDims && params.aspectRatio && params.aspectRatio !== "auto") {
    imageFormat.aspect_ratio = params.aspectRatio;
  }

  const apiSize = mapResolutionToApiSize(params.resolution);
  if (apiSize) {
    imageFormat.image_size = apiSize;
  }

  if (isNb3) {
    if (params.mode === "layers") {
      imageFormat.mime_type = "image/png";
      const isCutoutPreset =
        params.layersPreset === "object_cutout" ||
        params.layersPreset === "multi_object_cutout" ||
        params.layersPreset === "visual_markup_cutout";
      imageFormat.background = isCutoutPreset ? "transparent" : "auto";
    } else if (params.mode === "perception") {
      imageFormat.mime_type = "image/png";
    } else {
      if (params.background) {
        imageFormat.background = params.background;
      }
      if (params.background === "transparent" || params.mimeType === "image/png") {
        imageFormat.mime_type = "image/png";
      } else if (params.mimeType === "image/jpeg") {
        imageFormat.mime_type = "image/jpeg";
      }
    }
  }

  // Build input content blocks
  let inputPayload: BuiltInteractionPayload["input"];
  if (params.baseImage && params.maskImage && isNb3) {
    const extraRefs = params.inputImages ?? [];
    if (extraRefs.length + 2 > 14) {
      throw new ValidationError("Total inputs with base image and mask cannot exceed 14");
    }
    const baseBlock: PreparedInputImageBlock = {
      ...params.baseImage,
      annotations: [{ type: "image_metadata", reference_type: "base_image" }],
    };
    const maskBlock: PreparedInputImageBlock = {
      ...params.maskImage,
      annotations: [{ type: "image_metadata", reference_type: "mask" }],
    };
    inputPayload = [baseBlock, maskBlock, ...extraRefs, { type: "text", text: normalizedPrompt }];
  } else if (params.inputImages && params.inputImages.length > 0) {
    inputPayload = [...params.inputImages, { type: "text", text: normalizedPrompt }];
  } else {
    inputPayload = normalizedPrompt;
  }

  const effectiveThinking: ImageThinkingLevel =
    params.mode === "layers" || params.mode === "perception" ? "high" : thinking;

  const generation_config: NonNullable<BuiltInteractionPayload["generation_config"]> = {
    thinking_level: effectiveThinking,
    thinking_summaries: "auto",
  };
  if (params.mode === "svg_layering") {
    generation_config.image_config = { task: "svg_layering" };
  }

  const payload: BuiltInteractionPayload = {
    model: params.model,
    input: inputPayload,
    generation_config,
    response_format:
      params.mode === "svg_layering" || params.mode === "perception"
        ? imageFormat
        : [{ type: "text" }, imageFormat],
    safety_settings,
  };

  if (params.systemInstruction?.trim()) {
    payload.system_instruction = params.systemInstruction.trim();
  }

  if (
    params.previousInteractionId &&
    params.mode !== "svg_layering" &&
    !(params.baseImage && params.maskImage)
  ) {
    payload.previous_interaction_id = params.previousInteractionId;
  }

  if (
    params.searchTypes &&
    params.searchTypes.length > 0 &&
    getModeSupportsGrounding(params.mode)
  ) {
    payload.tools = [
      {
        type: "google_search",
        search_types: [...params.searchTypes],
      },
    ];
  }

  return payload;
}
