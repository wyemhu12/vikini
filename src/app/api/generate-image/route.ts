import { NextRequest } from "next/server";
import { auth } from "@/lib/features/auth/auth";
import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { assertConversationOwner } from "@/lib/features/chat/conversations";
import { validateAndAuthorizeUserImagePath } from "@/lib/features/chat/storageValidation";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import {
  APPROVED_RANKS,
  getRankConfig,
  getUserProfile,
  resolveRankImageBatchLimits,
} from "@/lib/core/limits";
import { formatRedactedError, redactAppError } from "@/lib/core/byokHelpers";
import { resolveUserByokKey } from "@/lib/features/byok/byokVault.server";
import { tryClaimBatchGenSlot } from "@/lib/core/batchGenQuota";
import {
  generateRequestSchema,
  runPromptEnhancer,
} from "@/lib/features/image-gen/generateImageValidation.server";
import {
  OPENUNCENSORED_IMAGE_MAX_PROMPT_CHARS,
  isOpenUncensoredImageModel,
  isUncensoredImageModel,
  isVeniceImageModel,
  resolveDefaultStudioModel,
  type ActiveImageModelId,
  type StudioMode,
} from "@/lib/features/image-gen/modelCapabilities";
import { runOpenUncensoredImageGeneration } from "@/lib/features/image-gen/openUncensoredImageService.server";
import { runVeniceImageGeneration } from "@/lib/features/image-gen/veniceImageService.server";
import { evaluateImageStudioAccess } from "@/lib/features/image-gen/studioAccessPolicy";
import { runNb3ImageInteraction } from "@/lib/features/image-gen/nb3InteractionsService.server";
import * as RefStorage from "@/lib/features/image-gen/referenceImageStorage";
import {
  persistStudioOutputs,
  runAndPersistStudioBatch,
  type PersistedStudioOutput,
} from "@/lib/features/image-gen/studioPersistence.server";
import { getStyleInstruction } from "@/lib/features/image-gen/stylePrompts";
import {
  UnauthorizedError,
  ValidationError,
  ForbiddenError,
  RateLimitError,
  AppError,
} from "@/lib/utils/errors";
import { success, errorFromAppError, error } from "@/lib/utils/apiResponse";
import { HTTP_STATUS } from "@/lib/utils/constants";
import { logger } from "@/lib/utils/logger";

export const maxDuration = 300;

const routeLogger = logger.withContext("generate-image");

