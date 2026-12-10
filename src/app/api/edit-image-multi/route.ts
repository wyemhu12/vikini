import { NextRequest } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/features/auth/auth";
import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { assertConversationOwner } from "@/lib/features/chat/conversations";
import {
  validateAndAuthorizeStoragePath,
  validateAndAuthorizeUserImagePath,
} from "@/lib/features/chat/storageValidation";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { getUserProfile } from "@/lib/core/limits";
import { ALLOWED_IMAGE_MIME_TYPES } from "@/lib/core/ssrfGuard.server";
import {
  ALL_ASPECT_RATIOS,
  evaluateImageStudioAccess,
  resolveDefaultStudioModel,
  type ActiveImageModelId,
} from "@/lib/features/image-gen/modelCapabilities";
import { runNb3ImageInteraction } from "@/lib/features/image-gen/nb3InteractionsService.server";
import {
  cleanupTempReferenceImages,
  detectImageMimeFromBytes,
  isTempStudioUploadPath,
  validateReferenceImagePaths,
} from "@/lib/features/image-gen/referenceImageStorage";
import { persistStudioOutputs } from "@/lib/features/image-gen/studioPersistence.server";
import type { ResolvedReferenceImage } from "@/lib/features/image-gen/core/types";
import {
  AppError,
  ForbiddenError,
  RateLimitError,
  UnauthorizedError,
  ValidationError,
} from "@/lib/utils/errors";
import { error, errorFromAppError, success } from "@/lib/utils/apiResponse";
import { ALLOWED_EDIT_IMAGE_MODELS, HTTP_STATUS } from "@/lib/utils/constants";
import { logger } from "@/lib/utils/logger";

const routeLogger = logger.withContext("edit-image-multi");
const MAX_BASE64_IMAGE_CHARS = 14_000_000;
const MAX_DECODED_IMAGE_BYTES = 10 * 1024 * 1024;
const DATA_IMAGE_URI_REGEX = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i;

const editTurnSchema = z.object({
  role: z.enum(["user", "model"]),
  text: z.string().optional(),
  storagePath: z.string().max(500).optional(),
  imageUrl: z.string().optional(),
  imageBase64: z
    .string()
    .max(MAX_BASE64_IMAGE_CHARS, "Image payload exceeds 10MB limit")
    .refine((val) => {
      if (!/^data:/i.test(val)) return true;
      const match = DATA_IMAGE_URI_REGEX.exec(val);
      return Boolean(match && ALLOWED_IMAGE_MIME_TYPES.has(match[1].toLowerCase()));
    }, "Unsupported or malformed data URI image format")
    .optional(),
  imageMimeType: z
    .string()
    .refine((val) => ALLOWED_IMAGE_MIME_TYPES.has(val.trim().toLowerCase()), "Unsupported MIME")
    .optional(),
  thoughtSignature: z.string().optional(),
});

const editImageMultiSchema = z.object({
  conversationId: z.string().uuid("Invalid conversation ID"),
  prompt: z.string().max(10000).optional(),
  editHistory: z.array(editTurnSchema).min(1).max(20).optional(),
  parentMessageId: z.string().uuid().optional(),
  previousInteractionId: z.string().min(1).max(256).optional(),
  baseImageStoragePath: z.string().min(1).max(512).optional(),
  maskStoragePath: z.string().min(1).max(512).optional(),
  batchSize: z.number().int().min(1).max(4).optional(),
  options: z
    .object({
      model: z.enum(ALLOWED_EDIT_IMAGE_MODELS).optional(),
      aspectRatio: z.enum(["auto", ...ALL_ASPECT_RATIOS]).optional(),
      resolution: z.enum(["0.5K", "1K", "2K", "4K", "8K"]).optional(),
      mimeType: z.enum(["image/png", "image/jpeg"]).optional(),
      background: z.enum(["auto", "transparent", "opaque"]).optional(),
      thinkingLevel: z.enum(["minimal", "medium", "high"]).optional(),
      searchTypes: z
        .array(z.enum(["web_search", "image_search"]))
        .max(2)
        .optional(),
      numberOfImages: z.number().int().min(1).max(4).optional(),
    })
    .optional(),
});

export const maxDuration = 300;

function decodeBase64Turn(turn: z.infer<typeof editTurnSchema>): ResolvedReferenceImage {
  const raw = turn.imageBase64 || "";
  const match = DATA_IMAGE_URI_REGEX.exec(raw);
  const buffer = Buffer.from(match ? match[2] : raw, "base64");
  if (buffer.byteLength <= 0 || buffer.byteLength > MAX_DECODED_IMAGE_BYTES) {
    throw new ValidationError("Decoded image exceeds 10MB limit or is empty");
  }
  const detectedMime = detectImageMimeFromBytes(buffer);
  if (!detectedMime) throw new ValidationError("Unsupported or spoofed image data");
  return { buffer, mimeType: detectedMime, sizeBytes: buffer.byteLength };
}

