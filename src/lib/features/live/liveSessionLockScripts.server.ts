// /lib/features/live/liveSessionLockScripts.server.ts
// Shared types and atomic 1-RTT Redis Lua scripts for Live session coordination and Pending-Session Ledger.

import type { DailyLiveUsage } from "./liveQuota.server";
import type { LiveSessionMode } from "./liveTypes";

export type LiveClaimAction = "heartbeat" | "finalize" | "reconcile" | "reconcile_orphan";
export const LIVE_ACTIVE_TTL_SECONDS = 120;
export const LIVE_PENDING_TTL_SECONDS = 25 * 3600;

export const isLiveReconcileAction = (action: LiveClaimAction): boolean =>
  action === "reconcile" || action === "reconcile_orphan";

export function runMemoryLiveClaim(
  memActive: Map<string, { record: ActiveLiveSessionRecord; expiresAt: number }>,
  memPending: Map<string, { record: PendingLiveSessionRecord; expiresAt: number }>,
  userId: string,
  action: LiveClaimAction,
  sessionId: string,
  nowMs: number
): ClaimedUsageResult {
  if (action === "reconcile_orphan" && getValidMemEntry(memActive, userId, nowMs)) {
    return emptyLiveClaim("active_conflict");
  }
  const p = getValidMemEntry(memPending, userId, nowMs);
  if (!p) {
    if (action === "finalize" || isLiveReconcileAction(action)) {
      const a = memActive.get(userId);
      if (a && (isLiveReconcileAction(action) || a.record.sessionId === sessionId)) {
        memActive.delete(userId);
      }
    }
    return emptyLiveClaim("missing");
  }
  if ((action === "heartbeat" || action === "finalize") && p.sessionId !== sessionId) {
    return emptyLiveClaim("mismatch");
  }
  const claimed = computeClaimedSeconds(p, nowMs);
  if (action === "heartbeat") {
    p.lastAccountedAtMs = nowMs;
    p.totalClaimedSeconds += claimed;
    memPending.set(userId, { record: p, expiresAt: nowMs + LIVE_PENDING_TTL_SECONDS * 1000 });
    const aEntry = memActive.get(userId);
    if (aEntry && aEntry.record.sessionId === sessionId) {
      aEntry.expiresAt = nowMs + LIVE_ACTIVE_TTL_SECONDS * 1000;
    }
  } else {
    memPending.delete(userId);
    const aEntry = memActive.get(userId);
    if (aEntry && (isLiveReconcileAction(action) || aEntry.record.sessionId === p.sessionId)) {
      memActive.delete(userId);
    }
  }
  return {
    status: "ok",
    claimedSeconds: claimed,
    mode: p.mode,
    utcDate: p.utcDate,
    isByok: p.isByok,
    interactionId: p.interactionId,
    encryptedAuthToken: p.encryptedAuthToken,
  };
}

export function addSecondsToLiveUsage(
  usage: DailyLiveUsage,
  mode: LiveSessionMode,
  seconds: number
): DailyLiveUsage {
  if (seconds <= 0) return usage;
  return {
    ...usage,
    dictationSeconds: usage.dictationSeconds + (mode === "dictation" ? seconds : 0),
    live1Seconds: usage.live1Seconds + (mode === "live_1" ? seconds : 0),
    liveDuplexSeconds: usage.liveDuplexSeconds + (mode === "live_duplex" ? seconds : 0),
  };
}

export interface ActiveLiveSessionRecord {
  sessionId: string;
  mode: LiveSessionMode;
  interactionId?: string;
  startedAtMs: number;
}

export interface PendingLiveSessionRecord {
  sessionId: string;
  mode: LiveSessionMode;
  startedAtMs: number;
  lastAccountedAtMs: number;
  totalClaimedSeconds: number;
  maxDurationSeconds: number;
  isByok: boolean;
  utcDate: string;
  interactionId?: string;
  encryptedAuthToken?: string;
}

export interface ClaimedUsageResult {
  status: "ok" | "missing" | "mismatch" | "active_conflict";
  claimedSeconds: number;
  mode: LiveSessionMode | null;
  utcDate: string | null;
  isByok: boolean;
  interactionId?: string;
  encryptedAuthToken?: string;
}

export interface AcquireLiveSessionParams {
  sessionId: string;
  mode: LiveSessionMode;
  maxDurationSeconds: number;
  isByok: boolean;
  utcDate: string;
  interactionId?: string;
  encryptedAuthToken?: string;
  forceTakeover?: boolean;
  nowMs?: number;
}

export function parseLiveJsonRecord<T>(raw: unknown): T | null {
  if (!raw) return null;
  if (typeof raw === "object") return raw as T;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }
  return null;
}

export function getValidMemEntry<T>(
  map: Map<string, { record: T; expiresAt: number }>,
  key: string,
  nowMs: number
): T | null {
  const entry = map.get(key);
  if (!entry || entry.expiresAt <= nowMs) {
    map.delete(key);
    return null;
  }
  return entry.record;
}

export function computeClaimedSeconds(p: PendingLiveSessionRecord, nowMs: number): number {
  const elapsedMs = Math.max(0, nowMs - (p.lastAccountedAtMs || p.startedAtMs));
  const rem = Math.max(0, p.maxDurationSeconds - p.totalClaimedSeconds);
  return Math.min(elapsedMs > 0 ? Math.ceil(elapsedMs / 1000) : 0, rem);
}

