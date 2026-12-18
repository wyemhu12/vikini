// /app/api/live/usage/route.ts
// Server-clock usage heartbeat and finalize endpoint (ignores any client-supplied deltaSeconds).

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

import { NextRequest } from "next/server";
import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { getUserLimits } from "@/lib/core/limits";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import {
  LiveUsageRequestSchema,
  parseBoundedJson,
  type LiveUsageResponseData,
} from "@/lib/features/live/liveTypes";
import {
  getDailyLiveUsage,
  getModeLimitMinutes,
  getUsedSecondsForMode,
} from "@/lib/features/live/liveQuota.server";
import { claimUsageAndSyncDb } from "@/lib/features/live/liveSessionLock.server";
import { AppError, ValidationError } from "@/lib/utils/errors";
import { error, errorFromAppError, rateLimitError, success } from "@/lib/utils/apiResponse";
import { logger } from "@/lib/utils/logger";

const usageRouteLogger = logger.withContext("LiveUsageAPI");
const MAX_USAGE_BODY_BYTES = 8 * 1024;

export async function POST(req: NextRequest) {
  try {
    const user = await requireApprovedUser();

    const rl = await consumeRateLimit(`live-usage:${user.userId}`, {
      limit: 60,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return rateLimitError("Too many usage updates", rl.retryAfterSeconds);
    }

    const rawBody = await req.text();
    const parsedJson = parseBoundedJson(rawBody, MAX_USAGE_BODY_BYTES);
    const parsed = LiveUsageRequestSchema.safeParse(parsedJson);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.issues[0]?.message || "Invalid usage request");
    }

    const { sessionId, mode, action } = parsed.data;
    const claim = await claimUsageAndSyncDb({
      userId: user.userId,
      sessionId,
      action,
    });

    if (claim.status === "mismatch") {
      throw new AppError("Live session is no longer active", 409, "LIVE_SESSION_MISMATCH");
    }

    const effectiveMode = claim.mode ?? mode;
    const [limits, usage] = await Promise.all([
      getUserLimits(user.userId),
      getDailyLiveUsage(user.userId),
    ]);

    const usedSecondsToday = getUsedSecondsForMode(usage, effectiveMode);
    const limitMinutes = getModeLimitMinutes(limits, effectiveMode);
    const limitSecondsToday =
      claim.isByok || limitMinutes === -1 ? null : Math.max(0, limitMinutes * 60);
    const remainingSecondsToday =
      limitSecondsToday === null ? null : Math.max(0, limitSecondsToday - usedSecondsToday);

    const payload: LiveUsageResponseData = {
      accountedDeltaSeconds: claim.claimedSeconds,
      usedSecondsToday,
      limitSecondsToday,
      remainingSecondsToday,
      shouldDisconnect: remainingSecondsToday !== null && remainingSecondsToday <= 0,
    };

    return success(payload);
  } catch (err: unknown) {
    if (err instanceof AppError) return errorFromAppError(err);
    usageRouteLogger.error("Live usage route error:", err);
    return error("Failed to record live usage", 500);
  }
}
