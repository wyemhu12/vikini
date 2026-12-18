// /app/api/live/transcript/route.ts
// Persists encrypted Live conversation turns into messages table idempotently via clientMessageId.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

import { NextRequest } from "next/server";
import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { assertConversationOwner } from "@/lib/features/chat/conversations";
import { upsertMessage } from "@/lib/features/chat/messages";
import { LiveTranscriptRequestSchema, parseBoundedJson } from "@/lib/features/live/liveTypes";
import { AppError, ValidationError } from "@/lib/utils/errors";
import { error, errorFromAppError, rateLimitError, success } from "@/lib/utils/apiResponse";
import { logger } from "@/lib/utils/logger";

const transcriptRouteLogger = logger.withContext("LiveTranscriptAPI");
const MAX_TRANSCRIPT_BODY_BYTES = 512 * 1024;

export async function POST(req: NextRequest) {
  try {
    const user = await requireApprovedUser();

    const rl = await consumeRateLimit(`live-transcript:${user.userId}`, {
      limit: 15,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return rateLimitError("Too many transcript save requests", rl.retryAfterSeconds);
    }

    const rawBody = await req.text();
    const parsedJson = parseBoundedJson(rawBody, MAX_TRANSCRIPT_BODY_BYTES);
    const parsed = LiveTranscriptRequestSchema.safeParse(parsedJson);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.issues[0]?.message || "Invalid transcript request");
    }

    const { conversationId, sessionId, model, durationSec, isByok, turns } = parsed.data;
    await assertConversationOwner(conversationId, user.userId);

    const savedIds: string[] = [];
    for (let idx = 0; idx < turns.length; idx += 1) {
      const turn = turns[idx];
      const clientMessageId = `live:${sessionId}:${idx}`;
      const result = await upsertMessage(
        user.userId,
        conversationId,
        turn.role,
        turn.content,
        {
          model,
          isLiveTranscript: true,
          liveSessionId: sessionId,
          durationSec,
          isByok,
          ...(turn.timestampMs !== undefined ? { timestampMs: turn.timestampMs } : {}),
        },
        clientMessageId
      );
      if (result.message?.id) {
        savedIds.push(result.message.id);
      }
    }

    return success({ savedCount: savedIds.length, messageIds: savedIds });
  } catch (err: unknown) {
    if (err instanceof AppError) return errorFromAppError(err);
    transcriptRouteLogger.error("Live transcript route error:", err);
    return error("Failed to save live transcript", 500);
  }
}
