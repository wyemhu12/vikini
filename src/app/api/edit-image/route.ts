import { NextRequest } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/features/auth/auth";
import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { assertConversationOwner } from "@/lib/features/chat/conversations";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { getUserProfile } from "@/lib/core/limits";
import { fetchSafeImage, ALLOWED_IMAGE_MIME_TYPES } from "@/lib/core/ssrfGuard.server";
import {
  ALL_ASPECT_RATIOS,
  resolveDefaultStudioModel,
  type ActiveImageModelId,
} from "@/lib/features/image-gen/modelCapabilities";
import { evaluateImageStudioAccess } from "@/lib/features/image-gen/studioAccessPolicy";
import { formatRedactedError, redactAppError } from "@/lib/core/byokHelpers";
import { resolveUserByokKey } from "@/lib/features/byok/byokVault.server";
import { runNb3ImageInteraction } from "@/lib/features/image-gen/nb3InteractionsService.server";
import { persistStudioOutputs } from "@/lib/features/image-gen/studioPersistence.server";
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

const editImageOptionsSchema = z.object({
  model: z.enum(ALLOWED_EDIT_IMAGE_MODELS).optional(),
  aspectRatio: z.enum(["auto", ...ALL_ASPECT_RATIOS]).optional(),
});

// 300s matches DEFAULT_INTERACTIONS_TIMEOUT_MS for Nano Banana Interactions API.
export const maxDuration = 300;

const routeLogger = logger.withContext("edit-image");

const editImageRequestSchema = z.object({
  sourceImageUrl: z.string().url("Invalid source image URL"),
  editPrompt: z.string().min(1, "Edit prompt is required").max(2000, "Edit prompt too long"),
  conversationId: z.string().uuid("Invalid conversation ID"),
  options: editImageOptionsSchema.optional(),
});

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id || !session?.user?.email) {
      throw new UnauthorizedError();
    }
    const userId = session.user.email.toLowerCase();

    const rl = await consumeRateLimit(`image-edit:${userId}`);
    if (!rl.allowed) {
      throw new RateLimitError("Too many image edit requests. Please wait.");
    }

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      throw new ValidationError("Invalid JSON body");
    }

    const parsedResult = editImageRequestSchema.safeParse(rawBody);
    if (!parsedResult.success) {
      const firstIssue = parsedResult.error.issues[0];
      throw new ValidationError(`${firstIssue.path.join(".")}: ${firstIssue.message}`);
    }

    const { sourceImageUrl, editPrompt, conversationId, options } = parsedResult.data;
    const supabase = getSupabaseAdmin();

    await assertConversationOwner(conversationId, userId);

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
    const byokKey = await resolveUserByokKey(userId);
    const hasByokKey = byokKey !== null;
    const effectiveModel: ActiveImageModelId =
      options?.model ?? resolveDefaultStudioModel({ rank, hasByokKey });

    const access = evaluateImageStudioAccess(
      { rank, hasByokKey },
      { model: effectiveModel, mode: "edit_mask" }
    );
    if (!access.allowed) {
      throw access.httpStatus === 403
        ? new ForbiddenError(access.message)
        : new ValidationError(access.message);
    }

    let imageBuffer: Buffer;
    let sourceMimeType: string;

    if (/^data:/i.test(sourceImageUrl)) {
      const match = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i.exec(sourceImageUrl);
      if (!match || !ALLOWED_IMAGE_MIME_TYPES.has(match[1].toLowerCase())) {
        throw new ValidationError("Unsupported or malformed data URI image format");
      }
      const rawBase64 = match[2];
      if (rawBase64.length > 14_000_000) {
        throw new ValidationError("Image exceeds 10MB limit");
      }
      imageBuffer = Buffer.from(rawBase64, "base64");
      if (imageBuffer.byteLength > 10 * 1024 * 1024) {
        throw new ValidationError("Image exceeds 10MB limit");
      }
      sourceMimeType = match[1].toLowerCase();
    } else {
      const safeImage = await fetchSafeImage(sourceImageUrl);
      imageBuffer = safeImage.buffer;
      sourceMimeType = safeImage.mimeType;
    }

    const { parsed: interactionOut } = await runNb3ImageInteraction({
      byokKey: byokKey ?? undefined,
      model: effectiveModel,
      mode: "edit_mask",
      prompt: editPrompt,
      aspectRatio: options?.aspectRatio,
      resolvedImages: [
        {
          buffer: imageBuffer,
          mimeType: sourceMimeType,
          sizeBytes: imageBuffer.byteLength,
        },
      ],
    });

    const persisted = await persistStudioOutputs({
      supabase,
      userId,
      conversationId,
      mode: "edit_mask",
      prompt: editPrompt,
      model: effectiveModel,
      aspectRatio: options?.aspectRatio,
      parsed: interactionOut,
    });

    return success({
      message: persisted.messages[0],
      imageUrl: persisted.primaryUrl,
    });
  } catch (err: unknown) {
    routeLogger.error(`Image Edit Route Error: ${formatRedactedError(err)}`);
    if (err instanceof AppError) return errorFromAppError(redactAppError(err));
    return error("Image editing failed", 500);
  }
}
