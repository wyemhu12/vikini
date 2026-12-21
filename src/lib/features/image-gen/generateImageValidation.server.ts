import { z } from "zod";
import { buildMinimalThinkingConfig, extractGeminiResponseText } from "@/lib/core/geminiSdkHelpers";
import { assertModelAllowedForUser } from "@/lib/core/limits";
import {
  DEFAULT_GEMINI_UTILITY_MODEL,
  isSelectableModelId,
  normalizeModelForApi,
} from "@/lib/core/modelRegistry";
import { formatRedactedError } from "@/lib/core/byokHelpers";
import { ALLOWED_GENERATE_IMAGE_MODELS } from "@/lib/utils/constants";
import { logger } from "@/lib/utils/logger";
import { ALL_ASPECT_RATIOS } from "./modelCapabilities";
import { validateCustomDimensions } from "./studioAccessPolicy";
import { MAX_STUDIO_REF_IMAGE_COUNT } from "./referenceImageStorage";

const validationLogger = logger.withContext("generateImageValidation");

export const customDimensionsSchema = z
  .object({
    width: z.number().int().min(256).max(8192),
    height: z.number().int().min(256).max(8192),
  })
  .superRefine((dims, ctx) => {
    const check = validateCustomDimensions(dims);
    if (!check.valid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: check.reason || "Invalid custom dimensions",
      });
    }
  });

export const generateOptionsSchema = z.object({
  aspectRatio: z.enum(["auto", ...ALL_ASPECT_RATIOS]).optional(),
  customDimensions: customDimensionsSchema.optional(),
  resolution: z.enum(["0.5K", "1K", "2K", "4K", "8K"]).optional(),
  mimeType: z.enum(["image/png", "image/jpeg"]).optional(),
  background: z.enum(["auto", "transparent", "opaque"]).optional(),
  thinkingLevel: z.enum(["minimal", "medium", "high"]).optional(),
  searchTypes: z
    .array(z.enum(["web_search", "image_search"]))
    .max(2)
    .optional(),
  layersPreset: z
    .enum(["decompose", "object_cutout", "multi_object_cutout", "visual_markup_cutout"])
    .optional(),
  targetLayerCount: z.number().int().min(3).max(6).optional(),
  perceptionType: z.enum(["segmentation", "depth", "normals"]).optional(),
  numberOfImages: z.number().int().min(1).max(4).optional(),
  style: z.string().max(50).optional(),
  enhancer: z.boolean().optional(),
  enhancerModel: z.string().max(100).optional(),
  model: z.enum(ALLOWED_GENERATE_IMAGE_MODELS).optional(),
  referenceImagePaths: z
    .array(z.string().min(1).max(512))
    .max(MAX_STUDIO_REF_IMAGE_COUNT)
    .optional(),
});

export const generateRequestSchema = z
  .object({
    prompt: z.string().max(10000, "Prompt too long").optional().default(""),
    conversationId: z.string().uuid("Invalid conversation ID"),
    mode: z
      .enum(["create", "upscale", "svg_layering", "layers", "perception"])
      .optional()
      .default("create"),
    sourceStoragePath: z.string().min(1).max(512).optional(),
    markupStoragePath: z.string().min(1).max(512).optional(),
    options: generateOptionsSchema.optional(),
    batchSize: z.number().int().min(1).max(4).optional(),
  })
  .superRefine((data, ctx) => {
    const refCount = data.options?.referenceImagePaths?.length ?? 0;
    const totalInputs =
      (data.sourceStoragePath ? 1 : 0) + (data.markupStoragePath ? 1 : 0) + refCount;

    if (totalInputs > MAX_STUDIO_REF_IMAGE_COUNT) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["options", "referenceImagePaths"],
        message: `Maximum ${MAX_STUDIO_REF_IMAGE_COUNT} input items allowed`,
      });
    }
    if ((data.mode === "create" || data.mode === "svg_layering") && !data.prompt.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["prompt"],
        message: "Prompt is required",
      });
    }
    if (
      (data.mode === "upscale" || data.mode === "layers" || data.mode === "perception") &&
      totalInputs === 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["options", "referenceImagePaths"],
        message: "At least one input image is required for this mode",
      });
    }

    const isVisualMarkup =
      data.mode === "layers" && data.options?.layersPreset === "visual_markup_cutout";
    if (data.markupStoragePath && !isVisualMarkup) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["markupStoragePath"],
        message: "markupStoragePath is only valid in layers visual_markup_cutout mode",
      });
    }
    if (isVisualMarkup) {
      if (!data.sourceStoragePath) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["sourceStoragePath"],
          message: "Clean source image is required for visual_markup_cutout",
        });
      }
      if (!data.markupStoragePath) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["markupStoragePath"],
          message: "Marked-up overlay PNG is required for visual_markup_cutout",
        });
      }
      if (refCount > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["options", "referenceImagePaths"],
          message: "Additional reference files are not supported in visual_markup_cutout mode",
        });
      }
    }
  });

export async function runPromptEnhancer(
  prompt: string,
  enhancerModel: string | undefined,
  userId: string,
  byokKey?: string
): Promise<{ prompt: string; failed: boolean }> {
  let enhancerModelId: string = DEFAULT_GEMINI_UTILITY_MODEL;
  if (enhancerModel) {
    const normalized = normalizeModelForApi(enhancerModel);
    if (isSelectableModelId(normalized) && normalized.startsWith("gemini-")) {
      enhancerModelId = normalized;
    }
  }
  await assertModelAllowedForUser(userId, enhancerModelId);
  try {
    const { createGenAIClient, getGenAIClient } = await import("@/lib/core/genaiClient");
    const genAI = byokKey ? createGenAIClient(byokKey) : getGenAIClient();
    const enhancementPrompt = `You are a professional AI image prompt engineer. Enhance this prompt for maximum visual quality.\nRules: Add specific lighting, texture, material, composition cues while preserving exact subject & intent. Under 150 words. Return ONLY the enhanced prompt text.\nOriginal: "${prompt}"`;
    const result = await genAI.models.generateContent({
      model: enhancerModelId,
      contents: [{ role: "user", parts: [{ text: enhancementPrompt }] }],
      config: { thinkingConfig: buildMinimalThinkingConfig(enhancerModelId) },
    });
    const enhancedText = extractGeminiResponseText(result)?.trim();
    return enhancedText ? { prompt: enhancedText, failed: false } : { prompt, failed: false };
  } catch (err: unknown) {
    validationLogger.error(
      `Prompt Enhancement Failed, using original: ${formatRedactedError(err)}`
    );
    return { prompt, failed: true };
  }
}
