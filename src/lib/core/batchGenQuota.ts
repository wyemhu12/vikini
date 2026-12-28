// /lib/core/batchGenQuota.ts
// Batch generation quota management with Upstash Redis

import type { Redis } from "@upstash/redis";
import { getSharedRedis } from "./redis.server";
import { DEFAULT_IMAGE_BATCH_LIMITS, type BatchGenLimitConfig } from "./imageBatchLimits";
import { APPROVED_RANKS } from "@/lib/utils/constants";
import { logger } from "@/lib/utils/logger";
import { isPositiveInt, parseCanonicalUserId, parsePositiveInt } from "./brandedTypes";

const batchLogger = logger.withContext("batch-gen-quota");

// =====================================================================================
// Types & Re-exports
// =====================================================================================

export type { BatchGenLimitConfig };
export const BATCH_GEN_LIMITS = DEFAULT_IMAGE_BATCH_LIMITS;

export type BatchGenClaimResult =
  | { claimed: true; rollback: () => Promise<void> }
  | {
      claimed: false;
      reason: string;
      code:
        | "INVALID_BATCH_SIZE"
        | "BATCH_SIZE_EXCEEDS_RANK"
        | "BATCH_GEN_LIMIT_EXCEEDED"
        | "SERVICE_UNAVAILABLE";
    };

/**
 * Atomic 1-RTT claim: heals corrupted negative count, denies if current >= quota
 * (never leaving over-limit count behind), increments, and ensures daily TTL.
 * KEYS[1] = quota key, ARGV[1] = quota (positive int), ARGV[2] = ttlSeconds.
 * Returns {1, newCount} on success or {0, currentCount} when limit reached.
 */
export const CLAIM_BATCH_GEN_LUA = `
local quota = tonumber(ARGV[1])
local ttl = tonumber(ARGV[2]) or 86400
if not quota or quota <= 0 then
  return {0, 0}
end
local current = tonumber(redis.call("GET", KEYS[1])) or 0
if current < 0 then
  redis.call("SET", KEYS[1], 0, "EX", ttl)
  current = 0
end
if current >= quota then
  if redis.call("TTL", KEYS[1]) < 0 then
    redis.call("EXPIRE", KEYS[1], ttl)
  end
  return {0, current}
end
local nextVal = redis.call("INCR", KEYS[1])
if nextVal == 1 or redis.call("TTL", KEYS[1]) < 0 then
  redis.call("EXPIRE", KEYS[1], ttl)
end
return {1, nextVal}
`;

/**
 * Atomic 1-RTT rollback: strictly floors quota at 0 (never decrements missing or <= 0 keys).
 * KEYS[1] = quota key. Returns post-rollback non-negative integer count.
 */
export const ROLLBACK_BATCH_GEN_LUA = `
local raw = redis.call("GET", KEYS[1])
if not raw then
  return 0
end
local current = tonumber(raw) or 0
if current <= 0 then
  if current < 0 then
    local ttl = redis.call("TTL", KEYS[1])
    if ttl > 0 then
      redis.call("SET", KEYS[1], 0, "EX", ttl)
    else
      redis.call("DEL", KEYS[1])
    end
  end
  return 0
end
return redis.call("DECR", KEYS[1])
`;

function parseClaimLuaFlag(rawResult: unknown): 0 | 1 | null {
  if (!Array.isArray(rawResult) || rawResult.length < 2) return null;
  const flag = rawResult[0];
  if (flag === 1 || flag === "1") return 1;
  if (flag === 0 || flag === "0") return 0;
  return null;
}

// =====================================================================================
// Redis Client
// =====================================================================================

export function getRedis(): Redis | null {
  return getSharedRedis();
}

// =====================================================================================
// In-Memory Dev Fallback (m-37)
// =====================================================================================

const inMemoryQuotaStore = new Map<string, number>();

export function resetInMemoryQuotaStore(): void {
  inMemoryQuotaStore.clear();
}

function claimInMemoryFallback(key: string, quota: number): BatchGenClaimResult {
  if (!isPositiveInt(quota)) {
    return {
      claimed: false,
      reason: "Daily batch generation limit reached",
      code: "BATCH_GEN_LIMIT_EXCEEDED",
    };
  }

  const current = Math.max(0, inMemoryQuotaStore.get(key) ?? 0);
  if (current >= quota) {
    return {
      claimed: false,
      reason: "Daily batch generation limit reached",
      code: "BATCH_GEN_LIMIT_EXCEEDED",
    };
  }

  inMemoryQuotaStore.set(key, current + 1);

  let rolledBack = false;
  const rollback = async () => {
    if (rolledBack) return;
    rolledBack = true;
    const val = inMemoryQuotaStore.get(key) ?? 0;
    inMemoryQuotaStore.set(key, Math.max(0, val - 1));
  };

  return { claimed: true, rollback };
}

