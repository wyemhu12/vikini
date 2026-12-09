// API route to persist a user's default chat model preference on profiles.default_model
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { z } from "zod";
import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { assertModelAllowedForUser } from "@/lib/core/limits";
import { isSelectableChatModelId } from "@/lib/core/modelRegistry";
import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import {
  AppError,
  NotFoundError,
  RateLimitError,
  ServiceUnavailableError,
  ValidationError,
} from "@/lib/utils/errors";
import { success, errorFromAppError, error } from "@/lib/utils/apiResponse";
import { logger } from "@/lib/utils/logger";

const routeLogger = logger.withContext("/api/user/default-model");

const patchDefaultModelSchema = z.object({
  default_model: z.string().trim().min(1, "Model ID cannot be empty").max(100).nullable(),
});

export async function PATCH(req: NextRequest) {
  try {
    const { userId } = await requireApprovedUser();

    const rl = await consumeRateLimit(`user-default-model:${userId}`);
    if (!rl.allowed) {
      throw new RateLimitError("Too many requests. Please wait.", rl.retryAfterSeconds);
    }

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      throw new ValidationError("Invalid JSON body");
    }

    const parsed = patchDefaultModelSchema.safeParse(rawBody);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      throw new ValidationError(firstIssue?.message || "Invalid default_model payload");
    }

    const defaultModel = parsed.data.default_model;

    if (defaultModel !== null) {
      if (!isSelectableChatModelId(defaultModel)) {
        throw new ValidationError("Invalid selectable model ID");
      }
      await assertModelAllowedForUser(userId, defaultModel);
    }

    const supabase = getSupabaseAdmin();
    const { data, error: dbError } = await supabase
      .from("profiles")
      .update({ default_model: defaultModel })
      .eq("email", userId)
      .select("default_model")
      .maybeSingle();

    if (dbError) {
      routeLogger.error("Failed to update profiles.default_model:", dbError);
      throw new ServiceUnavailableError("Unable to update default model preference");
    }

    if (!data) {
      throw new NotFoundError("Profile");
    }

    return success({
      default_model: data.default_model ?? null,
    });
  } catch (err: unknown) {
    if (err instanceof AppError) return errorFromAppError(err);
    routeLogger.error("Unexpected PATCH /api/user/default-model error:", err);
    return error("Failed to update default model", 500);
  }
}
