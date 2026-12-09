// /app/api/novelcrafter/quick-check/route.ts
// POST endpoint for Novelcrafter Chapter Quick Quality & Consistency Check (Decisions API)

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

import { NextRequest } from "next/server";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { runChapterQuickCheck } from "@/lib/features/novelcrafter/quickCheck.server";
import { ChapterQuickCheckRequestSchema } from "@/lib/features/novelcrafter/quickCheckTypes";
import { verifyNovelcrafterConversationOwnership } from "@/lib/features/novelcrafter/storyPersistence.server";
import { error, errorFromAppError, success } from "@/lib/utils/apiResponse";
import { HTTP_STATUS } from "@/lib/utils/constants";
import {
  AppError,
  RateLimitError,
  ServiceUnavailableError,
  ValidationError,
} from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";

const routeLogger = logger.withContext("/api/novelcrafter/quick-check");

const MAX_QUICK_CHECK_PAYLOAD_BYTES = 2 * 1024 * 1024; // 2 MiB hard guard

export async function POST(req: NextRequest) {
  try {
    // 1. 3-tier DB auth gate (session + is_blocked + rank !== not_whitelisted)
    const { userId } = await requireApprovedUser();

    // 2. Per-user rate limit
    const rl = await consumeRateLimit(`novelcrafter-quick-check:${userId}`);
    if (!rl.allowed) {
      throw new RateLimitError("Too many quick check requests", rl.retryAfterSeconds);
    }

    // 3. Hard payload byte guard
    const rawBody = await req.text();
    const byteLength = new TextEncoder().encode(rawBody).byteLength;
    if (byteLength > MAX_QUICK_CHECK_PAYLOAD_BYTES) {
      throw new AppError(
        "Quick check payload exceeds 2MB limit",
        HTTP_STATUS.PAYLOAD_TOO_LARGE,
        "PAYLOAD_TOO_LARGE"
      );
    }

    // 4. Parse & validate JSON body
    let parsedJson: unknown;
    try {
      parsedJson = rawBody ? JSON.parse(rawBody) : {};
    } catch {
      throw new ValidationError("Invalid JSON body");
    }

    const validated = ChapterQuickCheckRequestSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new ValidationError(
        validated.error.issues[0]?.message || "Invalid quick check request"
      );
    }

    const { conversationId, chapterTitle, chapterContent, storyBible } = validated.data;

    // 5. Verify story ownership (IDOR prevention)
    await verifyNovelcrafterConversationOwnership(userId, conversationId);

    // 6. Execute single-pass Decisions API evaluation
    const result = await runChapterQuickCheck({
      chapterTitle,
      chapterContent,
      storyBible,
      signal: req.signal,
    });

    if (!result) {
      throw new ServiceUnavailableError("Quick check service is temporarily unavailable");
    }

    return success(result);
  } catch (err: unknown) {
    if (err instanceof AppError) {
      return errorFromAppError(err);
    }
    routeLogger.error("Unexpected quick-check route error:", err);
    return error("Quick check failed", HTTP_STATUS.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR");
  }
}
