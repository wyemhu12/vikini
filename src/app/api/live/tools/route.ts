// /app/api/live/tools/route.ts
// Server-side RAG tool execution bridge for active Vikini Live sessions.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

import { NextRequest } from "next/server";
import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { assertConversationOwner, getConversation } from "@/lib/features/chat/conversations";
import { searchKnowledge } from "@/lib/features/projects/knowledge.server";
import { getActiveLiveSession } from "@/lib/features/live/liveSessionLock.server";
import {
  LiveToolRequestSchema,
  parseBoundedJson,
  type LiveToolResponseData,
} from "@/lib/features/live/liveTypes";
import { AppError, ValidationError } from "@/lib/utils/errors";
import { error, errorFromAppError, rateLimitError, success } from "@/lib/utils/apiResponse";
import { logger } from "@/lib/utils/logger";

const toolsRouteLogger = logger.withContext("LiveToolsAPI");
const MAX_TOOLS_BODY_BYTES = 16 * 1024;

export async function POST(req: NextRequest) {
  try {
    const user = await requireApprovedUser();

    const rl = await consumeRateLimit(`live-tools:${user.userId}`, {
      limit: 30,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return rateLimitError("Too many tool calls", rl.retryAfterSeconds);
    }

    const rawBody = await req.text();
    const parsedJson = parseBoundedJson(rawBody, MAX_TOOLS_BODY_BYTES);
    const parsed = LiveToolRequestSchema.safeParse(parsedJson);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.issues[0]?.message || "Invalid live tool request");
    }

    const { sessionId, conversationId, args } = parsed.data;

    const active = await getActiveLiveSession(user.userId);
    if (!active || active.sessionId !== sessionId) {
      throw new AppError("Live session is not active", 409, "LIVE_SESSION_INACTIVE");
    }

    await assertConversationOwner(conversationId, user.userId);
    const convo = await getConversation(conversationId);
    if (!convo?.projectId) {
      throw new ValidationError("Conversation is not attached to a Project Knowledge Base");
    }

    const limit = Math.min(5, Math.max(1, args.limit ?? 4));
    const hits = await searchKnowledge(convo.projectId, user.userId, args.query, { limit });

    const payload: LiveToolResponseData = {
      results: hits.map((h) => ({
        filename: h.filename,
        content: h.content,
        similarity: h.similarity,
      })),
    };

    return success(payload);
  } catch (err: unknown) {
    if (err instanceof AppError) return errorFromAppError(err);
    toolsRouteLogger.error("Live tools route error:", err);
    return error("Failed to execute live tool", 500);
  }
}
