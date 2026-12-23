// /app/api/novelcrafter/quick-check/route.ts
// POST endpoint for Novelcrafter Chapter Quick Quality & Consistency Check (Decisions API or any allowed LLM)
// Policy: FREE of daily message quota for ALL models; guarded by 3-tier auth, per-user rate limit (20 req/60s), rank model access, and IDOR ownership.

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { formatRedactedError, redactAppError } from "@/lib/core/byokHelpers";
import { assertModelAllowedForUser, getUserLimits } from "@/lib/core/limits";
import {
  isGeminiProviderModel,
  isStrataLocalModel,
  normalizeModelForApi,
} from "@/lib/core/modelRegistry";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { getStrataAdmission } from "@/lib/core/strataQueue";
import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { resolveUserByokKey } from "@/lib/features/byok/byokVault.server";
import { isValidGenerationModel } from "@/lib/features/novelcrafter/modelGuards.server";
import { runChapterQuickCheck } from "@/lib/features/novelcrafter/quickCheck.server";
import {
  ChapterQuickCheckRequestSchema,
  QUICK_CHECK_DECISIONS_MODEL_ID,
} from "@/lib/features/novelcrafter/quickCheckTypes";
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

    // 2. Per-user rate limit (no daily message quota for any model in Quick Check)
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

    const { conversationId, chapterTitle, chapterContent, storyBible, model } = validated.data;
    const rawModel = model ?? QUICK_CHECK_DECISIONS_MODEL_ID;

    let effectiveModel: string = QUICK_CHECK_DECISIONS_MODEL_ID;
    if (rawModel !== QUICK_CHECK_DECISIONS_MODEL_ID) {
      if (!isValidGenerationModel(rawModel)) {
        throw new ValidationError(`Invalid generation model: ${rawModel}`);
      }
      effectiveModel = normalizeModelForApi(rawModel);
      const userLimits = await getUserLimits(userId);
      await assertModelAllowedForUser(userId, effectiveModel, userLimits);
    }

    // 5. Verify story ownership (IDOR prevention)
    await verifyNovelcrafterConversationOwnership(userId, conversationId);

    // 6. Strata admission check for local model
    if (effectiveModel !== QUICK_CHECK_DECISIONS_MODEL_ID && isStrataLocalModel(effectiveModel)) {
      const admission = getStrataAdmission();
      if (!admission.ok) {
        throw new AppError(admission.message, admission.status, admission.code);
      }
    }

    // 7. Resolve optional Gemini BYOK key for Decisions API or Gemini LLM mode
    const isGeminiTarget =
      effectiveModel === QUICK_CHECK_DECISIONS_MODEL_ID || isGeminiProviderModel(effectiveModel);
    const geminiByokKey = isGeminiTarget ? await resolveUserByokKey(userId) : null;

    // 8. Execute single-pass evaluation (Decisions API or Structured JSON LLM)
    const result = await runChapterQuickCheck({
      chapterTitle,
      chapterContent,
      storyBible,
      model: effectiveModel,
      geminiApiKey: geminiByokKey ?? undefined,
      signal: req.signal,
    });

    if (!result) {
      throw new ServiceUnavailableError("Quick check service is temporarily unavailable");
    }

    return success(result);
  } catch (err: unknown) {
    if (err instanceof AppError) {
      return errorFromAppError(redactAppError(err));
    }
    routeLogger.error("Unexpected quick-check route error:", formatRedactedError(err));
    return error("Quick check failed", HTTP_STATUS.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR");
  }
}
