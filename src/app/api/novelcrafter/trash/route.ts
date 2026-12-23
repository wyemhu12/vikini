// /app/api/novelcrafter/trash/route.ts
// 30-day encrypted soft-delete Trash Bin endpoint (GET / POST / DELETE) with 2 MiB body cap.

import { NextRequest } from "next/server";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { StaleStoryConflictError } from "@/lib/features/novelcrafter/storyPersistence.server";
import {
  archiveItemToTrash,
  deleteTrashItems,
  listStoryTrashItems,
  restoreTrashItemToStory,
} from "@/lib/features/novelcrafter/trashPersistence.server";
import { TrashActionRequestSchema } from "@/lib/features/novelcrafter/trashSchemas";
import { error, errorFromAppError, success } from "@/lib/utils/apiResponse";
import { HTTP_STATUS, UUID_REGEX } from "@/lib/utils/constants";
import { AppError, RateLimitError, ValidationError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const routeLogger = logger.withContext("/api/novelcrafter/trash");
const MAX_TRASH_BODY_BYTES = 2 * 1024 * 1024; // 2 MiB (matches /state and 15-snapshot chapters)

function withNoStore(res: Response): Response {
  res.headers.set("Cache-Control", "no-store");
  return res;
}

function handleTrashError(err: unknown, contextLabel: string): Response {
  if (err instanceof StaleStoryConflictError) {
    return withNoStore(
      error(err, HTTP_STATUS.CONFLICT, err.code, {
        serverState: err.serverState,
      })
    );
  }
  if (err instanceof AppError) {
    return withNoStore(errorFromAppError(err));
  }
  routeLogger.error(`${contextLabel} failed:`, err);
  return withNoStore(
    error("Trash operation failed", HTTP_STATUS.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR")
  );
}

export async function GET(req: NextRequest) {
  try {
    const { userId } = await requireApprovedUser();
    const rl = await consumeRateLimit(`novelcrafter-trash-get:${userId}`, {
      limit: 60,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      throw new RateLimitError("Too many requests", rl.retryAfterSeconds);
    }

    const conversationId = req.nextUrl.searchParams.get("conversationId")?.trim() ?? "";
    if (!UUID_REGEX.test(conversationId)) {
      throw new ValidationError("Valid conversationId query param is required");
    }

    const items = await listStoryTrashItems(userId, conversationId);
    return withNoStore(success({ items }));
  } catch (err: unknown) {
    return handleTrashError(err, "GET /api/novelcrafter/trash");
  }
}

export async function POST(req: NextRequest) {
  try {
    const { userId } = await requireApprovedUser();
    const rl = await consumeRateLimit(`novelcrafter-trash-post:${userId}`, {
      limit: 30,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      throw new RateLimitError("Too many requests", rl.retryAfterSeconds);
    }

    const rawBody = await req.text();
    const byteLength = new TextEncoder().encode(rawBody).byteLength;
    if (byteLength > MAX_TRASH_BODY_BYTES) {
      throw new AppError(
        "Trash payload exceeds 2 MiB limit",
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

    const validated = TrashActionRequestSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new ValidationError(
        validated.error.issues[0]?.message || "Invalid trash request payload"
      );
    }

    const payload = validated.data;
    if (payload.action === "trash") {
      const item = await archiveItemToTrash(
        userId,
        payload.conversationId,
        payload.itemType,
        payload.item
      );
      return withNoStore(success({ item }));
    }

    const restored = await restoreTrashItemToStory(
      userId,
      payload.conversationId,
      payload.trashItemId
    );
    return withNoStore(success(restored));
  } catch (err: unknown) {
    return handleTrashError(err, "POST /api/novelcrafter/trash");
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { userId } = await requireApprovedUser();
    const rl = await consumeRateLimit(`novelcrafter-trash-delete:${userId}`, {
      limit: 30,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      throw new RateLimitError("Too many requests", rl.retryAfterSeconds);
    }

    const conversationId = req.nextUrl.searchParams.get("conversationId")?.trim() ?? "";
    if (!UUID_REGEX.test(conversationId)) {
      throw new ValidationError("Valid conversationId query param is required");
    }

    const deleteAll = req.nextUrl.searchParams.get("all") === "true";
    const idParam = req.nextUrl.searchParams.get("id")?.trim();
    if (!deleteAll && (!idParam || !UUID_REGEX.test(idParam))) {
      throw new ValidationError("Valid id or all=true query param is required");
    }

    const result = await deleteTrashItems(
      userId,
      conversationId,
      deleteAll ? { all: true } : { id: idParam }
    );
    return withNoStore(success(result));
  } catch (err: unknown) {
    return handleTrashError(err, "DELETE /api/novelcrafter/trash");
  }
}
