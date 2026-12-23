// /app/api/novelcrafter/chapters/[chapterId]/route.ts
// Single-chapter partial save endpoint (PATCH /api/novelcrafter/chapters/[chapterId])

import { NextRequest } from "next/server";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import {
  patchStoryChapter,
  StaleChapterConflictError,
} from "@/lib/features/novelcrafter/chapterPersistence.server";
import { NovelcrafterPatchChapterRequestSchema } from "@/lib/features/novelcrafter/types";
import { error, errorFromAppError, success } from "@/lib/utils/apiResponse";
import { HTTP_STATUS } from "@/lib/utils/constants";
import { AppError, RateLimitError, ValidationError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const routeLogger = logger.withContext("/api/novelcrafter/chapters/[chapterId]");
const MAX_CHAPTER_PATCH_BODY_BYTES = 2 * 1024 * 1024; // 2 MiB guard (supports 15-snapshot long chapters)

function handleChapterPatchError(err: unknown) {
  if (err instanceof StaleChapterConflictError) {
    return error(err, HTTP_STATUS.CONFLICT, err.code, {
      serverChapter: err.serverChapter,
      serverStoryVersion: err.serverStoryVersion,
    });
  }
  if (err instanceof AppError) {
    if (err.code === "DESTRUCTIVE_SAVE_REJECTED") {
      const extra = err as AppError & { previousChars?: number; nextChars?: number };
      return error(err, HTTP_STATUS.CONFLICT, err.code, {
        previousChars: extra.previousChars ?? 0,
        nextChars: extra.nextChars ?? 0,
      });
    }
    return errorFromAppError(err);
  }
  return error("Chapter save failed", HTTP_STATUS.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR");
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ chapterId: string }> }) {
  try {
    const { userId } = await requireApprovedUser();

    const rl = await consumeRateLimit(`novelcrafter-chapter-patch:${userId}`);
    if (!rl.allowed) {
      throw new RateLimitError("Too many requests", rl.retryAfterSeconds);
    }

    const { chapterId } = await context.params;
    const trimmedChapterId = typeof chapterId === "string" ? chapterId.trim() : "";
    if (!trimmedChapterId || trimmedChapterId.length > 100) {
      throw new ValidationError("Valid chapterId path parameter (1..100 chars) is required");
    }

    const rawBody = await req.text();
    const byteLength = new TextEncoder().encode(rawBody).byteLength;
    if (byteLength > MAX_CHAPTER_PATCH_BODY_BYTES) {
      throw new AppError("Chapter patch payload exceeds 2 MiB limit", 413, "PAYLOAD_TOO_LARGE");
    }

    let parsedJson: unknown;
    try {
      parsedJson = rawBody ? JSON.parse(rawBody) : {};
    } catch {
      throw new ValidationError("Invalid JSON body");
    }

    const validated = NovelcrafterPatchChapterRequestSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new ValidationError(
        validated.error.issues[0]?.message || "Invalid chapter patch payload"
      );
    }

    const { conversationId, expectedVersion, patch, allowDestructive } = validated.data;
    const result = await patchStoryChapter(
      userId,
      conversationId,
      trimmedChapterId,
      expectedVersion,
      patch,
      { allowDestructive }
    );

    return success(result);
  } catch (err: unknown) {
    routeLogger.error("PATCH /api/novelcrafter/chapters/[chapterId] failed:", err);
    return handleChapterPatchError(err);
  }
}
