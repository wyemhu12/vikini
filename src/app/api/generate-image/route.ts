import { NextRequest } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/features/auth/auth";
import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { assertConversationOwner } from "@/lib/features/chat/conversations";
import { validateAndAuthorizeUserImagePath } from "@/lib/features/chat/storageValidation";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { assertModelAllowedForUser, getUserProfile } from "@/lib/core/limits";
import {
  DEFAULT_GEMINI_UTILITY_MODEL,
  isSelectableModelId,
  normalizeModelForApi,
} from "@/lib/core/modelRegistry";
import { buildMinimalThinkingConfig, extractGeminiResponseText } from "@/lib/core/geminiSdkHelpers";
import { tryClaimBatchGenSlot, BATCH_GEN_LIMITS } from "@/lib/core/batchGenQuota";
import {
  ALL_ASPECT_RATIOS,
  evaluateImageStudioAccess,
  resolveDefaultStudioModel,
  type ActiveImageModelId,
  type StudioMode,
} from "@/lib/features/image-gen/modelCapabilities";
import { runNb3ImageInteraction } from "@/lib/features/image-gen/nb3InteractionsService.server";
import {
  cleanupTempReferenceImages,
  MAX_STUDIO_REF_IMAGE_COUNT,
  validateReferenceImagePaths,
} from "@/lib/features/image-gen/referenceImageStorage";
import { persistStudioOutputs } from "@/lib/features/image-gen/studioPersistence.server";
import { getStyleInstruction } from "@/lib/features/image-gen/stylePrompts";
import {
  UnauthorizedError,
  ValidationError,
  ForbiddenError,
  RateLimitError,
  AppError,
} from "@/lib/utils/errors";
import { success, errorFromAppError, error } from "@/lib/utils/apiResponse";
import { HTTP_STATUS, ALLOWED_GENERATE_IMAGE_MODELS } from "@/lib/utils/constants";
import { logger } from "@/lib/utils/logger";

const routeLogger = logger.withContext("generate-image");