export async function POST(req: NextRequest) {
  const tempPathsToCleanup: string[] = [];
  let cleanupContext: { userId: string; conversationId: string } | null = null;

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
      markupStoragePath,
      options,
      batchSize,
    } = parsedResult.data;
    await assertConversationOwner(conversationId, userId);
    cleanupContext = { userId, conversationId };
    const isVisualMarkup = mode === "layers" && options?.layersPreset === "visual_markup_cutout";
    let validatedRefPaths: string[] = [];
    if (options?.referenceImagePaths?.length) {
      validatedRefPaths = RefStorage.validateReferenceImagePaths(
        options.referenceImagePaths,
        userId,
        conversationId,
        ["reference"]
      );
      tempPathsToCleanup.push(...validatedRefPaths);
    }
    let validatedMarkupPath: string | undefined;
    if (markupStoragePath) {
      const [checkedMarkup] = RefStorage.validateReferenceImagePaths(
        [markupStoragePath],
        userId,
        conversationId,
        ["markup"]
      );
      validatedMarkupPath = checkedMarkup;
      tempPathsToCleanup.push(checkedMarkup);
    }

    const supabase = getSupabaseAdmin();
    let authorizedSourcePath: string | null = null;
    if (sourceStoragePath) {
      if (RefStorage.isTempStudioUploadPath(sourceStoragePath, userId, conversationId)) {
        const [checkedTempBase] = RefStorage.validateReferenceImagePaths(
          [sourceStoragePath],
          userId,
          conversationId,
          ["base_image"]
        );
        authorizedSourcePath = checkedTempBase;
        tempPathsToCleanup.push(checkedTempBase);
      } else {
        authorizedSourcePath = await validateAndAuthorizeUserImagePath(
          supabase,
          userId,
          sourceStoragePath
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
    if (profile.is_blocked) {
      throw new AppError("User is blocked", 403, "USER_BLOCKED");
    }
    if (!APPROVED_RANKS.has(profile.rank)) {
      throw new AppError("Access pending approval", 403, "ACCESS_PENDING");
    }
    const rank = profile.rank as "basic" | "pro" | "admin";
    const byokKey = await resolveUserByokKey(userId);
    const hasByokKey = byokKey !== null;
    const effectiveModel: ActiveImageModelId =
      options?.model ?? resolveDefaultStudioModel({ rank, hasByokKey });
    const effectiveBatchSize =
      batchSize ??
      (options?.numberOfImages && options.numberOfImages > 1 ? options.numberOfImages : 1);

    const isOpenUncensored = isOpenUncensoredImageModel(effectiveModel);
    const isVenice = isVeniceImageModel(effectiveModel);
    const isUncensored = isUncensoredImageModel(effectiveModel);
    const totalReferenceCount =
      (authorizedSourcePath ? 1 : 0) + validatedRefPaths.length + (validatedMarkupPath ? 1 : 0);

    const access = evaluateImageStudioAccess(
      { rank, hasByokKey },
      {
        model: effectiveModel,
        mode: mode as StudioMode,
        aspectRatio: options?.aspectRatio,
        customDimensions: options?.customDimensions,
        resolution: options?.resolution,
        mimeType: options?.mimeType,
        background: options?.background,
        thinkingLevel: options?.thinkingLevel,
        searchTypes: options?.searchTypes,
        batchSize: effectiveBatchSize,
        referenceImageCount: totalReferenceCount,
      }
    );
    if (!access.allowed) {
      throw access.httpStatus === 403
        ? new ForbiddenError(access.message)
        : new ValidationError(access.message);
    }
    if (isUncensored && initialPrompt.trim().length > OPENUNCENSORED_IMAGE_MAX_PROMPT_CHARS) {
      throw new ValidationError(
        `Prompt exceeds ${OPENUNCENSORED_IMAGE_MAX_PROMPT_CHARS} characters limit for uncensored image models`
      );
    }
    const batchCfg =
      effectiveBatchSize > 1 ? resolveRankImageBatchLimits(await getRankConfig(rank)) : undefined;
    if (batchCfg && effectiveBatchSize > batchCfg.maxBatchSize) {
      throw new AppError("Batch size exceeds rank limit", 403, "BATCH_SIZE_EXCEEDS_RANK");
    }
    let claim: { claimed: boolean; rollback: () => Promise<void> } = {
      claimed: true,
      rollback: async () => {},
    };
    const usesGeminiByokForGeneration = hasByokKey && !isUncensored;
    if (!usesGeminiByokForGeneration && effectiveBatchSize > 1) {
      const claimRes = await tryClaimBatchGenSlot(userId, rank, effectiveBatchSize, batchCfg);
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
        const enhanced = await runPromptEnhancer(
          initialPrompt,
          options?.enhancerModel,
          userId,
          byokKey ?? undefined
        );
        finalPrompt = enhanced.prompt;
        enhancerFailed = enhanced.failed;
      }

      let styleInstruction: string | undefined;
      if (mode === "create" && options?.style && options.style !== "none") {
        styleInstruction = getStyleInstruction(options.style)?.instruction;
        if (!styleInstruction) finalPrompt = `${finalPrompt}. Style: ${options.style}`;
      }

      const commonOpts = {
        aspectRatio: options?.aspectRatio,
        customDimensions: options?.customDimensions,
        resolution: options?.resolution,
        mimeType: options?.mimeType,
        background: options?.background,
        thinkingLevel: options?.thinkingLevel,
        perceptionType: options?.perceptionType,
      };
      const allInputPaths = [
        ...(authorizedSourcePath ? [authorizedSourcePath] : []),
        ...(isVisualMarkup ? [] : validatedRefPaths),
      ];
      let batchResult: {
        messages: PersistedStudioOutput["messages"];
        primaryUrl: string;
        partialFailures: number;
      };
      if (isOpenUncensored || isVenice) {
        const providerResult = isVenice
          ? await runVeniceImageGeneration({
              model: effectiveModel,
              prompt: finalPrompt,
              styleInstruction,
              aspectRatio: options?.aspectRatio,
              batchSize: effectiveBatchSize,
              signal: req.signal,
            })
          : await runOpenUncensoredImageGeneration({
              model: effectiveModel as Exclude<typeof effectiveModel, "lustify-v8">,
              prompt: finalPrompt,
              styleInstruction,
              aspectRatio: options?.aspectRatio,
              batchSize: effectiveBatchSize,
              signal: req.signal,
            });
        const settled = await Promise.allSettled(
          providerResult.images.map((img) =>
            persistStudioOutputs({
              supabase,
              userId,
              conversationId,
              mode,
              prompt: finalPrompt,
              originalPrompt: shouldEnhance ? initialPrompt : undefined,
              enhancedPrompt: shouldEnhance ? finalPrompt : undefined,
              model: effectiveModel,
              style: options?.style,
              enhancer: options?.enhancer,
              referenceImageCount: 0,
              parsed: { interactionId: "", images: [img] },
              ...commonOpts,
            })
          )
        );
        const fulfilled = settled.filter(
          (r): r is PromiseFulfilledResult<PersistedStudioOutput> => r.status === "fulfilled"
        );
        if (fulfilled.length === 0) {
          const firstRejected = settled.find(
            (r): r is PromiseRejectedResult => r.status === "rejected"
          );
          throw firstRejected ? firstRejected.reason : new Error("Image generation failed");
        }
        batchResult = {
          messages: fulfilled.flatMap((r) => r.value.messages),
          primaryUrl: fulfilled[0].value.primaryUrl,
          partialFailures: Math.max(0, effectiveBatchSize - fulfilled.length),
        };
      } else {
        batchResult = await runAndPersistStudioBatch({
          batchSize: effectiveBatchSize,
          runSingle: async () => {
            const { parsed, sourceAssetInput } = await runNb3ImageInteraction({
              supabase,
              byokKey: byokKey ?? undefined,
              model: effectiveModel,
              mode,
              prompt: finalPrompt,
              systemInstruction: styleInstruction,
              searchTypes: options?.searchTypes,
              layersPreset: options?.layersPreset,
              targetLayerCount: options?.targetLayerCount,
              inputImagePaths: allInputPaths,
              markupImageStoragePath: validatedMarkupPath,
              captureSourceAsset: mode === "layers" || mode === "perception",
              signal: req.signal,
              ...commonOpts,
            });
            return persistStudioOutputs({
              supabase,
              userId,
              conversationId,
              mode,
              prompt: finalPrompt,
              originalPrompt: shouldEnhance ? initialPrompt : undefined,
              enhancedPrompt: shouldEnhance ? finalPrompt : undefined,
              model: effectiveModel,
              style: options?.style,
              enhancer: options?.enhancer,
              referenceImageCount: allInputPaths.length,
              sourceAssetInput,
              parsed,
              ...commonOpts,
            });
          },
        });
      }

      return success({
        message: batchResult.messages[0],
        messages: batchResult.messages,
        imageUrl: batchResult.primaryUrl,
        enhancerFailed,
        ...(batchResult.partialFailures > 0
          ? { partialFailures: batchResult.partialFailures }
          : {}),
      });
    } catch (err: unknown) {
      await claim.rollback().catch((rbErr: unknown) => routeLogger.warn("Rollback failed:", rbErr));
      throw err;
    }
  } catch (err: unknown) {
    const safeMsg = formatRedactedError(err);
    routeLogger.error(`Image Gen Route Error: ${safeMsg}`);
    if (err instanceof AppError) return errorFromAppError(redactAppError(err));
    if (/blocked by (?:safety|Gemini)|content policy/i.test(safeMsg)) return error(safeMsg, 422);
    return error("Image generation failed", 500);
  } finally {
    if (tempPathsToCleanup.length > 0 && cleanupContext) {
      await RefStorage.cleanupTempReferenceImages(
        getSupabaseAdmin(),
        cleanupContext.userId,
        cleanupContext.conversationId,
        tempPathsToCleanup
      );
    }
  }
}
