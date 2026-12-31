// /app/api/chat-stream/route.ts
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Maximum allowed duration on Vercel Pro (800s = 13m20s).
// Self-hosted Node.js deployments enforce TIMEOUT_CONFIG.ARGON (900,000ms = 15m).
export const maxDuration = 800;

import { NextRequest } from "next/server";
import { auth } from "@/lib/features/auth/auth";
import { safeParseCanonicalUserId } from "@/lib/core/brandedTypes";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { getUserLimits, tryConsumeDailyMessageQuota } from "@/lib/core/limits";
import { runWithRequestContext } from "@/lib/core/requestContext.server";
import { logger } from "@/lib/utils/logger";
import { AppError } from "@/lib/utils/errors";
import { errorFromAppError, rateLimitError, error } from "@/lib/utils/apiResponse";
import { HTTP_STATUS } from "@/lib/utils/constants";

import { handleChatStreamCore } from "@/app/api/chat-stream/chatStreamCore";
import { createChatQuotaCommitGuard } from "@/app/api/chat-stream/chatStreamQuotaLifecycle";
import { getMaxChatStreamPayloadSize } from "@/app/api/chat-stream/chatStreamHelpers";
import { createPerformanceMonitor } from "@/lib/utils/performance";

const routeLogger = logger.withContext("POST /api/chat-stream");

export async function POST(req: NextRequest) {
  return runWithRequestContext(req, async () => {
    const requestStartedAtMs = Date.now();
    const perfMonitor = createPerformanceMonitor("/api/chat-stream", "POST");

    // SECURITY: Check content length to prevent large payload attacks
    const contentLength = Number(req.headers.get("content-length") || 0);
    const MAX_PAYLOAD_SIZE = getMaxChatStreamPayloadSize();
    if (contentLength > MAX_PAYLOAD_SIZE) {
      routeLogger.warn(`Payload too large: ${contentLength} bytes`);
      perfMonitor.end(HTTP_STATUS.BAD_REQUEST);
      return error("Payload too large", HTTP_STATUS.BAD_REQUEST, "PAYLOAD_TOO_LARGE");
    }

    try {
      const session = await auth();
      const parsedUserId = safeParseCanonicalUserId(session?.user?.email);
      if (!parsedUserId.success) {
        routeLogger.warn("Unauthorized request - no valid session email");
        perfMonitor.end(HTTP_STATUS.UNAUTHORIZED);
        return error("Unauthorized", HTTP_STATUS.UNAUTHORIZED, "UNAUTHORIZED");
      }

      const userId = parsedUserId.data;
      routeLogger.debug("Processing request for user:", userId);
      perfMonitor.userId = userId;

      // Load limits and block not-whitelisted users before consuming rate limit or DB quota
      const userLimits = await getUserLimits(userId);
      if (userLimits.rank === "not_whitelisted") {
        routeLogger.warn(`Access denied - user pending approval: ${userId}`);
        perfMonitor.end(403, { pendingApproval: true });
        return error("Access Pending Approval", 403, "ACCESS_PENDING", {
          message:
            "Your account is pending admin approval. Please wait for an administrator to grant you access.",
          rank: "not_whitelisted",
        });
      }

      const rl = await consumeRateLimit(`chat-stream:${userId}`);
      if (!rl.allowed) {
        routeLogger.warn(`Rate limit exceeded for user: ${userId}`);
        perfMonitor.end(429, { rateLimited: true });
        return rateLimitError("Rate limit exceeded", rl.retryAfterSeconds);
      }

      // Atomically reserve daily message quota (refunded if initiation fails or throws)
      const quota = await tryConsumeDailyMessageQuota(userId, userLimits);
      if (!quota.allowed) {
        routeLogger.warn(
          `Daily message limit reached for user: ${userId} (${quota.count}/${quota.limit})`
        );
        perfMonitor.end(429, { dailyLimitReached: true });
        return error("Daily message limit exceeded", 429, "DAILY_LIMIT_EXCEEDED", {
          count: quota.count,
          limit: quota.limit,
        });
      }

      const quotaGuard = createChatQuotaCommitGuard(quota.release, (err) => {
        routeLogger.error("Failed to release daily message quota:", err);
      });

      let firstOutputAtMs: number | null = null;
      let response: Response;
      try {
        response = await handleChatStreamCore({
          req,
          userId,
          onFirstModelOutput: () => {
            if (firstOutputAtMs === null) {
              firstOutputAtMs = Date.now();
            }
            quotaGuard.onFirstModelOutput();
          },
          onStreamSettled: async () => {
            await quotaGuard.releaseIfUncommitted();
            const ttftMs =
              firstOutputAtMs !== null
                ? Math.max(0, firstOutputAtMs - requestStartedAtMs)
                : undefined;
            perfMonitor.end(200, {
              streaming: true,
              ...(ttftMs !== undefined ? { ttftMs } : {}),
            });
          },
        });
      } catch (coreErr) {
        await quotaGuard.releaseIfUncommitted();
        throw coreErr;
      }

      if (!response.ok) {
        await quotaGuard.releaseIfUncommitted();
        perfMonitor.end(response.status, { streaming: false });
      }

      return response;
    } catch (e) {
      routeLogger.error("Route error:", e);

      const statusCode = e instanceof AppError ? e.statusCode : HTTP_STATUS.INTERNAL_SERVER_ERROR;
      perfMonitor.end(statusCode, { error: true });

      if (e instanceof AppError) {
        return errorFromAppError(e);
      }

      return error("Internal error", HTTP_STATUS.INTERNAL_SERVER_ERROR);
    }
  });
}
