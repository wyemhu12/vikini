// /app/api/novelcrafter/workshop-chat/route.ts
// POST SSE streaming endpoint for Novelcrafter Workshop Chat multi-turn brainstorming.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

import { NextRequest } from "next/server";
import { formatRedactedError, redactAppError } from "@/lib/core/byokHelpers";
import { assertModelAllowedForUser, getUserLimits } from "@/lib/core/limits";
import { isGeminiProviderModel, isStrataLocalModel } from "@/lib/core/modelRegistry";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { getStrataAdmission } from "@/lib/core/strataQueue";
import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { resolveUserByokKey } from "@/lib/features/byok/byokVault.server";
import { isValidGenerationModel } from "@/lib/features/novelcrafter/modelGuards.server";
import { verifyNovelcrafterConversationOwnership } from "@/lib/features/novelcrafter/storyPersistence.server";
import { reserveNovelcrafterStreamQuota } from "@/lib/features/novelcrafter/streamQuotaGuard.server";
import { runWorkshopChatStream } from "@/lib/features/novelcrafter/workshopChat.server";
import { WorkshopChatRequestSchema } from "@/lib/features/novelcrafter/workshopChatPrompt";
import { error, errorFromAppError } from "@/lib/utils/apiResponse";
import { HTTP_STATUS } from "@/lib/utils/constants";
import { AppError, RateLimitError, ValidationError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";

const routeLogger = logger.withContext("/api/novelcrafter/workshop-chat");

const MAX_WORKSHOP_PAYLOAD_BYTES = 2 * 1024 * 1024; // 2 MiB hard guard

export async function POST(req: NextRequest) {
  try {
    const { userId } = await requireApprovedUser();

    const rl = await consumeRateLimit(`novelcrafter-workshop-chat:${userId}`);
    if (!rl.allowed) {
      throw new RateLimitError("Too many workshop chat requests", rl.retryAfterSeconds);
    }

    const rawBody = await req.text();
    const byteLength = new TextEncoder().encode(rawBody).byteLength;
    if (byteLength > MAX_WORKSHOP_PAYLOAD_BYTES) {
      throw new AppError(
        "Workshop chat payload exceeds 2MB limit",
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

    const validated = WorkshopChatRequestSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new ValidationError(
        validated.error.issues[0]?.message || "Invalid workshop chat request"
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
      const stream = runWorkshopChatStream({
        userId,
        request: payload,
        signal: req.signal,
        geminiApiKey: geminiByokKey ?? undefined,
        onFirstModelOutput: quotaReservation?.onFirstModelOutput,
        onStreamComplete: quotaReservation?.releaseReservation,
      });

      return new Response(stream, {
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
          "X-Accel-Buffering": "no",
        },
      });
    } catch (streamInitErr: unknown) {
      await quotaReservation?.releaseReservation();
      throw streamInitErr;
    }
  } catch (err: unknown) {
    routeLogger.error("POST /api/novelcrafter/workshop-chat failed:", formatRedactedError(err));
    if (err instanceof AppError) {
      return errorFromAppError(redactAppError(err));
    }
    return error(
      "Failed to start workshop chat stream",
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      "INTERNAL_ERROR"
    );
  }
}
