import { NextRequest } from "next/server";
import { auth } from "@/lib/features/auth/auth";
import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { assertConversationOwner } from "@/lib/features/chat/conversations";
import {
  validateAndAuthorizeStoragePath,
  validateAndAuthorizeUserImagePath,
} from "@/lib/features/chat/storageValidation";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { getUserProfile } from "@/lib/core/limits";
import type { ResolvedReferenceImage } from "@/lib/features/image-gen/core/types";
import {
  decodeBase64Turn,
  editImageMultiSchema,
  resolveParentEditDepth,
} from "@/lib/features/image-gen/editImageValidation.server";
import {
  resolveDefaultStudioModel,
  type ActiveImageModelId,
} from "@/lib/features/image-gen/modelCapabilities";
import { evaluateImageStudioAccess } from "@/lib/features/image-gen/studioAccessPolicy";
import { formatRedactedError, redactAppError } from "@/lib/core/byokHelpers";
import { resolveUserByokKey } from "@/lib/features/byok/byokVault.server";
import { runNb3ImageInteraction } from "@/lib/features/image-gen/nb3InteractionsService.server";
import {
  cleanupTempReferenceImages,
  isTempStudioUploadPath,
  MAX_STUDIO_REF_IMAGE_COUNT,
  validateReferenceImagePaths,
} from "@/lib/features/image-gen/referenceImageStorage";
import { persistStudioOutputs } from "@/lib/features/image-gen/studioPersistence.server";
import {
  AppError,
  ForbiddenError,
  RateLimitError,
  UnauthorizedError,
  ValidationError,
} from "@/lib/utils/errors";
import { error, errorFromAppError, success } from "@/lib/utils/apiResponse";
import { HTTP_STATUS } from "@/lib/utils/constants";
import { logger } from "@/lib/utils/logger";

export const maxDuration = 300;

const routeLogger = logger.withContext("edit-image-multi");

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
    const lastUserTurn = (parsed.editHistory ?? []).findLast((t) => t.role === "user");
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
        conversationId,
        ["mask"]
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
          conversationId,
          ["base_image"]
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

    let validatedRefPaths: string[] = [];
    if (options?.referenceImagePaths?.length) {
      validatedRefPaths = validateReferenceImagePaths(
        options.referenceImagePaths,
        userId,
        conversationId,
        ["reference"]
      );
      tempPathsToCleanup.push(...validatedRefPaths);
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
    const byokKey = await resolveUserByokKey(userId);
    const hasByokKey = byokKey !== null;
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
        aspectRatio: options?.aspectRatio,
        customDimensions: options?.customDimensions,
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
      const latestTurnWithImage = parsed.editHistory.findLast(
        (t) => t.storagePath || t.imageBase64
      );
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

    const dedupedAdditionalRefs = fallbackStoragePath
      ? validatedRefPaths.filter((p) => p !== fallbackStoragePath)
      : validatedRefPaths;

    const totalNonMaskInputs =
      (fallbackStoragePath ? 1 : 0) + (validatedMaskPath ? 1 : 0) + dedupedAdditionalRefs.length;
    if (totalNonMaskInputs > MAX_STUDIO_REF_IMAGE_COUNT) {
      throw new ValidationError(`Maximum ${MAX_STUDIO_REF_IMAGE_COUNT} input items allowed`);
    }

    const inputImagePaths = validatedMaskPath
      ? dedupedAdditionalRefs.length > 0
        ? dedupedAdditionalRefs
        : undefined
      : parsed.previousInteractionId
        ? dedupedAdditionalRefs.length > 0
          ? dedupedAdditionalRefs
          : undefined
        : [...(fallbackStoragePath ? [fallbackStoragePath] : []), ...dedupedAdditionalRefs].filter(
            Boolean
          );

    const editDepth = await resolveParentEditDepth(
      supabase,
      conversationId,
      parsed.parentMessageId,
      parsed.editHistory
    );

    const { parsed: interactionOut, sourceAssetInput } = await runNb3ImageInteraction({
      supabase,
      byokKey: byokKey ?? undefined,
      model: effectiveModel,
      mode: "edit_mask",
      prompt: editPrompt,
      aspectRatio: options?.aspectRatio,
      customDimensions: options?.customDimensions,
      resolution: options?.resolution,
      mimeType: options?.mimeType,
      background: options?.background,
      thinkingLevel: options?.thinkingLevel,
      searchTypes: options?.searchTypes,
      previousInteractionId: validatedMaskPath ? undefined : parsed.previousInteractionId,
      fallbackSourceStoragePath: fallbackStoragePath,
      inputImagePaths: inputImagePaths && inputImagePaths.length > 0 ? inputImagePaths : undefined,
      resolvedImages:
        !validatedMaskPath && !parsed.previousInteractionId ? resolvedImages : undefined,
      baseImageStoragePath: validatedMaskPath ? authorizedBasePath : undefined,
      maskImageStoragePath: validatedMaskPath,
      captureSourceAsset: Boolean(authorizedBasePath || validatedMaskPath),
      signal: req.signal,
    });

    const persisted = await persistStudioOutputs({
      supabase,
      userId,
      conversationId,
      mode: "edit_mask",
      prompt: editPrompt,
      model: effectiveModel,
      aspectRatio: options?.aspectRatio,
      customDimensions: options?.customDimensions,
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
    routeLogger.error(`Multi-Turn Edit Error: ${formatRedactedError(err)}`);
    if (err instanceof AppError) return errorFromAppError(redactAppError(err));
    return error("Image editing failed", 500);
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
