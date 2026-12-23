// /app/api/novelcrafter/prompt-studio/route.ts
// Cloud Prompt Studio sync endpoint (GET / PUT) with mandatory CAS version and no-store cache headers.

import { NextRequest } from "next/server";
import { z } from "zod";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import {
  getPromptStudioSettings,
  savePromptStudioSettings,
  StalePromptStudioConflictError,
} from "@/lib/features/novelcrafter/promptStudioPersistence.server";
import { sanitizePromptStudioSettings } from "@/lib/features/novelcrafter/promptStudioSettings";
import { error, errorFromAppError, success } from "@/lib/utils/apiResponse";
import { HTTP_STATUS } from "@/lib/utils/constants";
import { AppError, RateLimitError, ValidationError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const routeLogger = logger.withContext("/api/novelcrafter/prompt-studio");
const MAX_PROMPT_STUDIO_BODY_BYTES = 512 * 1024; // 512 KiB

const PutPromptStudioBodySchema = z.object({
  settings: z.record(z.string(), z.unknown()),
  expectedVersion: z.number().int().min(0),
});

function withNoStore(res: Response): Response {
  res.headers.set("Cache-Control", "no-store");
  return res;
}

export async function GET() {
  try {
    const { userId } = await requireApprovedUser();

    const rl = await consumeRateLimit(`novelcrafter-prompt-studio-get:${userId}`, {
      limit: 60,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      throw new RateLimitError("Too many requests", rl.retryAfterSeconds);
    }

    const snapshot = await getPromptStudioSettings(userId);
    return withNoStore(success(snapshot));
  } catch (err: unknown) {
    if (err instanceof AppError) {
      return withNoStore(errorFromAppError(err));
    }
    routeLogger.error("GET /api/novelcrafter/prompt-studio failed:", err);
    return withNoStore(
      error(
        "Failed to load Prompt Studio settings",
        HTTP_STATUS.INTERNAL_SERVER_ERROR,
        "INTERNAL_ERROR"
      )
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    const { userId } = await requireApprovedUser();

    const rl = await consumeRateLimit(`novelcrafter-prompt-studio-put:${userId}`, {
      limit: 30,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      throw new RateLimitError("Too many requests", rl.retryAfterSeconds);
    }

    const rawBody = await req.text();
    const byteLength = new TextEncoder().encode(rawBody).byteLength;
    if (byteLength > MAX_PROMPT_STUDIO_BODY_BYTES) {
      throw new AppError(
        "Prompt Studio payload exceeds 512 KiB limit",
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

    const validated = PutPromptStudioBodySchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new ValidationError(
        validated.error.issues[0]?.message || "Invalid Prompt Studio payload"
      );
    }

    const sanitized = sanitizePromptStudioSettings(validated.data.settings);
    const saved = await savePromptStudioSettings(userId, sanitized, validated.data.expectedVersion);
    return withNoStore(success(saved));
  } catch (err: unknown) {
    if (err instanceof StalePromptStudioConflictError) {
      return withNoStore(
        error(err, HTTP_STATUS.CONFLICT, err.code, {
          serverSettings: err.serverSettings,
          serverVersion: err.serverVersion,
          updatedAt: err.updatedAt,
        })
      );
    }
    if (err instanceof AppError) {
      return withNoStore(errorFromAppError(err));
    }
    routeLogger.error("PUT /api/novelcrafter/prompt-studio failed:", err);
    return withNoStore(
      error(
        "Failed to save Prompt Studio settings",
        HTTP_STATUS.INTERNAL_SERVER_ERROR,
        "INTERNAL_ERROR"
      )
    );
  }
}
