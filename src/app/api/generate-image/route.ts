import { NextRequest } from "next/server";
import { z } from "zod";
import { GoogleGenAI } from "@google/genai";
import { auth } from "@/lib/features/auth/auth";
import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { ImageGenFactory } from "@/lib/features/image-gen/core/ImageGenFactory";
import { ImageGenOptions } from "@/lib/features/image-gen/core/types";
import {
  cleanupTempReferenceImages,
  downloadReferenceImagesFromStorage,
  validateReferenceImagePaths,
} from "@/lib/features/image-gen/referenceImageStorage";
import { saveMessage } from "@/lib/features/chat/messages";
import { assertConversationOwner } from "@/lib/features/chat/conversations";
import { logger } from "@/lib/utils/logger";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { assertModelAllowedForUser, getUserProfile } from "@/lib/core/limits";
import {
  DEFAULT_GEMINI_UTILITY_MODEL,
  isSelectableModelId,
  normalizeModelForApi,
} from "@/lib/core/modelRegistry";
import { buildMinimalThinkingConfig, extractGeminiResponseText } from "@/lib/core/geminiSdkHelpers";
import { tryClaimBatchGenSlot, BATCH_GEN_LIMITS } from "@/lib/core/batchGenQuota";
import { UnauthorizedError, ValidationError, RateLimitError, AppError } from "@/lib/utils/errors";
import { success, errorFromAppError, error } from "@/lib/utils/apiResponse";
import { HTTP_STATUS, ALLOWED_GENERATE_IMAGE_MODELS } from "@/lib/utils/constants";

const routeLogger = logger.withContext("generate-image");

// Zod schema for image generation request validation
const imageGenOptionsSchema = z
  .object({
    aspectRatio: z
      .enum([
        "1:1",
        "16:9",
        "9:16",
        "4:3",
        "3:4",
        "3:2",
        "2:3",
        "21:9",
        "5:4",
        "4:5",
        "1:4",
        "4:1",
        "1:8",
        "8:1",
      ])
      .optional(),
    resolution: z.enum(["0.5K", "1K", "2K", "4K"]).optional(),
    numberOfImages: z.number().int().min(1).max(4).optional(),
    style: z.string().max(50).optional(), // MT5: Any style ID from expanded style system
    enhancer: z.boolean().optional(),
    enhancerModel: z.string().max(100).optional(),
    model: z.enum(ALLOWED_GENERATE_IMAGE_MODELS).optional(),
    referenceImagePaths: z.array(z.string().min(1).max(512)).max(4).optional(), // Direct Storage upload (<= 40MB/image)
  })
  .optional();

const imageGenRequestSchema = z.object({
  prompt: z.string().min(1, "Prompt is required").max(10000, "Prompt too long"),
  conversationId: z.string().uuid("Invalid conversation ID"),
  options: imageGenOptionsSchema,
  batchSize: z.number().int().min(1).max(4).optional(),
});

export const maxDuration = 300; // Set max duration to 300s (Vercel Fluid Compute)

