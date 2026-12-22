// /app/api/novelcrafter/state/route.ts
// GET and PUT endpoints for Novelcrafter Story State (Story Bible, Chapters, History Cards, Routing)

import { NextRequest } from "next/server";
import { assertModelAllowedForUser, getUserLimits } from "@/lib/core/limits";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { isValidGenerationModel } from "@/lib/features/novelcrafter/modelGuards.server";
import {
  getStoryState,
  saveStoryState,
  StaleStoryConflictError,
} from "@/lib/features/novelcrafter/storyPersistence.server";
import {
  NovelcrafterPutStateRequestSchema,
  type NovelcrafterStoryState,
} from "@/lib/features/novelcrafter/types";
import { error, errorFromAppError, success } from "@/lib/utils/apiResponse";
import { HTTP_STATUS, UUID_REGEX } from "@/lib/utils/constants";
import { AppError, RateLimitError, ValidationError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const routeLogger = logger.withContext("/api/novelcrafter/state");

const MAX_STATE_BODY_BYTES = 2 * 1024 * 1024; // 2 MiB hard guard (P1)

function collectRequestedModels(state: NovelcrafterStoryState): string[] {
  const unique = new Set<string>([state.selectedModel]);
  if (state.routing.featureModels) {
    for (const [slot, rawModel] of Object.entries(state.routing.featureModels)) {
      const trimmed = rawModel.trim();
      if (!trimmed) {
        throw new ValidationError(`Invalid generation model for slot "${slot}"`);
      }
      if (trimmed !== "inherit") {
        unique.add(trimmed);
      }
    }
  }
  return Array.from(unique);
}

function handleStateRouteError(err: unknown) {
  if (err instanceof StaleStoryConflictError) {
    return error(err, HTTP_STATUS.CONFLICT, err.code, {
      serverState: err.serverState,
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
  return error("Story state operation failed", HTTP_STATUS.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR");
}

export async function GET(req: NextRequest) {
  try {
    const { userId } = await requireApprovedUser();

    const rl = await consumeRateLimit(`novelcrafter-state-get:${userId}`);
    if (!rl.allowed) {
      throw new RateLimitError("Too many requests", rl.retryAfterSeconds);
    }

    const { searchParams } = new URL(req.url);
    const conversationId = (searchParams.get("conversationId") || "").trim();

    if (!conversationId || !UUID_REGEX.test(conversationId)) {
      throw new ValidationError("Valid conversationId query parameter is required");
    }

    const state = await getStoryState(userId, conversationId);

    return success({ state });
  } catch (err: unknown) {
    routeLogger.error("GET /api/novelcrafter/state failed:", err);
    return handleStateRouteError(err);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const { userId } = await requireApprovedUser();

    const rl = await consumeRateLimit(`novelcrafter-state-put:${userId}`);
    if (!rl.allowed) {
      throw new RateLimitError("Too many requests", rl.retryAfterSeconds);
    }

    const rawBody = await req.text();
    const byteLength = new TextEncoder().encode(rawBody).byteLength;
    if (byteLength > MAX_STATE_BODY_BYTES) {
      throw new AppError("Story state payload exceeds 2MB limit", 413, "PAYLOAD_TOO_LARGE");
    }

    let parsedJson: unknown;
    try {
      parsedJson = rawBody ? JSON.parse(rawBody) : {};
    } catch {
      throw new ValidationError("Invalid JSON body");
    }

    const validated = NovelcrafterPutStateRequestSchema.safeParse(parsedJson);
    if (!validated.success) {
      const firstIssue = validated.error.issues[0];
      const issuePath = firstIssue?.path?.length ? `${firstIssue.path.join(".")}: ` : "";
      throw new ValidationError(
        firstIssue ? `${issuePath}${firstIssue.message}` : "Invalid story state payload"
      );
    }

    const { conversationId, state, allowDestructive } = validated.data;

    const requestedModels = collectRequestedModels(state);
    for (const modelId of requestedModels) {
      if (!isValidGenerationModel(modelId)) {
        throw new ValidationError(`Invalid generation model: ${modelId}`);
      }
    }

    const userLimits = await getUserLimits(userId);
    for (const modelId of requestedModels) {
      await assertModelAllowedForUser(userId, modelId, userLimits);
    }

    const savedState = await saveStoryState(userId, conversationId, state, {
      allowDestructive,
    });

    return success({ state: savedState });
  } catch (err: unknown) {
    routeLogger.error("PUT /api/novelcrafter/state failed:", err);
    return handleStateRouteError(err);
  }
}