export const emptyLiveClaim = (status: ClaimedUsageResult["status"]): ClaimedUsageResult => ({
  status,
  claimedSeconds: 0,
  mode: null,
  utcDate: null,
  isByok: false,
});

export const CLAIM_PENDING_LUA = `
local action = ARGV[1]
local reqSessionId = ARGV[2]
local nowMs = tonumber(ARGV[3]) or 0
local activeTtl = tonumber(ARGV[4]) or 120

if action == "reconcile_orphan" and redis.call("EXISTS", KEYS[2]) == 1 then
  return {"-2", "", "", "0", "", ""}
end

local pendingRaw = redis.call("GET", KEYS[1])
if not pendingRaw then
  if action == "finalize" or action == "reconcile" or action == "reconcile_orphan" then
    local aRaw = redis.call("GET", KEYS[2])
    if aRaw then
      local ok, a = pcall(cjson.decode, aRaw)
      if not ok or action == "reconcile" or action == "reconcile_orphan" or (a and a.sessionId == reqSessionId) then
        redis.call("DEL", KEYS[2])
      end
    end
  end
  return {"0", "", "", "0", "", ""}
end

local ok, p = pcall(cjson.decode, pendingRaw)
if not ok or not p then
  redis.call("DEL", KEYS[1])
  return {"0", "", "", "0", "", ""}
end

if (action == "heartbeat" or action == "finalize") and p.sessionId ~= reqSessionId then
  return {"-1", "", "", "0", "", ""}
end

local lastMs = tonumber(p.lastAccountedAtMs) or tonumber(p.startedAtMs) or nowMs
local elapsedMs = math.max(0, nowMs - lastMs)
local prevClaimed = tonumber(p.totalClaimedSeconds) or 0
local maxSec = tonumber(p.maxDurationSeconds) or 1800
local maxRem = math.max(0, maxSec - prevClaimed)
local rawSec = 0
if elapsedMs > 0 then
  rawSec = math.ceil(elapsedMs / 1000)
end
local claimed = math.min(rawSec, maxRem)

if action == "heartbeat" then
  p.lastAccountedAtMs = nowMs
  p.totalClaimedSeconds = prevClaimed + claimed
  redis.call("SET", KEYS[1], cjson.encode(p), "EX", 90000)
  local aRaw = redis.call("GET", KEYS[2])
  if aRaw then
    local aOk, a = pcall(cjson.decode, aRaw)
    if aOk and a and a.sessionId == reqSessionId then
      redis.call("EXPIRE", KEYS[2], activeTtl)
    end
  end
else
  redis.call("DEL", KEYS[1])
  local aRaw = redis.call("GET", KEYS[2])
  if aRaw then
    local aOk, a = pcall(cjson.decode, aRaw)
    if not aOk or action == "reconcile" or action == "reconcile_orphan" or (a and a.sessionId == p.sessionId) then
      redis.call("DEL", KEYS[2])
    end
  end
end

return {
  tostring(claimed),
  tostring(p.mode or ""),
  tostring(p.utcDate or ""),
  p.isByok and "1" or "0",
  tostring(p.interactionId or ""),
  tostring(p.encryptedAuthToken or "")
}
`;

export const ACQUIRE_LOCK_LUA = `
local forceTakeover = ARGV[1] == "1"
if not forceTakeover and redis.call("EXISTS", KEYS[1]) == 1 then
  return 0
end
local activeTtl = tonumber(ARGV[3]) or 120
local pendingTtl = tonumber(ARGV[5]) or 90000
redis.call("SET", KEYS[1], ARGV[2], "EX", activeTtl)
redis.call("SET", KEYS[2], ARGV[4], "EX", pendingTtl)
return 1
`;

export const UPDATE_METADATA_LUA = `
local targetSessionId = ARGV[1]
local interactionId = ARGV[2]
local encryptedAuthToken = ARGV[3]
local activeTtl = tonumber(ARGV[4]) or 120
local pendingTtl = tonumber(ARGV[5]) or 90000

local aRaw = redis.call("GET", KEYS[1])
local pRaw = redis.call("GET", KEYS[2])
if not aRaw or not pRaw then
  return 0
end

local aOk, a = pcall(cjson.decode, aRaw)
local pOk, p = pcall(cjson.decode, pRaw)
if not aOk or not pOk or not a or not p then
  return 0
end
if a.sessionId ~= targetSessionId or p.sessionId ~= targetSessionId then
  return 0
end

if interactionId ~= "" then
  a.interactionId = interactionId
  p.interactionId = interactionId
end
if encryptedAuthToken ~= "" then
  p.encryptedAuthToken = encryptedAuthToken
end

redis.call("SET", KEYS[1], cjson.encode(a), "EX", activeTtl)
redis.call("SET", KEYS[2], cjson.encode(p), "EX", pendingTtl)
return 1
`;

export const RELEASE_IF_MATCHES_LUA = `
local targetSessionId = ARGV[1]
local released = 0

local aRaw = redis.call("GET", KEYS[1])
if aRaw then
  local aOk, a = pcall(cjson.decode, aRaw)
  if aOk and a and a.sessionId == targetSessionId then
    redis.call("DEL", KEYS[1])
    released = 1
  end
end

local pRaw = redis.call("GET", KEYS[2])
if pRaw then
  local pOk, p = pcall(cjson.decode, pRaw)
  if pOk and p and p.sessionId == targetSessionId then
    redis.call("DEL", KEYS[2])
    released = 1
  end
end

return released
`;
