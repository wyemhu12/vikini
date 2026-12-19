// /app/api/messages/route.ts
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { consumeRateLimit, rateLimitHeaders } from "@/lib/core/rateLimit";
import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { upsertMessage } from "@/lib/features/chat/messages";
import {
  assertConversationOwner,
  touchConversationAfterCompareCommit,
} from "@/lib/features/chat/conversations";
import {
  linkFilesToMessage,
  resolveOwnedFileIdsForMessage,
} from "@/lib/features/files/fileService.server";
import { success, error, errorFromAppError, rateLimitError } from "@/lib/utils/apiResponse";
import { AppError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import { HTTP_STATUS } from "@/lib/utils/constants";
import { MAX_MESSAGES_PAYLOAD_BYTES, postMessageSchema, readBoundedJsonBody } from "./validators";

const routeLogger = logger.withContext("/api/messages");

async function findExistingMessageByClientId(
  conversationId: string,
  clientMessageId: string
): Promise<{ id: string; role: string } | null> {
  const supabase = getSupabaseAdmin();
  const { data, error: queryErr } = await supabase
    .from("messages")
    .select("id, role")
    .eq("conversation_id", conversationId)
    .eq("meta->>clientMessageId", clientMessageId)
    .maybeSingle();

  if (queryErr) {
    routeLogger.warn("findExistingMessageByClientId failed:", queryErr.message);
    return null;
  }
  return data ? { id: data.id, role: data.role } : null;
}

export async function POST(req: NextRequest) {
  try {
    const contentLengthHeader = req.headers.get("content-length");
    if (contentLengthHeader) {
      const parsedLength = Number(contentLengthHeader);
      if (Number.isFinite(parsedLength) && parsedLength > MAX_MESSAGES_PAYLOAD_BYTES) {
        return error("Payload too large", 413, "PAYLOAD_TOO_LARGE");
      }
    }

    const { userId } = await requireApprovedUser();

    const rl = await consumeRateLimit(`messages:${userId}`);
    if (!rl.allowed) {
      const res = rateLimitError(
        "Too many message requests. Please try again shortly.",
        rl.retryAfterSeconds
      );
      for (const [k, v] of Object.entries(rateLimitHeaders(rl))) {
        res.headers.set(k, v);
      }
      return res;
    }

    const body = await readBoundedJsonBody(req, MAX_MESSAGES_PAYLOAD_BYTES);
    const parsed = postMessageSchema.safeParse(body);
    if (!parsed.success) {
      return error(
        `Validation failed: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", ")}`,
        HTTP_STATUS.BAD_REQUEST,
        "VALIDATION_ERROR"
      );
    }

    const input = parsed.data;
    const { conversationId, role, content, clientMessageId } = input;

    // Verify conversation ownership before any message or file lookup (SEC-01)
    await assertConversationOwner(conversationId, userId);

    if (role === "user") {
      const existing = await findExistingMessageByClientId(conversationId, clientMessageId);
      if (existing && existing.role !== "user") {
        throw new AppError(
          "clientMessageId is already associated with a different message role",
          409,
          "CONFLICT"
        );
      }

      const verifiedFileIds = input.fileIds?.length
        ? await resolveOwnedFileIdsForMessage(userId, conversationId, input.fileIds, existing?.id)
        : [];

      const userMeta: Record<string, unknown> = {
        clientMessageId,
        ...(verifiedFileIds.length > 0 ? { fileIds: verifiedFileIds } : {}),
      };

      const result = await upsertMessage(
        userId,
        conversationId,
        "user",
        content,
        userMeta,
        clientMessageId
      );

      if (verifiedFileIds.length > 0 && result.message?.id) {
        await linkFilesToMessage(userId, conversationId, verifiedFileIds, result.message.id);
      }

      return success({
        message: result.message,
        alreadyComplete: result.alreadyComplete ?? false,
      });
    }

    // Assistant commit (always overwrite meta.clientMessageId with top-level clientMessageId)
    const assistantMeta: Record<string, unknown> = {
      ...(input.meta || {}),
      clientMessageId,
    };

    const result = await upsertMessage(
      userId,
      conversationId,
      "assistant",
      content,
      assistantMeta,
      clientMessageId
    );

    if (input.meta?.compare?.mode === "dual") {
      await touchConversationAfterCompareCommit(userId, conversationId, content);
    }

    return success({
      message: result.message,
      alreadyComplete: result.alreadyComplete ?? false,
    });
  } catch (err: unknown) {
    if (err instanceof AppError) {
      return errorFromAppError(err);
    }
    const message = err instanceof Error ? err.message : "Unknown error";
    routeLogger.error("Failed to save message:", message);
    return error("Failed to save message", HTTP_STATUS.INTERNAL_SERVER_ERROR);
  }
}