export async function POST(req: NextRequest) {
  let validatedRefPaths: string[] = [];
  let refOwnerContext: { userId: string; conversationId: string } | null = null;

  try {
    // 1. Auth Check
    const session = await auth();
    if (!session?.user?.id || !session?.user?.email) {
      throw new UnauthorizedError();
    }
    const userId = session.user.email.toLowerCase();

    // 1.5 Rate Limiting (uses same window as chat, but separate bucket for image gen)
    const rl = await consumeRateLimit(`image-gen:${userId}`);
    if (!rl.allowed) {
      routeLogger.warn(`Rate limit exceeded for image generation: ${userId}`);
      throw new RateLimitError("Too many image generation requests. Please wait.");
    }

    // 2. Parse & Validate Body
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      throw new ValidationError("Invalid JSON body");
    }
    let parsed;
    try {
      parsed = imageGenRequestSchema.parse(rawBody);
    } catch (e: unknown) {
      if (e instanceof z.ZodError) {
        const firstIssue = e.issues[0];
        throw new ValidationError(`${firstIssue.path.join(".")}: ${firstIssue.message}`);
      }
      throw new ValidationError("Invalid request body");
    }

    let { prompt } = parsed; // Prompt is mutable
    const { conversationId, options, batchSize } = parsed;

    // 4. Verify conversation ownership
    await assertConversationOwner(conversationId, userId);

    // 4.5 Validate temp reference image paths immediately so finally cleans them on any early rejection
    if (options?.referenceImagePaths?.length) {
      validatedRefPaths = validateReferenceImagePaths(
        options.referenceImagePaths,
        userId,
        conversationId
      );
      refOwnerContext = { userId, conversationId };
    }

    // 5. User profile check & Gatekeeper (M-19, M-23: fail-closed 503 nếu lỗi/null, 403 nếu blocked/not_whitelisted)
    const profile = await getUserProfile(userId);
    if (!profile) {
      throw new AppError(
        "Service unavailable: unable to verify user profile",
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        "SERVICE_UNAVAILABLE"
      );
    }
    if (profile.is_blocked) {
      throw new AppError("User is blocked", 403, "USER_BLOCKED");
    }
    if (profile.rank === "not_whitelisted") {
      throw new AppError("Access pending approval", 403, "ACCESS_PENDING");
    }
    const rank = profile.rank || "basic";

    // 6. Batch sizing & Rank maxBatchSize check TRƯỚC nhánh bypass BYOK (M-23)
    const effectiveBatchSize =
      batchSize ??
      (options?.numberOfImages && options.numberOfImages > 1 ? options.numberOfImages : 1);
    const maxBatchSize = BATCH_GEN_LIMITS[rank]?.maxBatchSize ?? 1;
    if (effectiveBatchSize > maxBatchSize) {
      throw new AppError("Batch size exceeds rank limit", 403, "BATCH_SIZE_EXCEEDS_RANK");
    }

    // 7. BYOK & Atomic quota claim
    const apiKey = req.headers.get("x-api-key") || undefined;
    const isByok = Boolean(apiKey && apiKey.trim().length > 0);

    let claim: { claimed: boolean; rollback: () => Promise<void> } = {
      claimed: true,
      rollback: async () => {},
    };
    if (!isByok && effectiveBatchSize > 1) {
      const claimRes = await tryClaimBatchGenSlot(userId, rank, effectiveBatchSize);
      if (!claimRes.claimed) {
        const statusCode =
          claimRes.code === "SERVICE_UNAVAILABLE" ? HTTP_STATUS.SERVICE_UNAVAILABLE : 403;
        throw new AppError(
          claimRes.reason || "Quota exceeded",
          statusCode,
          claimRes.code || "BATCH_GEN_LIMIT_EXCEEDED"
        );
      }
      claim = claimRes;
    }

    // 8. Server-side override: ép numberOfImages = 1 (m-21)
    if (options) options.numberOfImages = 1;

    try {
      // --- PROMPT ENHANCER LOGIC ---
      const userOriginalPrompt = prompt; // QW2: Save before enhancement
      let enhancerFailed = false;
      if (options?.enhancer) {
        routeLogger.info("[Enhancer] Original prompt:", prompt);

        // Only user-selectable Gemini text models may rewrite prompts (excludes gemini-3-pro-image, non-Gemini).
        let enhancerModelId: string = DEFAULT_GEMINI_UTILITY_MODEL;
        if (options?.enhancerModel) {
          const normalizedEnhancer = normalizeModelForApi(options.enhancerModel);
          if (isSelectableModelId(normalizedEnhancer) && normalizedEnhancer.startsWith("gemini-")) {
            enhancerModelId = normalizedEnhancer;
          }
        }

        // Enforce rank-based model access BEFORE the soft enhancer catch (never swallow 403)
        await assertModelAllowedForUser(userId, enhancerModelId);

        try {
          const genAI = isByok
            ? new GoogleGenAI({ apiKey: apiKey!.trim() })
            : (await import("@/lib/core/genaiClient")).getGenAIClient();

          const enhancementPrompt = `You are a professional AI image prompt engineer. Enhance this prompt for maximum image quality.

Rules:
- Add specific visual details: lighting (volumetric, rim, ambient occlusion), texture, material
- Add quality keywords: 8K, ultra-detailed, masterpiece, professional photography
- Add composition cues: depth of field, rule of thirds, leading lines
- Maintain the EXACT original intent and subject - do not change what the user wants
- Keep under 150 words
- Return ONLY the enhanced prompt text, no intro, no explanation, no quotes

Original: "${prompt}"`;

          // Note: Using @google/genai SDK format
          const result = await genAI.models.generateContent({
            model: enhancerModelId,
            contents: [{ role: "user", parts: [{ text: enhancementPrompt }] }],
            config: {
              thinkingConfig: buildMinimalThinkingConfig(enhancerModelId),
            },
          });

          const enhancedText = extractGeminiResponseText(result);

          if (enhancedText) {
            routeLogger.info(`[Enhancer] Enhanced prompt:`, enhancedText.trim());
            prompt = enhancedText.trim();
          }
        } catch (e: unknown) {
          routeLogger.error("Prompt Enhancement Failed, using original:", e);
          enhancerFailed = true;
        }
      }
      // -----------------------------

      // 3. Generate Image
      // Determine provider based on model override or default
      let providerName = "gemini-native"; // Default (Gemini Image Flash)
      const modelName = options?.model?.toLowerCase();

      // Auto-route to gemini-native when referenceImagePaths are provided
      if (validatedRefPaths.length > 0) {
        providerName = "gemini-native";
      } else if (
        modelName?.includes("gemini-3.1-flash-image") ||
        modelName?.includes("gemini-3-pro-image") ||
        modelName?.includes("imagen")
      ) {
        providerName = "gemini-native";
      } else if (
        modelName?.includes("flux") ||
        modelName?.includes("replicate") ||
        modelName?.includes("schnell")
      ) {
        providerName = "replicate";
      } else if (
        modelName?.includes("dall-e") ||
        modelName?.includes("gpt-image") ||
        modelName?.includes("gpt")
      ) {
        providerName = "openai";
      }

      const provider = ImageGenFactory.getProvider(providerName);

      // Download & verify temporary reference images from Storage if direct-uploaded
      const resolvedReferenceImages =
        validatedRefPaths.length > 0
          ? await downloadReferenceImagesFromStorage(getSupabaseAdmin(), validatedRefPaths)
          : undefined;

      // Type assertion to ensure model mapping doesn't lose data
      const providerOptions: ImageGenOptions = resolvedReferenceImages
        ? { ...(options as ImageGenOptions), resolvedReferenceImages }
        : (options as ImageGenOptions);
      const results = await provider.generate(prompt, providerOptions, apiKey);

      if (!results || results.length === 0) {
        throw new Error("No images generated");
      }

      const result = results[0]; // Handle first image for now
      let finalUrl = result.url;
      let storagePath = "";
      let mimeType = "image/png";
      let buffer: Buffer | null = null;
      let filename = "";

      // 4. Upload to Supabase
      const supabase = getSupabaseAdmin();
      const bucket = "attachments";

      if (result.url.startsWith("data:image")) {
        // Decode Base64
        const parts = result.url.split(",");
        const base64Data = parts[1];
        mimeType = parts[0].match(/:(.*?);/)?.[1] || "image/png";
        buffer = Buffer.from(base64Data, "base64");
      } else if (result.url.startsWith("http")) {
        // Fetch Remote URL (Gemini Temporary URL)
        // console.log("Fetching remote image:", result.url);
        const res = await fetch(result.url);
        if (!res.ok) throw new Error("Failed to fetch image from provider");
        const arrayBuffer = await res.arrayBuffer();
        buffer = Buffer.from(arrayBuffer);
        mimeType = res.headers.get("content-type") || "image/png";
      }

      if (buffer) {
        const ext = mimeType.split("/")[1] || "png";
        const uuid = crypto.randomUUID();
        filename = `gen-${Date.now()}.${ext}`;
        storagePath = `${userId}/${conversationId}/${uuid}-${filename}`;

        // Upload Logic
        const { error: uploadError } = await supabase.storage
          .from(bucket)
          .upload(storagePath, buffer, {
            contentType: mimeType,
            upsert: false,
          });

        if (uploadError) {
          routeLogger.error("Supabase Upload Error:", uploadError);
          throw new Error("Failed to upload image");
        }

        // Get Signed URL (10 years) to ensure access even if bucket is private
        // and prevent issues with public access policies.
        const { data: signedData, error: signedError } = await supabase.storage
          .from(bucket)
          .createSignedUrl(storagePath, 315360000); // 10 years in seconds

        if (signedError || !signedData?.signedUrl) {
          routeLogger.warn("Failed to create signed URL:", signedError);
          // Fallback to public URL if signing fails (though unlikely)
          const {
            data: { publicUrl },
          } = supabase.storage.from(bucket).getPublicUrl(storagePath);
          finalUrl = publicUrl;
        } else {
          finalUrl = signedData.signedUrl;
        }
      }

      // 5. Persist as Message (Critical for persistence)
      // We create a message of role 'assistant'
      const messageContent = `Generated Image: ${prompt}`;

      // Ensure model is always present in originalOptions
      const effectiveModel =
        options?.model ||
        (providerName === "gemini" || providerName === "gemini-native"
          ? "Gemini Image Flash"
          : providerName === "openai"
            ? "GPT Image 2"
            : providerName === "replicate"
              ? "Flux"
              : "Unknown");

      // Strip temp reference storage paths before persisting to PostgreSQL JSONB
      const safeOptions: NonNullable<typeof options> = options ?? {};
      const { referenceImagePaths: _referenceImagePaths, ...persistedOptions } = safeOptions;
      const referenceImageCount = validatedRefPaths.length;

      const savedOptions = {
        ...persistedOptions,
        model: effectiveModel,
        ...(referenceImageCount > 0 ? { referenceImageCount } : {}),
      };

      const messageMeta = {
        type: "image_gen",
        prompt: prompt, // This is the ENHANCED prompt (modified by enhancer if enabled)
        imageUrl: finalUrl, // Add imageUrl at top level for easy access
        originalOptions: savedOptions, // Now always includes model
        provider: providerName,
        // QW2: Store both original and enhanced prompts for transparency
        originalPrompt: options?.enhancer ? userOriginalPrompt : undefined,
        enhancedPrompt: options?.enhancer ? prompt : undefined,
        // P2-1: AI comment from interleaved text+image output
        aiComment: result.aiComment,
        // MT6: Token usage from provider
        usage: result.metadata?.usage as Record<string, unknown> | undefined,
        attachment: {
          url: finalUrl,
          storagePath: storagePath,
          mimeType: mimeType,
          filename: filename,
        },
        // Keep legacy metadata for backward compatibility if needed, but optional
        metadata: {
          imageUrl: finalUrl,
          prompt: prompt,
          originalOptions: savedOptions,
        },
      };

      routeLogger.info("[Image Gen] Saving message with metadata:", {
        prompt: messageMeta.prompt,
        imageUrl: messageMeta.imageUrl,
      });

      // Save Message using existing helper (clean up uploaded storage object on DB failure)
      let message;
      try {
        message = await saveMessage(
          userId,
          conversationId,
          "assistant",
          messageContent,
          messageMeta
        );
        if (!message) {
          throw new Error("Failed to save message");
        }
      } catch (saveErr: unknown) {
        if (storagePath) {
          await supabase.storage
            .from(bucket)
            .remove([storagePath])
            .catch((cleanupErr: unknown) => {
              routeLogger.warn(
                "Failed to cleanup orphan image after saveMessage failure:",
                cleanupErr
              );
            });
        }
        throw saveErr;
      }

      // 7. Return Success
      return success({
        message: message,
        imageUrl: finalUrl,
        enhancerFailed,
      });
    } catch (err) {
      try {
        await claim.rollback();
      } catch (rbErr) {
        routeLogger.warn("Rollback failed:", rbErr);
      }
      throw err;
    }
  } catch (err: unknown) {
    routeLogger.error("Image Gen Route Error:", err);
    if (err instanceof AppError) return errorFromAppError(err);

    // Surface safety/content-policy errors to user with specific message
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
