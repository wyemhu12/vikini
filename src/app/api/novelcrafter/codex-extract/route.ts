// /app/api/novelcrafter/codex-extract/route.ts
// POST endpoint for AI-assisted Auto-Extract Codex proposals from Novelcrafter manuscript chapters.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

import { NextRequest } from "next/server";
import { formatRedactedError, redactAppError } from "@/lib/core/byokHelpers";
import { assertModelAllowedForUser, getUserLimits } from "@/lib/core/limits";
import { isGeminiProviderModel, isStrataLocalModel } from "@/lib/core/modelRegistry";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { getStrataAdmission } from "@/lib/core/strataQueue";
import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { resolveUserByokKey } from "@/lib/features/byok/byokVault.server";
import { CodexExtractRequestSchema } from "@/lib/features/novelcrafter/codexExtract";
import { runCodexAutoExtract } from "@/lib/features/novelcrafter/codexExtract.server";
import { isValidGenerationModel } from "@/lib/features/novelcrafter/modelGuards.server";
import { verifyNovelcrafterConversationOwnership } from "@/lib/features/novelcrafter/storyPersistence.server";
import { reserveNovelcrafterStreamQuota } from "@/lib/features/novelcrafter/streamQuotaGuard.server";
import { error, errorFromAppError, success } from "@/lib/utils/apiResponse";
import { HTTP_STATUS } from "@/lib/utils/constants";
import { AppError, RateLimitError, ValidationError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";

const routeLogger = logger.withContext("/api/novelcrafter/codex-extract");

const MAX_EXTRACT_PAYLOAD_BYTES = 2 * 1024 * 1024; // 2 MiB hard guard

export async function POST(req: NextRequest) {
  try {
    const { userId } = await requireApprovedUser();

    const rl = await consumeRateLimit(`novelcrafter-codex-extract:${userId}`);
    if (!rl.allowed) {
      throw new RateLimitError("Too many codex extract requests", rl.retryAfterSeconds);
    }

    const rawBody = await req.text();
    const byteLength = new TextEncoder().encode(rawBody).byteLength;
    if (byteLength > MAX_EXTRACT_PAYLOAD_BYTES) {
      throw new AppError(
        "Codex extract payload exceeds 2MB limit",
        HTTP_STATUS.PAYLOAD_TOO_LARGE,
        "PAYLOAD_TOO_LARGE"
      );
    }

    let parsedJson: unknown;
    try {
      parsedJson = rawBody ? JSON.parse(rawBody) : {};
    } catch {
      throw new ValidationError("Invalid JSON body");
    }

    const validated = CodexExtractRequestSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new ValidationError(
        validated.error.issues[0]?.message || "Invalid codex extract request"
      );
    }

    const payload = validated.data;

    if (!isValidGenerationModel(payload.model)) {
      throw new ValidationError(`Invalid generation model: ${payload.model}`);
    }

    const userLimits = await getUserLimits(userId);
    await assertModelAllowedForUser(userId, payload.model, userLimits);
    await verifyNovelcrafterConversationOwnership(userId, payload.conversationId);

    if (isStrataLocalModel(payload.model)) {
      const admission = getStrataAdmission();
      if (!admission.ok) {
        throw new AppError(admission.message, admission.status, admission.code);
      }
    }

    const isGeminiTarget = isGeminiProviderModel(payload.model);
    const geminiByokKey = isGeminiTarget ? await resolveUserByokKey(userId) : null;
    const usesGeminiByok = isGeminiTarget && geminiByokKey !== null;

    const quotaReservation = usesGeminiByok
      ? null
      : await reserveNovelcrafterStreamQuota(userId, userLimits);
    if (quotaReservation && !quotaReservation.allowed) {
      throw new AppError(
        `Daily message limit reached (${quotaReservation.count}/${quotaReservation.limit})`,
        HTTP_STATUS.RATE_LIMIT_EXCEEDED,
        "DAILY_LIMIT_EXCEEDED"
      );
    }

    try {
      const result = await runCodexAutoExtract(
        payload,
        req.signal,
        geminiByokKey ? { geminiApiKey: geminiByokKey } : undefined
      );
      if (result.analyzedChars > 0) {
        quotaReservation?.onFirstModelOutput();
      }
      return success(result);
    } finally {
      await quotaReservation?.releaseReservation();
    }
  } catch (err: unknown) {
    if (err instanceof AppError) {
      return errorFromAppError(redactAppError(err));
    }
    routeLogger.error("POST /api/novelcrafter/codex-extract failed:", formatRedactedError(err));
    return error(
      "Failed to extract Codex entries",
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      "INTERNAL_ERROR"
    );
  }
}
