import type {
  CustomDimensions,
  LayersPreset,
  PerceptionType,
  StudioMode,
} from "./modelCapabilities";

function buildLayersInstruction(
  preset: LayersPreset,
  targetLayerCount: number,
  userPrompt: string
): string {
  const count = Math.max(3, Math.min(6, Math.round(targetLayerCount || 4)));
  const trimmed = userPrompt.trim();
  const extra = trimmed ? ` Additional instructions: ${trimmed}` : "";

  if (preset === "object_cutout") {
    return `Extract the primary subject as a clean full-canvas RGBA cutout on a fully transparent background with crisp edges and no drop shadow.${extra}`;
  }
  if (preset === "multi_object_cutout") {
    const subjectFocus = trimmed
      ? `Isolate each distinct requested or visible foreground object (${trimmed})`
      : `Isolate each distinct foreground object`;
    return `${subjectFocus} into separate full-canvas registered RGBA PNG cutout layers (up to 6 objects), each containing one isolated object on a fully transparent background with crisp alpha edges and no background layer.`;
  }
  if (preset === "visual_markup_cutout") {
    return `You are given two versions of the same scene: the first image is the clean original photo, and the second image shows red/pink hand-drawn markup strokes indicating the exact target object(s) to extract. Using the first clean image for pixel quality so zero markup ink bleeds into the output, extract ONLY the marked subject(s) onto a fully transparent RGBA PNG background with crisp edges.${extra}`;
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

export function buildCustomDimensionsDirective(dims: CustomDimensions): string {
  return `Target output framing and composition proportioned precisely for ${dims.width}x${dims.height} pixels.`;
}

export function normalizePromptForMode(input: {
  mode: StudioMode;
  prompt?: string;
  layersPreset?: LayersPreset;
  targetLayerCount?: number;
  perceptionType?: PerceptionType;
  customDimensions?: CustomDimensions | null;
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
  if (raw && input.customDimensions) {
    return `${raw}\n\n${buildCustomDimensionsDirective(input.customDimensions)}`;
  }
  return raw;
}
