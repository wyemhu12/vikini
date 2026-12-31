// /app/api/user/export/route.ts
// GDPR Art. 20 self-service data portability endpoint (accessible even to not_whitelisted users).

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

import { NextRequest, NextResponse } from "next/server";
import { getUserId } from "@/lib/features/auth/getUserId";
import { consumeRateLimit, rateLimitHeaders } from "@/lib/core/rateLimit";
import { runWithRequestContext } from "@/lib/core/requestContext.server";
import { exportUserAccountData } from "@/lib/core/userAccountLifecycle.server";
import { AppError } from "@/lib/utils/errors";
import { error, errorFromAppError, rateLimitError, success } from "@/lib/utils/apiResponse";
import { logger } from "@/lib/utils/logger";

const exportLogger = logger.withContext("api/user/export");

function withNoStore<T extends NextResponse>(res: T, extraHeaders?: Record<string, string>): T {
  res.headers.set("Cache-Control", "no-store");
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      res.headers.set(k, v);
    }
  }
  return res;
}

export async function GET(req?: NextRequest) {
  return runWithRequestContext(req, async () => {
    try {
      const userId = await getUserId();
      const rl = await consumeRateLimit(`user-export:${userId}`, {
        limit: 5,
        windowSeconds: 300,
      });
      if (!rl.allowed) {
        return withNoStore(rateLimitError("Too many export requests", rl.retryAfterSeconds));
      }

      const payload = await exportUserAccountData(userId);
      return withNoStore(success(payload), {
        ...rateLimitHeaders(rl),
        "Content-Disposition": 'attachment; filename="vikini-account-export.json"',
      });
    } catch (err: unknown) {
      if (err instanceof AppError) {
        return withNoStore(errorFromAppError(err));
      }
      exportLogger.error("GET /api/user/export failed", err);
      return withNoStore(error("Failed to export account data", 500));
    }
  });
}
