// /lib/core/limits.ts
// Centralized user limit enforcement, daily message quotas, file size checks, and model gating.

import { getSupabaseAdmin } from "./supabase.server";
import { logger } from "@/lib/utils/logger";
import {
  ForbiddenError,
  ServiceUnavailableError,
  UserBlockedError,
  ValidationError,
} from "@/lib/utils/errors";
import { normalizeModelForApi, coerceStoredModel } from "./modelRegistry";
import { canonicalizeAllowedModels } from "./modelAccess";
import { parseCanonicalUserId } from "./brandedTypes";
import { MODEL_IDS } from "@/lib/utils/constants";
import {
  APPROVED_RANKS,
  DENY_CONFIG,
  getRankConfig,
  type RankConfig,
  type UserRank,
} from "./rankConfigs";

export {
  APPROVED_RANKS,
  BASIC_FALLBACK_CONFIG,
  DENY_CONFIG,
  getAllRankConfigs,
  getRankConfig,
  getRankConfigs,
  invalidateRankConfigsCache,
  normalizeRankConfig,
  resolveRankImageBatchLimits,
  resolveTierBLiveLimits,
  type RankConfig,
  type RankConfigFetchOptions,
  type RankFeatures,
  type ResolvedTierBLimits,
  type UserRank,
} from "./rankConfigs";

const limitsLogger = logger.withContext("limits");

export interface UserProfile {
  id: string;
  email: string;
  rank: string;
  is_blocked: boolean;
  default_model?: string | null;
}

export interface UserLimits extends RankConfig {
  userId: string;
  email: string;
  default_model?: string | null;
}

export interface DailyMessageStatus {
  count: number;
  limit: number;
  remaining: number;
  canSend: boolean;
  rank: string;
}

const MAX_INT4 = 2_147_483_647;
const UTC_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function assertValidUtcDate(dateStr: string): string {
  if (!UTC_DATE_RE.test(dateStr)) {
    throw new ValidationError("Invalid UTC date format; expected YYYY-MM-DD");
  }
  const parsed = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== dateStr) {
    throw new ValidationError(`Invalid calendar date: ${dateStr}`);
  }
  return dateStr;
}

export type DailyMessageQuotaConsumeResult =
  | {
      allowed: true;
      count: number;
      limit: number;
      remaining: number;
      rank: UserRank;
      /** Single-flight idempotent rollback refunding the exact UTC date bucket captured at consume time (never throws). */
      release: () => Promise<void>;
    }
  | {
      allowed: false;
      count: number;
      limit: number;
      remaining: number;
      rank: UserRank;
    };

/**
 * Get user profile from database (fail-closed).
 * userId is the canonical email (lowercased) after normalization.
 */
export async function getUserProfileStrict(userId: string): Promise<UserProfile | null> {
  const supabase = getSupabaseAdmin();

  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("email", userId)
    .maybeSingle();

  if (error) {
    limitsLogger.error("Error fetching user profile by email:", error);
    throw new ServiceUnavailableError("Unable to verify user profile");
  }

  return data as UserProfile | null;
}

/**
 * Get user profile from database (legacy helper returning null on DB errors).
 */
export async function getUserProfile(userId: string): Promise<UserProfile | null> {
  try {
    return await getUserProfileStrict(userId);
  } catch {
    return null;
  }
}

/**
 * Get complete user limits (profile + rank config). Fail-closed:
 * - missing profile -> deny-all limits (rank "not_whitelisted")
 * - blocked -> UserBlockedError
 * - database error -> ServiceUnavailableError
 */
export async function getUserLimits(userId: string): Promise<UserLimits> {
  const profile = await getUserProfileStrict(userId);

  if (!profile) {
    return { ...DENY_CONFIG, userId, email: "", default_model: null };
  }

  if (profile.is_blocked) {
    throw new UserBlockedError();
  }

  const rankConfig = await getRankConfig(profile.rank);

  return {
    ...rankConfig,
    userId,
    email: profile.email,
    default_model: profile.default_model ?? null,
    rank: APPROVED_RANKS.has(profile.rank) ? (profile.rank as UserRank) : "not_whitelisted",
  };
}

