// /lib/features/live/liveQuota.server.ts
// Server-side Tier B Live quota evaluation, UTC daily usage queries, and atomic DB usage increments.

import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { resolveTierBLiveLimits, type UserLimits } from "@/lib/core/limits";
import { AppError, ServiceUnavailableError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import type { LiveSessionMode } from "./liveTypes";

const liveQuotaLogger = logger.withContext("liveQuota");

export interface DailyLiveUsage {
  utcDate: string;
  dictationSeconds: number;
  live1Seconds: number;
  liveDuplexSeconds: number;
}

export interface LiveQuotaEvaluation {
  usedSecondsToday: number;
  limitSecondsToday: number | null;
  remainingSecondsToday: number | null;
  maxDurationSeconds: number;
  expiresAt: string;
  videoAllowed: boolean;
}

const MAX_GOOGLE_LIVE_SESSION_SECONDS = 30 * 60; // 30 minutes per ephemeral token

export function getUtcDateString(now: Date = new Date()): string {
  return now.toISOString().split("T")[0];
}

export function getUsedSecondsForMode(usage: DailyLiveUsage, mode: LiveSessionMode): number {
  if (mode === "dictation") return usage.dictationSeconds;
  if (mode === "live_1") return usage.live1Seconds;
  return usage.liveDuplexSeconds;
}

export function getModeLimitMinutes(limits: UserLimits, mode: LiveSessionMode): number {
  const resolved = resolveTierBLiveLimits(limits);
  if (mode === "dictation") return resolved.dailyDictationMinutes;
  if (mode === "live_1") return resolved.dailyLive1Minutes;
  return resolved.dailyLiveDuplexMinutes;
}

export async function getDailyLiveUsage(
  userId: string,
  utcDate: string = getUtcDateString()
): Promise<DailyLiveUsage> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("daily_live_usage")
    .select("dictation_seconds, live_1_seconds, live_duplex_seconds")
    .eq("user_id", userId)
    .eq("date", utcDate)
    .maybeSingle();

  if (error) {
    liveQuotaLogger.error("Failed to fetch daily live usage:", error);
    throw new ServiceUnavailableError("Unable to verify live voice quota");
  }

  return {
    utcDate,
    dictationSeconds: data?.dictation_seconds ?? 0,
    live1Seconds: data?.live_1_seconds ?? 0,
    liveDuplexSeconds: data?.live_duplex_seconds ?? 0,
  };
}

export async function recordDailyLiveUsage(params: {
  userId: string;
  mode: LiveSessionMode;
  seconds: number;
  utcDate?: string;
  isByok?: boolean;
}): Promise<void> {
  if (params.isByok || params.seconds <= 0) {
    return;
  }

  const supabase = getSupabaseAdmin();
  const date = params.utcDate ?? getUtcDateString();
  const safeSeconds = Math.max(0, Math.floor(params.seconds));
  if (safeSeconds <= 0) return;

  const { error } = await supabase.rpc("increment_daily_live_usage", {
    p_user_id: params.userId,
    p_date: date,
    p_mode: params.mode,
    p_seconds: safeSeconds,
  });

  if (error) {
    liveQuotaLogger.error("Failed to increment daily live usage:", error);
    throw new ServiceUnavailableError("Unable to record live voice usage");
  }
}

export function assertLiveFeatureAccess(params: {
  limits: UserLimits;
  mode: LiveSessionMode;
  enableVideo: boolean;
  isByok: boolean;
}): void {
  const { limits, mode, enableVideo, isByok } = params;

  if (limits.rank === "not_whitelisted") {
    throw new AppError(
      "Account is not approved for live voice features",
      403,
      "LIVE_FEATURE_LOCKED"
    );
  }

  if (isByok) return;

  const resolved = resolveTierBLiveLimits(limits);
  if (!resolved.liveVoice) {
    throw new AppError("Live voice is disabled for your rank", 403, "LIVE_FEATURE_LOCKED");
  }

  if (enableVideo && !resolved.liveVideo) {
    throw new AppError(
      "Camera and screen sharing require Pro rank or Gemini BYOK",
      403,
      "LIVE_FEATURE_LOCKED"
    );
  }

  if (getModeLimitMinutes(limits, mode) === 0) {
    throw new AppError(
      "This Live mode requires Pro rank or Gemini BYOK",
      403,
      "LIVE_FEATURE_LOCKED"
    );
  }
}

export function evaluateLiveQuota(params: {
  limits: UserLimits;
  usage: DailyLiveUsage;
  mode: LiveSessionMode;
  enableVideo: boolean;
  isByok: boolean;
  nowMs?: number;
}): LiveQuotaEvaluation {
  const { limits, usage, mode, enableVideo, isByok, nowMs = Date.now() } = params;
  assertLiveFeatureAccess({ limits, mode, enableVideo, isByok });

  const resolved = resolveTierBLiveLimits(limits);
  const usedSecondsToday = getUsedSecondsForMode(usage, mode);

  if (isByok) {
    const maxDurationSeconds = MAX_GOOGLE_LIVE_SESSION_SECONDS;
    return {
      usedSecondsToday,
      limitSecondsToday: null,
      remainingSecondsToday: null,
      maxDurationSeconds,
      expiresAt: new Date(nowMs + maxDurationSeconds * 1000).toISOString(),
      videoAllowed: true,
    };
  }

  const limitMinutes = getModeLimitMinutes(limits, mode);

  if (limitMinutes === -1) {
    const maxDurationSeconds = MAX_GOOGLE_LIVE_SESSION_SECONDS;
    return {
      usedSecondsToday,
      limitSecondsToday: null,
      remainingSecondsToday: null,
      maxDurationSeconds,
      expiresAt: new Date(nowMs + maxDurationSeconds * 1000).toISOString(),
      videoAllowed: resolved.liveVideo,
    };
  }

  const limitSecondsToday = limitMinutes * 60;
  const remainingSecondsToday = Math.max(0, limitSecondsToday - usedSecondsToday);
  if (remainingSecondsToday <= 0) {
    throw new AppError("Daily live voice quota exceeded", 429, "LIVE_QUOTA_EXCEEDED");
  }

  const maxDurationSeconds = Math.min(remainingSecondsToday, MAX_GOOGLE_LIVE_SESSION_SECONDS);
  return {
    usedSecondsToday,
    limitSecondsToday,
    remainingSecondsToday,
    maxDurationSeconds,
    expiresAt: new Date(nowMs + maxDurationSeconds * 1000).toISOString(),
    videoAllowed: resolved.liveVideo,
  };
}
