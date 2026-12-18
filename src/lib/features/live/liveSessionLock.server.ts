// /lib/features/live/liveSessionLock.server.ts
// Redis atomic session lock (dictation + live) and single-Lua Pending-Session Ledger.

import type { Redis } from "@upstash/redis";
import { getSharedRedis } from "@/lib/core/redis.server";
import { ServiceUnavailableError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import { getUtcDateString, recordDailyLiveUsage, type DailyLiveUsage } from "./liveQuota.server";
import {
  ACQUIRE_LOCK_LUA,
  CLAIM_PENDING_LUA,
  LIVE_ACTIVE_TTL_SECONDS,
  LIVE_PENDING_TTL_SECONDS,
  RELEASE_IF_MATCHES_LUA,
  UPDATE_METADATA_LUA,
  addSecondsToLiveUsage,
  computeClaimedSeconds,
  emptyLiveClaim,
  getValidMemEntry,
  parseLiveJsonRecord,
  runMemoryLiveClaim,
  type AcquireLiveSessionParams,
  type ActiveLiveSessionRecord,
  type ClaimedUsageResult,
  type LiveClaimAction,
  type PendingLiveSessionRecord,
} from "./liveSessionLockScripts.server";
import type { LiveSessionMode } from "./liveTypes";

export type {
  AcquireLiveSessionParams,
  ActiveLiveSessionRecord,
  ClaimedUsageResult,
  PendingLiveSessionRecord,
};

const lockLogger = logger.withContext("liveSessionLock");
const activeKey = (userId: string) => `live:active:${userId}`;
const pendingKey = (userId: string) => `live:pending:${userId}`;

const memActive = new Map<string, { record: ActiveLiveSessionRecord; expiresAt: number }>();
const memPending = new Map<string, { record: PendingLiveSessionRecord; expiresAt: number }>();

export function resetLiveSessionLocksForTests(): void {
  memActive.clear();
  memPending.clear();
}

function getRedisOrFailClosed(): Redis | null {
  const redis = getSharedRedis();
  if (!redis && process.env.NODE_ENV === "production") {
    throw new ServiceUnavailableError("Live session coordination unavailable");
  }
  return redis;
}

async function syncClaimToDb(
  userId: string,
  claim: ClaimedUsageResult,
  nowMs: number
): Promise<ClaimedUsageResult> {
  if (claim.status === "ok" && claim.claimedSeconds > 0 && claim.mode && !claim.isByok) {
    await recordDailyLiveUsage({
      userId,
      mode: claim.mode,
      seconds: claim.claimedSeconds,
      utcDate: claim.utcDate ?? getUtcDateString(new Date(nowMs)),
      isByok: claim.isByok,
    });
  }
  return claim;
}

async function evalRedis(
  redis: Redis,
  script: string,
  userId: string,
  args: string[],
  errLabel: string
): Promise<unknown> {
  try {
    return await redis.eval(script, [activeKey(userId), pendingKey(userId)], args);
  } catch (err: unknown) {
    lockLogger.error(errLabel, err);
    throw new ServiceUnavailableError("Live session coordination error");
  }
}

async function runAtomicClaim(
  userId: string,
  action: LiveClaimAction,
  sessionId: string,
  nowMs: number
): Promise<ClaimedUsageResult> {
  const redis = getRedisOrFailClosed();
  if (!redis) return runMemoryLiveClaim(memActive, memPending, userId, action, sessionId, nowMs);
  try {
    const rawResult = (await redis.eval(
      CLAIM_PENDING_LUA,
      [pendingKey(userId), activeKey(userId)],
      [action, sessionId, String(nowMs), String(LIVE_ACTIVE_TTL_SECONDS)]
    )) as unknown[];
    const rawClaimed = Number(rawResult?.[0] ?? 0);
    if (rawClaimed === -2) return emptyLiveClaim("active_conflict");
    if (rawClaimed === -1) return emptyLiveClaim("mismatch");
    const modeStr = String(rawResult?.[1] ?? "");
    if (!modeStr) return emptyLiveClaim("missing");
    return {
      status: "ok",
      claimedSeconds: Math.max(0, rawClaimed),
      mode: modeStr as LiveSessionMode,
      utcDate: String(rawResult?.[2] ?? "") || getUtcDateString(new Date(nowMs)),
      isByok: String(rawResult?.[3] ?? "0") === "1",
      interactionId: String(rawResult?.[4] ?? "") || undefined,
      encryptedAuthToken: String(rawResult?.[5] ?? "") || undefined,
    };
  } catch (err: unknown) {
    lockLogger.error("Redis atomic claim failed:", err);
    throw new ServiceUnavailableError("Live session coordination error");
  }
}

export async function getActiveLiveSession(
  userId: string,
  nowMs: number = Date.now()
): Promise<ActiveLiveSessionRecord | null> {
  const redis = getRedisOrFailClosed();
  if (!redis) return getValidMemEntry(memActive, userId, nowMs);
  try {
    return parseLiveJsonRecord<ActiveLiveSessionRecord>(await redis.get(activeKey(userId)));
  } catch (err: unknown) {
    lockLogger.error("Failed to read active live session:", err);
    throw new ServiceUnavailableError("Live session coordination error");
  }
}

export async function acquireLiveSession(
  userId: string,
  params: AcquireLiveSessionParams
): Promise<boolean> {
  const nowMs = params.nowMs ?? Date.now();
  const forceTakeover = Boolean(params.forceTakeover);
  const activeRecord: ActiveLiveSessionRecord = {
    sessionId: params.sessionId,
    mode: params.mode,
    interactionId: params.interactionId,
    startedAtMs: nowMs,
  };
  const pendingRecord: PendingLiveSessionRecord = {
    sessionId: params.sessionId,
    mode: params.mode,
    startedAtMs: nowMs,
    lastAccountedAtMs: nowMs,
    totalClaimedSeconds: 0,
    maxDurationSeconds: params.maxDurationSeconds,
    isByok: params.isByok,
    utcDate: params.utcDate,
    interactionId: params.interactionId,
    encryptedAuthToken: params.encryptedAuthToken,
  };
  const redis = getRedisOrFailClosed();
  if (!redis) {
    if (!forceTakeover && getValidMemEntry(memActive, userId, nowMs)) return false;
    memActive.set(userId, {
      record: activeRecord,
      expiresAt: nowMs + LIVE_ACTIVE_TTL_SECONDS * 1000,
    });
    memPending.set(userId, {
      record: pendingRecord,
      expiresAt: nowMs + LIVE_PENDING_TTL_SECONDS * 1000,
    });
    return true;
  }
  const res = await evalRedis(
    redis,
    ACQUIRE_LOCK_LUA,
    userId,
    [
      forceTakeover ? "1" : "0",
      JSON.stringify(activeRecord),
      String(LIVE_ACTIVE_TTL_SECONDS),
      JSON.stringify(pendingRecord),
      String(LIVE_PENDING_TTL_SECONDS),
    ],
    "Failed to acquire live session:"
  );
  return Number(res) === 1;
}

export async function updateLiveSessionMetadata(
  userId: string,
  sessionId: string,
  meta: { interactionId?: string; encryptedAuthToken?: string },
  nowMs: number = Date.now()
): Promise<boolean> {
  const redis = getRedisOrFailClosed();
  if (!redis) {
    const a = getValidMemEntry(memActive, userId, nowMs);
    const p = getValidMemEntry(memPending, userId, nowMs);
    if (!a || !p || a.sessionId !== sessionId || p.sessionId !== sessionId) return false;
    if (meta.interactionId) {
      a.interactionId = meta.interactionId;
      p.interactionId = meta.interactionId;
    }
    if (meta.encryptedAuthToken) p.encryptedAuthToken = meta.encryptedAuthToken;
    memActive.set(userId, { record: a, expiresAt: nowMs + LIVE_ACTIVE_TTL_SECONDS * 1000 });
    memPending.set(userId, { record: p, expiresAt: nowMs + LIVE_PENDING_TTL_SECONDS * 1000 });
    return true;
  }
  const res = await evalRedis(
    redis,
    UPDATE_METADATA_LUA,
    userId,
    [
      sessionId,
      meta.interactionId ?? "",
      meta.encryptedAuthToken ?? "",
      String(LIVE_ACTIVE_TTL_SECONDS),
      String(LIVE_PENDING_TTL_SECONDS),
    ],
    "Failed to update live session metadata:"
  );
  return Number(res) === 1;
}

export async function releaseLiveSessionIfMatches(
  userId: string,
  sessionId: string
): Promise<boolean> {
  const redis = getRedisOrFailClosed();
  if (!redis) {
    let released = false;
    if (memActive.get(userId)?.record.sessionId === sessionId) {
      memActive.delete(userId);
      released = true;
    }
    if (memPending.get(userId)?.record.sessionId === sessionId) {
      memPending.delete(userId);
      released = true;
    }
    return released;
  }
  const res = await evalRedis(
    redis,
    RELEASE_IF_MATCHES_LUA,
    userId,
    [sessionId],
    "Failed to release live session:"
  );
  return Number(res) === 1;
}

export async function claimUsageAndSyncDb(params: {
  userId: string;
  sessionId: string;
  action: "heartbeat" | "finalize";
  nowMs?: number;
}): Promise<ClaimedUsageResult> {
  const nowMs = params.nowMs ?? Date.now();
  return syncClaimToDb(
    params.userId,
    await runAtomicClaim(params.userId, params.action, params.sessionId, nowMs),
    nowMs
  );
}

export async function reconcilePendingLiveSession(
  userId: string,
  nowMs: number = Date.now(),
  options?: { onlyIfNoActive?: boolean }
): Promise<ClaimedUsageResult> {
  const action: LiveClaimAction = options?.onlyIfNoActive ? "reconcile_orphan" : "reconcile";
  return syncClaimToDb(userId, await runAtomicClaim(userId, action, "", nowMs), nowMs);
}

/** Read-only estimate for /api/features/limits; reconciles expired pending sessions without mutating active ones. */
export async function resolveUsageWithPendingDisplayEstimate(
  userId: string,
  fetchBaseUsage: () => Promise<DailyLiveUsage>,
  nowMs: number = Date.now()
): Promise<DailyLiveUsage> {
  const redis = getSharedRedis();
  let active: ActiveLiveSessionRecord | null = null;
  let pending: PendingLiveSessionRecord | null = null;
  try {
    if (!redis) {
      if (process.env.NODE_ENV === "production") return fetchBaseUsage();
      active = getValidMemEntry(memActive, userId, nowMs);
      pending = getValidMemEntry(memPending, userId, nowMs);
    } else {
      const [rawActive, rawPending] = await Promise.all([
        redis.get(activeKey(userId)),
        redis.get(pendingKey(userId)),
      ]);
      active = parseLiveJsonRecord<ActiveLiveSessionRecord>(rawActive);
      pending = parseLiveJsonRecord<PendingLiveSessionRecord>(rawPending);
    }
  } catch (err: unknown) {
    lockLogger.warn("Read-only pending estimate skipped due to Redis error:", err);
    return fetchBaseUsage();
  }
  if (pending && (!active || active.sessionId !== pending.sessionId)) {
    await reconcilePendingLiveSession(userId, nowMs, { onlyIfNoActive: true });
    return fetchBaseUsage();
  }
  const baseUsage = await fetchBaseUsage();
  if (
    pending &&
    active &&
    active.sessionId === pending.sessionId &&
    !pending.isByok &&
    pending.utcDate === baseUsage.utcDate
  ) {
    return addSecondsToLiveUsage(baseUsage, pending.mode, computeClaimedSeconds(pending, nowMs));
  }
  return baseUsage;
}
