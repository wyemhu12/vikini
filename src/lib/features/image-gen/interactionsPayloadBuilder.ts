import { ValidationError } from "@/lib/utils/errors";
import {
  DEFAULT_NB3_MODEL,
  getModeSupportsGrounding,
  type ActiveImageModelId,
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

export interface PreparedInputImageBlock {
  type: "image";
  mime_type: string;
  data?: string;
  uri?: string;
  annotations?: Array<{
    type: "image_metadata";
    reference_type: "base_image" | "mask";
  }>;
}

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
  resolution?: ImageResolution;
  mimeType?: ImageOutputMime;
  background?: ImageBackgroundMode;
  thinkingLevel?: ImageThinkingLevel | string;
  previousInteractionId?: string;
  inputImages?: PreparedInputImageBlock[];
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
  input: string | Array<TextInputBlock | PreparedInputImageBlock>;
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
    threshold: "block_none";
  }>;
}

function mapResolutionToApiSize(resolution?: ImageResolution): string | undefined {
  if (!resolution) return undefined;
  if (resolution === "0.5K") return "512";
  return resolution;
}

function buildLayersInstruction(
  preset: LayersPreset,
  targetLayerCount: number,
  userPrompt: string
): string {
  const count = Math.max(3, Math.min(6, Math.round(targetLayerCount || 4)));
  const extra = userPrompt.trim() ? ` Additional instructions: ${userPrompt.trim()}` : "";
  if (preset === "object_cutout") {
    return `Extract the primary subject as a clean full-canvas RGBA cutout on a fully transparent background with crisp edges and no drop shadow.${extra}`;
  }
  return `Decompose this image into ${count} full-canvas registered PNG layers in order: Layer 0 as the clean opaque background with foreground objects removed/inpainted, followed by Layers 1..${count - 1} each containing one isolated foreground object or text element on a transparent RGBA background. Keep exact original framing, scale, and pixel alignment without re-centering or cropping.${extra}`;
}

function buildPerceptionInstruction(type: PerceptionType, userPrompt: string): string {
  const focus = userPrompt.trim() ? ` Focus specifically on: ${userPrompt.trim()}.` : "";
  if (type === "depth") {
    return `Generate a pixel-aligned monocular metric depth map of the input image preserving exact geometry, proportions, and alignment.${focus}`;
  }
  if (type === "normals") {
    return `Generate a pixel-aligned 3D surface normals RGB map (X=R, Y=G, Z=B) of the input image preserving exact geometry and edge alignment.${focus}`;
  }
  return `Generate a pixel-aligned dense instance segmentation RGB mask map assigning distinct flat colors to each distinct object instance while preserving exact pixel boundaries.${focus}`;
}

export function normalizePromptForMode(input: {
  mode: StudioMode;
  prompt?: string;
  layersPreset?: LayersPreset;
  targetLayerCount?: number;
  perceptionType?: PerceptionType;
  resolution?: ImageResolution;
}): string {
  const raw = (input.prompt ?? "").trim();
  if (input.mode === "upscale") {
    return "";
  }
  if (input.mode === "layers") {
    return buildLayersInstruction(
      input.layersPreset ?? "decompose",
      input.targetLayerCount ?? 4,
      raw
    );
  }
  if (input.mode === "perception") {
    return buildPerceptionInstruction(input.perceptionType ?? "segmentation", raw);
  }
  return raw;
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
    { type: "hate_speech", threshold: "block_none" },
    { type: "sexually_explicit", threshold: "block_none" },
    { type: "dangerous_content", threshold: "block_none" },
    { type: "harassment", threshold: "block_none" },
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
    resolution: params.resolution,
  });

  if (!normalizedPrompt) {
    throw new ValidationError("Prompt is required for this mode");
  }

  const imageFormat: InteractionImageResponseFormat = { type: "image" };
  if (params.aspectRatio && params.aspectRatio !== "auto") {
    imageFormat.aspect_ratio = params.aspectRatio;
  }

  const apiSize = mapResolutionToApiSize(params.resolution);
  if (apiSize) {
    imageFormat.image_size = apiSize;
  }

  if (isNb3) {
    if (params.mode === "layers") {
      imageFormat.mime_type = "image/png";
      imageFormat.background = params.layersPreset === "object_cutout" ? "transparent" : "auto";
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
    const baseBlock: PreparedInputImageBlock = {
      ...params.baseImage,
      annotations: [{ type: "image_metadata", reference_type: "base_image" }],
    };
    const maskBlock: PreparedInputImageBlock = {
      ...params.maskImage,
      annotations: [{ type: "image_metadata", reference_type: "mask" }],
    };
    inputPayload = [baseBlock, maskBlock, { type: "text", text: normalizedPrompt }];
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
