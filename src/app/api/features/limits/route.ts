// /app/api/features/limits/route.ts
// Dynamic rank limits, allowed models, and today's Live usage for the Features Hub (/features?tab=limits).

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { consumeRateLimit, rateLimitHeaders } from "@/lib/core/rateLimit";
import { getAllRankConfigs, getDailyMessageCount } from "@/lib/core/limits";
import { getDailyLiveUsage } from "@/lib/features/live/liveQuota.server";
import { resolveUsageWithPendingDisplayEstimate } from "@/lib/features/live/liveSessionLock.server";
import { getUserByokStatus } from "@/lib/features/byok/byokVault.server";
import { buildDynamicLimitsResponse } from "@/lib/features/hub/limitsPresenter";
import { AppError } from "@/lib/utils/errors";
import { error, errorFromAppError, rateLimitError, success } from "@/lib/utils/apiResponse";
import { logger } from "@/lib/utils/logger";

const limitsHubLogger = logger.withContext("FeaturesLimitsAPI");

export async function GET() {
  try {
    const user = await requireApprovedUser();

    const rl = await consumeRateLimit(`features-limits:${user.userId}`, {
      limit: 60,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return rateLimitError("Too many requests", rl.retryAfterSeconds);
    }

    const [rankConfigs, dailyMessagesUsed, liveUsageToday, byokStatus] = await Promise.all([
      getAllRankConfigs({ bypassCache: true }),
      getDailyMessageCount(user.userId),
      resolveUsageWithPendingDisplayEstimate(user.userId, () => getDailyLiveUsage(user.userId)),
      getUserByokStatus(user.userId),
    ]);

    const payload = buildDynamicLimitsResponse({
      userRank: user.rank,
      dailyMessagesUsed,
      hasByok: byokStatus.configured,
      liveUsageToday,
      rankConfigs,
    });

    const res = success(payload);
    for (const [k, v] of Object.entries(rateLimitHeaders(rl))) {
      res.headers.set(k, v);
    }
    return res;
  } catch (err: unknown) {
    if (err instanceof AppError) return errorFromAppError(err);
    limitsHubLogger.error("Failed to load dynamic features limits:", err);
    return error("Failed to load rank limits", 500);
  }
}
