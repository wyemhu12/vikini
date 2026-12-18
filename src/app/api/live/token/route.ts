// /app/api/live/token/route.ts
// Provisions short-lived Ephemeral Tokens for Smart Dictation & Vikini Live (Lock-First, Atomic Pending Ledger, BYOK).

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

import crypto from "crypto";
import { NextRequest } from "next/server";
import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { getUserLimits } from "@/lib/core/limits";
import { consumeRateLimit, rateLimitHeaders } from "@/lib/core/rateLimit";
import { LiveTokenRequestSchema, parseBoundedJson } from "@/lib/features/live/liveTypes";
import {
  assertLiveFeatureAccess,
  evaluateLiveQuota,
  getDailyLiveUsage,
  getUtcDateString,
} from "@/lib/features/live/liveQuota.server";
import {
  acquireLiveSession,
  getActiveLiveSession,
  reconcilePendingLiveSession,
  releaseLiveSessionIfMatches,
  updateLiveSessionMetadata,
} from "@/lib/features/live/liveSessionLock.server";
import { buildLiveSystemInstruction } from "@/lib/features/live/livePromptBuilder.server";
import {
  provisionLiveToken,
  redactLiveSecrets,
  revokeInteractionAuthTokenBestEffort,
  sealLiveAuthToken,
  unsealLiveAuthToken,
} from "@/lib/features/live/liveTokenService.server";
import { AppError, ValidationError } from "@/lib/utils/errors";
import { error, errorFromAppError, rateLimitError, success } from "@/lib/utils/apiResponse";
import { logger } from "@/lib/utils/logger";

const tokenRouteLogger = logger.withContext("LiveTokenAPI");
const MAX_TOKEN_BODY_BYTES = 256 * 1024;

