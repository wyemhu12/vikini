// /app/api/user/account/route.ts
// GDPR Art. 17 self-service account erasure endpoint (accessible even to not_whitelisted users).

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

import { NextRequest, NextResponse } from "next/server";
import { getUserId } from "@/lib/features/auth/getUserId";
import { consumeRateLimit, rateLimitHeaders } from "@/lib/core/rateLimit";
import { runWithRequestContext } from "@/lib/core/requestContext.server";
import { purgeUserAccountData } from "@/lib/core/userAccountLifecycle.server";
import { readBoundedJsonBody } from "@/lib/utils/requestBody";
import { AppError, ValidationError } from "@/lib/utils/errors";
import { error, errorFromAppError, rateLimitError, success } from "@/lib/utils/apiResponse";
import { logger } from "@/lib/utils/logger";
import { deleteUserAccountSchema } from "./validators";

const accountLogger = logger.withContext("api/user/account");
const MAX_DELETE_BODY_BYTES = 1024;

function withNoStore<T extends NextResponse>(res: T, extraHeaders?: Record<string, string>): T {
  res.headers.set("Cache-Control", "no-store");
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      res.headers.set(k, v);
    }
  }
  return res;
}

export async function DELETE(req: NextRequest) {
  return runWithRequestContext(req, async () => {
    try {
      const userId = await getUserId();
      const rl = await consumeRateLimit(`user-account-delete:${userId}`, {
        limit: 3,
        windowSeconds: 300,
      });
      if (!rl.allowed) {
        return withNoStore(rateLimitError("Too many deletion requests", rl.retryAfterSeconds));
      }

      const rawJson = await readBoundedJsonBody(req, MAX_DELETE_BODY_BYTES);
      const parsed = deleteUserAccountSchema.safeParse(rawJson);
      if (!parsed.success) {
        throw new ValidationError('confirmText must equal "DELETE"');
      }

      const result = await purgeUserAccountData({
        userId,
        requireProfileRow: false,
      });

      return withNoStore(
        success({
          deleted: result.purged,
          deletedCounts: result.deletedCounts,
          storagePathsRemoved: result.storagePathsRemoved,
          geminiFilesDeleted: result.geminiFilesDeleted,
        }),
        rateLimitHeaders(rl)
      );
    } catch (err: unknown) {
      if (err instanceof AppError) {
        return withNoStore(errorFromAppError(err));
      }
      accountLogger.error("DELETE /api/user/account failed", err);
      return withNoStore(error("Failed to delete account", 500));
    }
  });
}