/**
 * Get current daily message count for user (UTC date).
 */
export async function getDailyMessageCount(userId: string): Promise<number> {
  const supabase = getSupabaseAdmin();
  const today = new Date().toISOString().split("T")[0];

  const { data, error } = await supabase
    .from("daily_message_counts")
    .select("count")
    .eq("user_id", userId)
    .eq("date", today)
    .maybeSingle();

  if (error) {
    limitsLogger.error("Error fetching daily message count:", error);
    throw new ServiceUnavailableError("Unable to verify daily message quota");
  }

  return data?.count || 0;
}

/**
 * Check if user can send a message (within daily limit).
 */
export async function checkDailyMessageLimit(
  userId: string,
  preloadedLimits?: UserLimits
): Promise<DailyMessageStatus> {
  const limits = preloadedLimits ?? (await getUserLimits(userId));
  const count = await getDailyMessageCount(userId);

  return {
    count,
    limit: limits.daily_message_limit,
    remaining: Math.max(0, limits.daily_message_limit - count),
    canSend: count < limits.daily_message_limit,
    rank: limits.rank,
  };
}

/**
 * Increment daily message count for user (UTC date).
 */
export async function incrementDailyMessageCount(userId: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  const today = new Date().toISOString().split("T")[0];

  const { error } = await supabase.rpc("increment_daily_message_count", {
    p_user_id: userId,
    p_date: today,
  });

  if (error) {
    limitsLogger.warn("Error incrementing message count:", error);
  }
}

/**
 * Direct atomic rollback helper:
 * - validates `userId` via `parseCanonicalUserId` & optional `utcDate` as strict real calendar `YYYY-MM-DD` (throws `ValidationError`)
 * - verifies non-negative integer return from RPC (throws `ServiceUnavailableError` on DB error or malformed payload)
 */
export async function releaseDailyMessageQuota(userId: string, utcDate?: string): Promise<number> {
  const canonicalUserId = parseCanonicalUserId(userId);
  const targetDate =
    utcDate !== undefined ? assertValidUtcDate(utcDate) : new Date().toISOString().split("T")[0];

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.rpc("release_daily_message_quota", {
    p_user_id: canonicalUserId,
    p_date: targetDate,
  });

  if (error || typeof data !== "number" || !Number.isInteger(data) || data < 0) {
    limitsLogger.error("Error releasing daily message quota:", error ?? data);
    throw new ServiceUnavailableError("Unable to release daily message quota");
  }

  return data;
}

/**
 * Atomically checks and reserves one daily message quota slot in PostgreSQL.
 * Eliminates check-then-increment TOCTOU races across /api/chat-stream and /api/novelcrafter/*.
 */
export async function tryConsumeDailyMessageQuota(
  userId: string,
  preloadedLimits?: UserLimits
): Promise<DailyMessageQuotaConsumeResult> {
  const canonicalUserId = parseCanonicalUserId(userId);
  const limits = preloadedLimits ?? (await getUserLimits(canonicalUserId));

  if (limits.rank === "not_whitelisted") {
    return {
      allowed: false,
      count: 0,
      limit: 0,
      remaining: 0,
      rank: "not_whitelisted",
    };
  }

  if (
    !Number.isInteger(limits.daily_message_limit) ||
    limits.daily_message_limit < 0 ||
    limits.daily_message_limit > MAX_INT4
  ) {
    limitsLogger.error("Invalid daily_message_limit configured for rank:", {
      rank: limits.rank,
      dailyMessageLimit: limits.daily_message_limit,
    });
    return {
      allowed: false,
      count: 0,
      limit: 0,
      remaining: 0,
      rank: limits.rank,
    };
  }

  const consumedDate = new Date().toISOString().split("T")[0];
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.rpc("try_consume_daily_message_quota", {
    p_user_id: canonicalUserId,
    p_date: consumedDate,
    p_limit: limits.daily_message_limit,
  });

  const row = Array.isArray(data) ? data[0] : data;
  if (
    error ||
    !row ||
    typeof row !== "object" ||
    typeof row.allowed !== "boolean" ||
    typeof row.new_count !== "number" ||
    !Number.isInteger(row.new_count) ||
    row.new_count < 0 ||
    typeof row.remaining !== "number" ||
    !Number.isInteger(row.remaining) ||
    row.remaining < 0
  ) {
    limitsLogger.error("Error consuming daily message quota:", error ?? data);
    throw new ServiceUnavailableError("Unable to verify daily message quota");
  }

  if (!row.allowed) {
    return {
      allowed: false,
      count: row.new_count,
      limit: limits.daily_message_limit,
      remaining: 0,
      rank: limits.rank,
    };
  }

  let releasePromise: Promise<void> | null = null;
  const release = (): Promise<void> => {
    if (!releasePromise) {
      releasePromise = releaseDailyMessageQuota(canonicalUserId, consumedDate)
        .then(() => undefined)
        .catch((err: unknown) => {
          limitsLogger.error("Failed to release daily message quota:", err);
        });
    }
    return releasePromise;
  };

  return {
    allowed: true,
    count: row.new_count,
    limit: limits.daily_message_limit,
    remaining: row.remaining,
    rank: limits.rank,
    release,
  };
}