const generateOptionsSchema = z.object({
  aspectRatio: z.enum(["auto", ...ALL_ASPECT_RATIOS]).optional(),
  resolution: z.enum(["0.5K", "1K", "2K", "4K", "8K"]).optional(),
  mimeType: z.enum(["image/png", "image/jpeg"]).optional(),
  background: z.enum(["auto", "transparent", "opaque"]).optional(),
  thinkingLevel: z.enum(["minimal", "medium", "high"]).optional(),
  searchTypes: z
    .array(z.enum(["web_search", "image_search"]))
    .max(2)
    .optional(),
  layersPreset: z.enum(["decompose", "object_cutout"]).optional(),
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

const generateRequestSchema = z
  .object({
    prompt: z.string().max(10000, "Prompt too long").optional().default(""),
    conversationId: z.string().uuid("Invalid conversation ID"),
    mode: z
      .enum(["create", "upscale", "svg_layering", "layers", "perception"])
      .optional()
      .default("create"),
    sourceStoragePath: z.string().min(1).max(512).optional(),
    options: generateOptionsSchema.optional(),
    batchSize: z.number().int().min(1).max(4).optional(),
  })
  .superRefine((data, ctx) => {
    const totalInputs =
      (data.sourceStoragePath ? 1 : 0) + (data.options?.referenceImagePaths?.length ?? 0);
    if (totalInputs > MAX_STUDIO_REF_IMAGE_COUNT) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["options", "referenceImagePaths"],
        message: `Maximum ${MAX_STUDIO_REF_IMAGE_COUNT} input images allowed`,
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
  });

export const maxDuration = 300;

async function runEnhancer(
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
    routeLogger.error("Prompt Enhancement Failed, using original:", err);
    return { prompt, failed: true };
  }
}

export async function POST(req: NextRequest) {
  let validatedRefPaths: string[] = [];
  let refOwnerContext: { userId: string; conversationId: string } | null = null;

  try {
    const session = await auth();
    if (!session?.user?.id || !session?.user?.email) throw new UnauthorizedError();
    const userId = session.user.email.toLowerCase();

    const rl = await consumeRateLimit(`image-gen:${userId}`);
    if (!rl.allowed) throw new RateLimitError("Too many image generation requests. Please wait.");

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      throw new ValidationError("Invalid JSON body");
    }

    const parsedResult = generateRequestSchema.safeParse(rawBody);
    if (!parsedResult.success) {
      const firstIssue = parsedResult.error.issues[0];
      throw new ValidationError(`${firstIssue.path.join(".")}: ${firstIssue.message}`);
    }

    const {
      prompt: initialPrompt,
      conversationId,
      mode,
      sourceStoragePath,
      options,
      batchSize,
    } = parsedResult.data;
    await assertConversationOwner(conversationId, userId);

    if (options?.referenceImagePaths?.length) {
      validatedRefPaths = validateReferenceImagePaths(
        options.referenceImagePaths,
        userId,
        conversationId
      );
      refOwnerContext = { userId, conversationId };
    }

    const supabase = getSupabaseAdmin();
    const authorizedSourcePath = sourceStoragePath
      ? await validateAndAuthorizeUserImagePath(supabase, userId, sourceStoragePath)
      : null;

    const profile = await getUserProfile(userId);
    if (!profile) {
      throw new AppError(
        "Service unavailable",
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        "SERVICE_UNAVAILABLE"
      );
    }
    if (profile.is_blocked) throw new AppError("User is blocked", 403, "USER_BLOCKED");
    if (profile.rank === "not_whitelisted") {
      throw new AppError("Access pending approval", 403, "ACCESS_PENDING");
    }

    const rank = (profile.rank || "basic") as "not_whitelisted" | "basic" | "pro" | "admin";
    const trimmedByokKey = (req.headers.get("x-api-key") || "").trim();
    const hasByokKey = trimmedByokKey.length > 0;
    const effectiveModel: ActiveImageModelId =
      options?.model ?? resolveDefaultStudioModel({ rank, hasByokKey });
    const effectiveBatchSize =
      batchSize ??
      (options?.numberOfImages && options.numberOfImages > 1 ? options.numberOfImages : 1);

    const access = evaluateImageStudioAccess(
      { rank, hasByokKey },
      {
        model: effectiveModel,
        mode: mode as StudioMode,
        resolution: options?.resolution,
        mimeType: options?.mimeType,
        background: options?.background,
        thinkingLevel: options?.thinkingLevel,
        searchTypes: options?.searchTypes,
        batchSize: effectiveBatchSize,
      }
    );
    if (!access.allowed) {
      throw access.httpStatus === 403
        ? new ForbiddenError(access.message)
        : new ValidationError(access.message);
    }

    const maxBatchSize = BATCH_GEN_LIMITS[rank]?.maxBatchSize ?? 1;
    if (effectiveBatchSize > maxBatchSize) {
      throw new AppError("Batch size exceeds rank limit", 403, "BATCH_SIZE_EXCEEDS_RANK");
    }

    let claim: { claimed: boolean; rollback: () => Promise<void> } = {
      claimed: true,
      rollback: async () => {},
    };
    if (!hasByokKey && effectiveBatchSize > 1) {
      const claimRes = await tryClaimBatchGenSlot(userId, rank, effectiveBatchSize);
      if (!claimRes.claimed) {
        const status =
          claimRes.code === "SERVICE_UNAVAILABLE" ? HTTP_STATUS.SERVICE_UNAVAILABLE : 403;
        throw new AppError(
          claimRes.reason || "Quota exceeded",
          status,
          claimRes.code || "BATCH_GEN_LIMIT_EXCEEDED"
        );
      }
      claim = claimRes;
    }

    try {
      let finalPrompt = initialPrompt;
      let enhancerFailed = false;
      const shouldEnhance =
        Boolean(options?.enhancer) && mode !== "upscale" && initialPrompt.trim().length > 0;
      if (shouldEnhance) {
        const enhanced = await runEnhancer(
          initialPrompt,
          options?.enhancerModel,
          userId,
          hasByokKey ? trimmedByokKey : undefined
        );
        finalPrompt = enhanced.prompt;
        enhancerFailed = enhanced.failed;
      }

      let styleInstruction: string | undefined;
      if (mode === "create" && options?.style && options.style !== "none") {
        styleInstruction = getStyleInstruction(options.style)?.instruction;
        if (!styleInstruction) finalPrompt = `${finalPrompt}. Style: ${options.style}`;
      }

      const allInputPaths = [
        ...(authorizedSourcePath ? [authorizedSourcePath] : []),
        ...validatedRefPaths,
      ];
      const { parsed, sourceAssetInput } = await runNb3ImageInteraction({
        supabase,
        byokKey: hasByokKey ? trimmedByokKey : undefined,
        model: effectiveModel,
        mode,
        prompt: finalPrompt,
        systemInstruction: styleInstruction,
        aspectRatio: options?.aspectRatio,
        resolution: options?.resolution,
        mimeType: options?.mimeType,
        background: options?.background,
        thinkingLevel: options?.thinkingLevel,
        searchTypes: options?.searchTypes,
        layersPreset: options?.layersPreset,
        targetLayerCount: options?.targetLayerCount,
        perceptionType: options?.perceptionType,
        inputImagePaths: allInputPaths,
        captureSourceAsset: mode === "layers" || mode === "perception",
      });

      const persisted = await persistStudioOutputs({
        supabase,
        userId,
        conversationId,
        mode,
        prompt: finalPrompt,
        originalPrompt: shouldEnhance ? initialPrompt : undefined,
        enhancedPrompt: shouldEnhance ? finalPrompt : undefined,
        model: effectiveModel,
        aspectRatio: options?.aspectRatio,
        resolution: options?.resolution,
        mimeType: options?.mimeType,
        background: options?.background,
        thinkingLevel: options?.thinkingLevel,
        style: options?.style,
        enhancer: options?.enhancer,
        referenceImageCount: allInputPaths.length,
        perceptionType: options?.perceptionType,
        sourceAssetInput,
        parsed,
      });

      return success({
        message: persisted.messages[0],
        messages: persisted.messages,
        imageUrl: persisted.primaryUrl,
        enhancerFailed,
      });
    } catch (err: unknown) {
      await claim.rollback().catch((rbErr: unknown) => routeLogger.warn("Rollback failed:", rbErr));
      throw err;
    }
  } catch (err: unknown) {
    routeLogger.error("Image Gen Route Error:", err);
    if (err instanceof AppError) return errorFromAppError(err);
    const errMsg = err instanceof Error ? err.message : String(err);
    if (
      errMsg.includes("blocked by safety") ||
      errMsg.includes("content policy") ||
      errMsg.includes("blocked by Gemini")
    ) {
      return error(errMsg, 422);
    }
    return error("Image generation failed", 500);
  } finally {
    if (validatedRefPaths.length > 0 && refOwnerContext) {
      await cleanupTempReferenceImages(
        getSupabaseAdmin(),
        refOwnerContext.userId,
        refOwnerContext.conversationId,
        validatedRefPaths
      );
    }
  }
}