// =====================================================================================
// Helpers & Atomic Claim
// =====================================================================================

const DAY_TTL_SECONDS = 86400;

/**
 * Atomically claim a batch generation slot for a user.
 * Increments quota counter in Redis and immediately rolls back if limit exceeded.
 */
export async function tryClaimBatchGenSlot(
  userId: string,
  rank: string,
  batchSize: number,
  limitConfigOverride?: BatchGenLimitConfig
): Promise<BatchGenClaimResult> {
  if (!isPositiveInt(batchSize)) {
    return {
      claimed: false,
      reason: `Invalid batch size: ${batchSize}. Must be a positive integer`,
      code: "INVALID_BATCH_SIZE",
    };
  }

  const canonicalUserId = parseCanonicalUserId(userId);

  // Single image generations do not consume batch generation quota
  if (batchSize === 1) {
    return { claimed: true, rollback: async () => {} };
  }

  const isApproved = APPROVED_RANKS.has(rank);
  const failClosedLimit: BatchGenLimitConfig = BATCH_GEN_LIMITS.not_whitelisted ?? {
    maxBatchSize: 1,
    quotas: {},
  };
  const rankDefaultLimit = Object.hasOwn(BATCH_GEN_LIMITS, rank)
    ? BATCH_GEN_LIMITS[rank]
    : undefined;
  const config: BatchGenLimitConfig = !isApproved
    ? failClosedLimit
    : (limitConfigOverride ?? rankDefaultLimit ?? failClosedLimit);

  if (batchSize > config.maxBatchSize) {
    return {
      claimed: false,
      reason: `Batch size ${batchSize} exceeds rank limit (${config.maxBatchSize})`,
      code: "BATCH_SIZE_EXCEEDS_RANK",
    };
  }

  const quota = Object.hasOwn(config.quotas, batchSize) ? config.quotas[batchSize] : undefined;
  if (quota === undefined) {
    return {
      claimed: false,
      reason: `Batch size ${batchSize} not permitted for rank ${rank}`,
      code: "BATCH_SIZE_EXCEEDS_RANK",
    };
  }
  if (!isPositiveInt(quota)) {
    return {
      claimed: false,
      reason: "Daily batch generation limit reached",
      code: "BATCH_GEN_LIMIT_EXCEEDED",
    };
  }

  const today = new Date().toISOString().split("T")[0];
  const key = `batch-gen:${canonicalUserId}:${today}:${batchSize}`;

  const r = getRedis();
  if (!r) {
    if (process.env.NODE_ENV === "development") {
      return claimInMemoryFallback(key, quota);
    }
    return {
      claimed: false,
      reason: "Rate limiting service temporarily unavailable",
      code: "SERVICE_UNAVAILABLE",
    };
  }

  try {
    const rawResult = await r.eval(
      CLAIM_BATCH_GEN_LUA,
      [key],
      [String(quota), String(DAY_TTL_SECONDS)]
    );
    const flag = parseClaimLuaFlag(rawResult);
    if (flag === null) {
      batchLogger.error("Unexpected Redis Lua claim result:", rawResult);
      return {
        claimed: false,
        reason: "Rate limiting service error",
        code: "SERVICE_UNAVAILABLE",
      };
    }

    if (flag === 0) {
      return {
        claimed: false,
        reason: "Daily batch generation limit reached",
        code: "BATCH_GEN_LIMIT_EXCEEDED",
      };
    }

    let rolledBack = false;
    const rollback = async () => {
      if (rolledBack) return;
      rolledBack = true;
      try {
        await r.eval(ROLLBACK_BATCH_GEN_LUA, [key], []);
      } catch (e: unknown) {
        batchLogger.error("Rollback failed:", e);
      }
    };

    return { claimed: true, rollback };
  } catch (err: unknown) {
    batchLogger.error("Redis quota claim failed:", err);
    return {
      claimed: false,
      reason: "Rate limiting service error",
      code: "SERVICE_UNAVAILABLE",
    };
  }
}

/**
 * Legacy increment helper preserved for backwards compatibility.
 */
export async function incrementBatchGenUsage(userId: string, batchSize: number): Promise<number> {
  const canonicalUserId = parseCanonicalUserId(userId);
  const validBatchSize = parsePositiveInt(batchSize);

  const r = getRedis();
  if (!r) {
    batchLogger.warn("Redis unavailable, skipping batch gen usage tracking");
    return 0;
  }

  const today = new Date().toISOString().split("T")[0];
  const key = `batch-gen:${canonicalUserId}:${today}:${validBatchSize}`;

  try {
    const count = await r.incr(key);
    if (count === 1) {
      await r.expire(key, DAY_TTL_SECONDS);
    }
    return count;
  } catch (err: unknown) {
    batchLogger.error("Failed to increment batch gen usage:", err);
    return 0;
  }
}
