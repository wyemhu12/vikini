import { NextRequest } from "next/server";
import { requireUser } from "@/app/api/conversations/auth";
import { deleteMessage } from "@/lib/features/chat/messages";
import { logger } from "@/lib/utils/logger";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { success, errorFromAppError, error, rateLimitError } from "@/lib/utils/apiResponse";
import { AppError, ValidationError } from "@/lib/utils/errors";

const routeLogger = logger.withContext("/api/messages/[id]");

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;

    const auth = await requireUser(req);
    if (!auth.ok) return auth.response;
    const { userId } = auth;
    const rl = await consumeRateLimit(`messages-delete:${userId}`, {
      limit: 30,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return rateLimitError("Too many requests. Please wait.", rl.retryAfterSeconds);
    }

    if (!id) {
      throw new ValidationError("Missing ID");
    }

    await deleteMessage(userId, id);

    routeLogger.info(`Deleted message ${id} for user: ${userId}`);

    return success({ success: true });
  } catch (err: unknown) {
    routeLogger.error("DELETE message error:", err);
    if (err instanceof AppError) return errorFromAppError(err);
    return error("Internal error", 500);
  }
}