export async function POST(req: NextRequest) {
  try {
    const user = await requireApprovedUser();

    const rl = await consumeRateLimit(`live-token:${user.userId}`, {
      limit: 10,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return rateLimitError("Too many live token requests", rl.retryAfterSeconds);
    }

    const rawBody = await req.text();
    const parsedJson = parseBoundedJson(rawBody, MAX_TOKEN_BODY_BYTES);
    const parsed = LiveTokenRequestSchema.safeParse(parsedJson);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.issues[0]?.message || "Invalid live token request");
    }

    const input = parsed.data;
    const byokHeader = req.headers.get("x-api-key")?.trim() || "";
    const isByok = byokHeader.length > 0;

    // 1. Lock-First: Check active session BEFORE touching live:pending
    const existingActive = await getActiveLiveSession(user.userId);
    if (existingActive && !input.forceTakeover) {
      throw new AppError(
        "Another Live session is already active",
        409,
        "LIVE_SESSION_ALREADY_ACTIVE"
      );
    }

    // 2. Validate user limits, feature access & ownership/GEM/Persona authorization BEFORE acquiring/reconciling lock
    const limits = await getUserLimits(user.userId);
    const enableVideo = Boolean(input.enableVideo);
    assertLiveFeatureAccess({ limits, mode: input.mode, enableVideo, isByok });
    const contextType = input.contextType ?? "chat";

    let systemInstruction = "";
    let projectId: string | null = null;
    if (input.mode !== "dictation") {
      const promptResult = await buildLiveSystemInstruction({
        userId: user.userId,
        contextType,
        conversationId: input.conversationId ?? null,
        gemId: input.gemId,
        personaId: input.personaId,
        languageCode: input.languageCode,
        workshopContext: input.workshopContext,
        resumeSummary: input.resumeSummary,
      });
      systemInstruction = promptResult.systemInstruction;
      projectId = promptResult.projectId;
    }

    // 3. Reconcile orphaned (or overtaken) pending session atomically before checking daily quota
    const previousClaim = await reconcilePendingLiveSession(user.userId, Date.now(), {
      onlyIfNoActive: !input.forceTakeover,
    });
    if (previousClaim.status === "active_conflict") {
      throw new AppError(
        "Another Live session is already active",
        409,
        "LIVE_SESSION_ALREADY_ACTIVE"
      );
    }
    if (previousClaim.interactionId && previousClaim.encryptedAuthToken) {
      const prevToken = unsealLiveAuthToken(previousClaim.encryptedAuthToken);
      const revokeByokKey = previousClaim.isByok ? (isByok ? byokHeader : null) : null;
      if (prevToken && (!previousClaim.isByok || Boolean(revokeByokKey))) {
        void revokeInteractionAuthTokenBestEffort(
          previousClaim.interactionId,
          prevToken,
          revokeByokKey
        );
      }
    }

    const utcDate = getUtcDateString();
    const usage = await getDailyLiveUsage(user.userId, utcDate);
    const quota = evaluateLiveQuota({
      limits,
      usage,
      mode: input.mode,
      enableVideo,
      isByok,
    });

    const webSearchEnabled =
      input.mode !== "dictation" &&
      Boolean(input.enableWebSearch) &&
      (isByok || Boolean(limits.features.web_search));
    const ragToolEnabled = input.mode !== "dictation" && projectId !== null;

    // 4. Acquire Redis lock + pending ledger atomically, then mint Google ephemeral token
    const sessionId = crypto.randomUUID();
    const acquired = await acquireLiveSession(user.userId, {
      sessionId,
      mode: input.mode,
      maxDurationSeconds: quota.maxDurationSeconds,
      isByok,
      utcDate,
      forceTakeover: Boolean(input.forceTakeover),
    });
    if (!acquired) {
      throw new AppError(
        "Another Live session is already active",
        409,
        "LIVE_SESSION_ALREADY_ACTIVE"
      );
    }

    try {
      const data = await provisionLiveToken({
        sessionId,
        mode: input.mode,
        byokKey: isByok ? byokHeader : null,
        isByok,
        expiresAt: quota.expiresAt,
        maxDurationSeconds: quota.maxDurationSeconds,
        remainingSecondsToday: quota.remainingSecondsToday,
        voiceName: input.voiceName,
        languageCode: input.languageCode,
        thinkingLevel: input.thinkingLevel,
        systemInstruction,
        videoAllowed: quota.videoAllowed,
        webSearchEnabled,
        ragToolEnabled,
        projectId,
      });

      // Refresh pending/active metadata conditionally with interactionId & sealed auth token
      if (data.interactionId) {
        const encryptedAuthToken = sealLiveAuthToken(data.authToken);
        const updated = await updateLiveSessionMetadata(user.userId, sessionId, {
          interactionId: data.interactionId,
          encryptedAuthToken,
        });
        if (!updated) {
          void revokeInteractionAuthTokenBestEffort(
            data.interactionId,
            data.authToken,
            isByok ? byokHeader : null
          );
          throw new AppError("Another Live session took over", 409, "LIVE_SESSION_ALREADY_ACTIVE");
        }
      }

      const res = success(data);
      for (const [k, v] of Object.entries(rateLimitHeaders(rl))) {
        res.headers.set(k, v);
      }
      return res;
    } catch (mintErr: unknown) {
      await releaseLiveSessionIfMatches(user.userId, sessionId).catch((cleanupErr: unknown) => {
        tokenRouteLogger.warn("Failed to rollback live session lock:", cleanupErr);
      });
      throw mintErr;
    }
  } catch (err: unknown) {
    if (err instanceof AppError) {
      const safeMsg = redactLiveSecrets(err.message);
      return errorFromAppError(new AppError(safeMsg, err.statusCode, err.code));
    }
    const rawMsg = err instanceof Error ? err.message : "Failed to provision live token";
    tokenRouteLogger.error("Live token route error:", redactLiveSecrets(rawMsg));
    return error("Failed to provision live token", 500);
  }
}
