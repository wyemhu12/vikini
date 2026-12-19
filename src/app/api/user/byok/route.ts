// /app/api/user/byok/route.ts
// Authenticated CRUD endpoints for user Gemini BYOK encrypted server vault (never returns raw or encrypted keys).

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { consumeRateLimit, rateLimitHeaders } from "@/lib/core/rateLimit";
import {
  formatRedactedError,
  redactAppError,
  validateGeminiApiKeyFormat,
} from "@/lib/features/byok/byokHelpers";
import {
  deleteUserByokKey,
  getUserByokStatus,
  saveUserByokKey,
} from "@/lib/features/byok/byokVault.server";
import { parseBoundedJson } from "@/lib/features/live/liveTypes";
import { AppError, ValidationError } from "@/lib/utils/errors";
import { error, errorFromAppError, rateLimitError, success } from "@/lib/utils/apiResponse";
import { logger } from "@/lib/utils/logger";

const byokRouteLogger = logger.withContext("UserByokAPI");
const MAX_BYOK_BODY_BYTES = 4096;

const SaveByokSchema = z.object({
  apiKey: z.string().trim().min(1, "API key is required").max(256, "API key is too long"),
});

function withNoStore<T extends NextResponse>(res: T, extraHeaders?: Record<string, string>): T {
  res.headers.set("Cache-Control", "no-store");
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      res.headers.set(k, v);
    }
  }
  return res;
}

function handleByokError(err: unknown, contextLabel: string): NextResponse {
  if (err instanceof AppError) {
    return withNoStore(errorFromAppError(redactAppError(err)));
  }
  byokRouteLogger.error(`${contextLabel}: ${formatRedactedError(err)}`);
  return withNoStore(error("Failed to process API key request", 500));
}

export async function GET() {
  try {
    const user = await requireApprovedUser();
    const rl = await consumeRateLimit(`user-byok-read:${user.userId}`, {
      limit: 60,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return withNoStore(rateLimitError("Too many requests", rl.retryAfterSeconds));
    }

    const status = await getUserByokStatus(user.userId);
    return withNoStore(success(status), rateLimitHeaders(rl));
  } catch (err: unknown) {
    return handleByokError(err, "GET /api/user/byok failed");
  }
}

export async function PUT(req: NextRequest) {
  try {
    const user = await requireApprovedUser();
    const rl = await consumeRateLimit(`user-byok-write:${user.userId}`, {
      limit: 15,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return withNoStore(rateLimitError("Too many requests", rl.retryAfterSeconds));
    }

    const rawBody = await req.text();
    const parsedJson = parseBoundedJson(rawBody, MAX_BYOK_BODY_BYTES);
    const parsed = SaveByokSchema.safeParse(parsedJson);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.issues[0]?.message || "Invalid BYOK request");
    }

    if (!validateGeminiApiKeyFormat(parsed.data.apiKey)) {
      throw new ValidationError("Invalid Gemini API key format");
    }

    const status = await saveUserByokKey(user.userId, parsed.data.apiKey);
    return withNoStore(success(status), rateLimitHeaders(rl));
  } catch (err: unknown) {
    return handleByokError(err, "PUT /api/user/byok failed");
  }
}

export async function DELETE() {
  try {
    const user = await requireApprovedUser();
    const rl = await consumeRateLimit(`user-byok-write:${user.userId}`, {
      limit: 15,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return withNoStore(rateLimitError("Too many requests", rl.retryAfterSeconds));
    }

    const status = await deleteUserByokKey(user.userId);
    return withNoStore(success(status), rateLimitHeaders(rl));
  } catch (err: unknown) {
    return handleByokError(err, "DELETE /api/user/byok failed");
  }
}