export async function POST(req: NextRequest) {
  const tempPathsToCleanup: string[] = [];
  let cleanupContext: { userId: string; conversationId: string } | null = null;

  try {
    const session = await auth();
    if (!session?.user?.id || !session?.user?.email) throw new UnauthorizedError();
    const userId = session.user.email.toLowerCase();

    const rl = await consumeRateLimit(`image-edit-multi:${userId}`);
    if (!rl.allowed) throw new RateLimitError("Too many image edit requests. Please wait.");

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      throw new ValidationError("Invalid JSON body");
    }

    const parsedResult = editImageMultiSchema.safeParse(rawBody);
    if (!parsedResult.success) {
      const firstIssue = parsedResult.error.issues[0];
      throw new ValidationError(`${firstIssue.path.join(".")}: ${firstIssue.message}`);
    }

    const parsed = parsedResult.data;
    const { conversationId, options } = parsed;
    const lastUserTurn = [...(parsed.editHistory ?? [])].reverse().find((t) => t.role === "user");
    const editPrompt = (parsed.prompt ?? lastUserTurn?.text ?? "").trim();
    if (!editPrompt) throw new ValidationError("Edit prompt is required");

    const supabase = getSupabaseAdmin();
    await assertConversationOwner(conversationId, userId);
    cleanupContext = { userId, conversationId };

    let validatedMaskPath: string | undefined;
    if (parsed.maskStoragePath) {
      if (!parsed.baseImageStoragePath) {
        throw new ValidationError(
          "baseImageStoragePath is required when maskStoragePath is provided"
        );
      }
      const [checkedMask] = validateReferenceImagePaths(
        [parsed.maskStoragePath],
        userId,
        conversationId
      );
      validatedMaskPath = checkedMask;
      tempPathsToCleanup.push(checkedMask);
    }

    let authorizedBasePath: string | undefined;
    if (parsed.baseImageStoragePath) {
      if (isTempStudioUploadPath(parsed.baseImageStoragePath, userId, conversationId)) {
        const [checkedTempBase] = validateReferenceImagePaths(
          [parsed.baseImageStoragePath],
          userId,
          conversationId
        );
        authorizedBasePath = checkedTempBase;
        tempPathsToCleanup.push(checkedTempBase);
      } else {
        authorizedBasePath = await validateAndAuthorizeUserImagePath(
          supabase,
          userId,
          parsed.baseImageStoragePath
        );
      }
    }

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
      parsed.batchSize ??
      (options?.numberOfImages && options.numberOfImages > 1 ? options.numberOfImages : 1);

    const access = evaluateImageStudioAccess(
      { rank, hasByokKey },
      {
        model: effectiveModel,
        mode: "edit_mask",
        resolution: options?.resolution,
        mimeType: options?.mimeType,
        background: options?.background,
        thinkingLevel: options?.thinkingLevel,
        useHardMask: Boolean(validatedMaskPath),
        searchTypes: options?.searchTypes,
        batchSize: effectiveBatchSize,
      }
    );
    if (!access.allowed) {
      throw access.httpStatus === 403
        ? new ForbiddenError(access.message)
        : new ValidationError(access.message);
    }

    let fallbackStoragePath = authorizedBasePath;
    let resolvedImages: ResolvedReferenceImage[] | undefined;
    if (!authorizedBasePath && parsed.editHistory?.length) {
      const latestTurnWithImage = [...parsed.editHistory]
        .reverse()
        .find((t) => t.storagePath || t.imageBase64);
      if (latestTurnWithImage?.storagePath) {
        await validateAndAuthorizeStoragePath(
          supabase,
          userId,
          conversationId,
          latestTurnWithImage.storagePath
        );
        fallbackStoragePath = latestTurnWithImage.storagePath;
      } else if (latestTurnWithImage?.imageBase64) {
        resolvedImages = [decodeBase64Turn(latestTurnWithImage)];
      }
    }

    const { parsed: interactionOut, sourceAssetInput } = await runNb3ImageInteraction({
      supabase,
      byokKey: hasByokKey ? trimmedByokKey : undefined,
      model: effectiveModel,
      mode: "edit_mask",
      prompt: editPrompt,
      aspectRatio: options?.aspectRatio,
      resolution: options?.resolution,
      mimeType: options?.mimeType,
      background: options?.background,
      thinkingLevel: options?.thinkingLevel,
      searchTypes: options?.searchTypes,
      previousInteractionId: validatedMaskPath ? undefined : parsed.previousInteractionId,
      fallbackSourceStoragePath: fallbackStoragePath,
      inputImagePaths:
        !validatedMaskPath && !parsed.previousInteractionId && fallbackStoragePath
          ? [fallbackStoragePath]
          : undefined,
      resolvedImages:
        !validatedMaskPath && !parsed.previousInteractionId ? resolvedImages : undefined,
      baseImageStoragePath: validatedMaskPath ? authorizedBasePath : undefined,
      maskImageStoragePath: validatedMaskPath,
      captureSourceAsset: Boolean(authorizedBasePath || validatedMaskPath),
    });

    const editDepth = Math.max(
      1,
      (parsed.editHistory?.filter((t) => t.role === "model").length ?? 0) + 1
    );
    const persisted = await persistStudioOutputs({
      supabase,
      userId,
      conversationId,
      mode: "edit_mask",
      prompt: editPrompt,
      model: effectiveModel,
      aspectRatio: options?.aspectRatio,
      resolution: options?.resolution,
      mimeType: options?.mimeType,
      background: options?.background,
      thinkingLevel: options?.thinkingLevel,
      parentMessageId: parsed.parentMessageId,
      editDepth,
      sourceAssetInput,
      parsed: interactionOut,
    });

    return success({
      message: persisted.messages[0],
      imageUrl: persisted.primaryUrl,
      storagePath: persisted.storagePath,
      interactionId: interactionOut.interactionId || undefined,
      imageMimeType: interactionOut.images[0]?.mimeType ?? "image/png",
    });
  } catch (err: unknown) {
    routeLogger.error("Multi-Turn Edit Error:", err);
    if (err instanceof AppError) return errorFromAppError(err);
    return error(err instanceof Error ? err.message : "Image editing failed", 500);
  } finally {
    if (tempPathsToCleanup.length > 0 && cleanupContext) {
      await cleanupTempReferenceImages(
        getSupabaseAdmin(),
        cleanupContext.userId,
        cleanupContext.conversationId,
        tempPathsToCleanup
      );
    }
  }
}