/**
 * Check if file size is within user's limit.
 */
export async function checkFileSize(
  userId: string,
  fileSizeBytes: number
): Promise<{ allowed: boolean; maxSizeMB: number; fileSizeMB: number }> {
  const limits = await getUserLimits(userId);
  const maxBytes = limits.max_file_size_mb * 1024 * 1024;
  const fileSizeMB = Math.round((fileSizeBytes / 1024 / 1024) * 100) / 100;

  return {
    allowed: fileSizeBytes <= maxBytes,
    maxSizeMB: limits.max_file_size_mb,
    fileSizeMB,
  };
}

const CONVERSATION_STORAGE_MULTIPLIER = 5;

/**
 * Get max total bytes allowed per conversation based on user's rank.
 */
export async function getConversationStorageLimit(userId: string): Promise<number> {
  const envOverride = process.env.ATTACH_MAX_TOTAL_BYTES_PER_CONV;
  if (envOverride) {
    const n = Number(envOverride);
    if (Number.isFinite(n) && n > 0) return Math.floor(n);
  }

  const limits = await getUserLimits(userId);
  return limits.max_file_size_mb * CONVERSATION_STORAGE_MULTIPLIER * 1024 * 1024;
}

/**
 * Check whether a user's rank permits using the specified model.
 */
export async function isModelAllowedForUser(userId: string, model: string): Promise<boolean> {
  const limits = await getUserLimits(userId);
  if (limits.rank === "not_whitelisted") {
    return false;
  }
  const normalizedModel = normalizeModelForApi(model);
  if (normalizedModel === MODEL_IDS.IMAGE_STUDIO || normalizedModel === MODEL_IDS.NOVELCRAFTER) {
    return true;
  }
  const coercedModel = coerceStoredModel(model);
  const canonicalAllowed = canonicalizeAllowedModels(limits.allowed_models ?? []);
  const allowedSet = new Set(canonicalAllowed);
  return allowedSet.has(model) || allowedSet.has(normalizedModel) || allowedSet.has(coercedModel);
}

/**
 * Enforce rank-based model access on the server.
 */
export async function assertModelAllowedForUser(
  userId: string,
  model: string,
  preloadedLimits?: UserLimits
): Promise<void> {
  const limits = preloadedLimits ?? (await getUserLimits(userId));
  if (limits.rank === "not_whitelisted") {
    throw new ForbiddenError("User account is not approved to access AI models");
  }
  const normalizedModel = normalizeModelForApi(model);
  if (normalizedModel === MODEL_IDS.IMAGE_STUDIO || normalizedModel === MODEL_IDS.NOVELCRAFTER) {
    return;
  }
  const coercedModel = coerceStoredModel(model);
  const canonicalAllowed = canonicalizeAllowedModels(limits.allowed_models ?? []);
  const allowedSet = new Set(canonicalAllowed);
  if (!allowedSet.has(model) && !allowedSet.has(normalizedModel) && !allowedSet.has(coercedModel)) {
    throw new ForbiddenError(`Model "${normalizedModel}" is not allowed for rank "${limits.rank}"`);
  }
}
