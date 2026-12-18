import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  acquireLiveSession,
  claimUsageAndSyncDb,
  getActiveLiveSession,
  reconcilePendingLiveSession,
  releaseLiveSessionIfMatches,
  resetLiveSessionLocksForTests,
  resolveUsageWithPendingDisplayEstimate,
  updateLiveSessionMetadata,
} from "./liveSessionLock.server";
import {
  ACQUIRE_LOCK_LUA,
  CLAIM_PENDING_LUA,
  RELEASE_IF_MATCHES_LUA,
  UPDATE_METADATA_LUA,
} from "./liveSessionLockScripts.server";
import { resetSharedRedisForTests } from "@/lib/core/redis.server";
import { ServiceUnavailableError } from "@/lib/utils/errors";

const recordDailyLiveUsageMock = vi.fn().mockResolvedValue(undefined);

vi.mock("./liveQuota.server", async () => {
  const actual = await vi.importActual<typeof import("./liveQuota.server")>("./liveQuota.server");
  return {
    ...actual,
    recordDailyLiveUsage: (...args: unknown[]) => recordDailyLiveUsageMock(...args),
  };
});

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    withContext: () => ({
      warn: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
    }),
  },
}));

const store = new Map<string, string>();
let shouldThrowRedis = false;
let useNullRedis = false;

function evalClaimLua(keys: string[], args: string[]) {
  const [pKey, aKey] = keys;
  const [action, reqSessionId, nowStr] = args;
  const nowMs = Number(nowStr);
  if (action === "reconcile_orphan" && store.has(aKey)) {
    return ["-2", "", "", "0", "", ""];
  }
  const rawPending = store.get(pKey);
  if (!rawPending) {
    if (action === "finalize" || action === "reconcile" || action === "reconcile_orphan") {
      const rawActive = store.get(aKey);
      if (rawActive) {
        const a = JSON.parse(rawActive) as { sessionId: string };
        if (
          action === "reconcile" ||
          action === "reconcile_orphan" ||
          a.sessionId === reqSessionId
        ) {
          store.delete(aKey);
        }
      }
    }
    return ["0", "", "", "0", "", ""];
  }
  const p = JSON.parse(rawPending) as {
    sessionId: string;
    mode: string;
    startedAtMs: number;
    lastAccountedAtMs: number;
    totalClaimedSeconds: number;
    maxDurationSeconds: number;
    isByok: boolean;
    utcDate: string;
    interactionId?: string;
    encryptedAuthToken?: string;
  };
  if ((action === "heartbeat" || action === "finalize") && p.sessionId !== reqSessionId) {
    return ["-1", "", "", "0", "", ""];
  }
  const elapsedMs = Math.max(0, nowMs - p.lastAccountedAtMs);
  const maxRem = Math.max(0, p.maxDurationSeconds - p.totalClaimedSeconds);
  const claimed = Math.min(elapsedMs > 0 ? Math.ceil(elapsedMs / 1000) : 0, maxRem);

  if (action === "heartbeat") {
    p.lastAccountedAtMs = nowMs;
    p.totalClaimedSeconds += claimed;
    store.set(pKey, JSON.stringify(p));
  } else {
    store.delete(pKey);
    const rawActive = store.get(aKey);
    if (rawActive) {
      const a = JSON.parse(rawActive) as { sessionId: string };
      if (action === "reconcile" || action === "reconcile_orphan" || a.sessionId === p.sessionId) {
        store.delete(aKey);
      }
    }
  }
  return [
    String(claimed),
    p.mode,
    p.utcDate,
    p.isByok ? "1" : "0",
    p.interactionId ?? "",
    p.encryptedAuthToken ?? "",
  ];
}

function makeRedisMock() {
  return {
    get: vi.fn(async (key: string) => {
      if (shouldThrowRedis) throw new Error("Redis connection lost");
      return store.get(key) ?? null;
    }),
    set: vi.fn(async (key: string, value: string) => {
      if (shouldThrowRedis) throw new Error("Redis connection lost");
      store.set(key, value);
      return "OK";
    }),
    eval: vi.fn(async (script: string, keys: string[], args: string[]) => {
      if (shouldThrowRedis) throw new Error("Redis connection lost");
      if (script === CLAIM_PENDING_LUA) return evalClaimLua(keys, args);
      if (script === ACQUIRE_LOCK_LUA) {
        const [aKey, pKey] = keys;
        const [forceTakeover, activeJson, , pendingJson] = args;
        if (forceTakeover !== "1" && store.has(aKey)) return 0;
        store.set(aKey, activeJson);
        store.set(pKey, pendingJson);
        return 1;
      }
      if (script === UPDATE_METADATA_LUA) {
        const [aKey, pKey] = keys;
        const [targetId, interactionId, encryptedAuthToken] = args;
        const aRaw = store.get(aKey);
        const pRaw = store.get(pKey);
        if (!aRaw || !pRaw) return 0;
        const a = JSON.parse(aRaw) as { sessionId: string; interactionId?: string };
        const p = JSON.parse(pRaw) as {
          sessionId: string;
          interactionId?: string;
          encryptedAuthToken?: string;
        };
        if (a.sessionId !== targetId || p.sessionId !== targetId) return 0;
        if (interactionId) {
          a.interactionId = interactionId;
          p.interactionId = interactionId;
        }
        if (encryptedAuthToken) p.encryptedAuthToken = encryptedAuthToken;
        store.set(aKey, JSON.stringify(a));
        store.set(pKey, JSON.stringify(p));
        return 1;
      }
      if (script === RELEASE_IF_MATCHES_LUA) {
        const [aKey, pKey] = keys;
        const [targetId] = args;
        let released = 0;
        const aRaw = store.get(aKey);
        if (aRaw && (JSON.parse(aRaw) as { sessionId: string }).sessionId === targetId) {
          store.delete(aKey);
          released = 1;
        }
        const pRaw = store.get(pKey);
        if (pRaw && (JSON.parse(pRaw) as { sessionId: string }).sessionId === targetId) {
          store.delete(pKey);
          released = 1;
        }
        return released;
      }
      throw new Error("Unexpected script");
    }),
  };
}

const redisMock = makeRedisMock();

vi.mock("@/lib/core/redis.server", () => ({
  getSharedRedis: () => (useNullRedis ? null : redisMock),
  resetSharedRedisForTests: vi.fn(),
}));

describe("liveSessionLock.server (Atomic Lua & Read-Only Estimate)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetSharedRedisForTests();
    resetLiveSessionLocksForTests();
    store.clear();
    shouldThrowRedis = false;
    useNullRedis = false;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("TC-USG-01 & NP-03: prevents double-billing on concurrent finalize calls", async () => {
    const startMs = 1_700_000_000_000;
    expect(
      await acquireLiveSession("u@test.com", {
        sessionId: "sess-1",
        mode: "live_1",
        maxDurationSeconds: 300,
        isByok: false,
        utcDate: "2026-12-17",
        nowMs: startMs,
      })
    ).toBe(true);

    const endMs = startMs + 30_000;
    const [r1, r2] = await Promise.all([
      claimUsageAndSyncDb({
        userId: "u@test.com",
        sessionId: "sess-1",
        action: "finalize",
        nowMs: endMs,
      }),
      claimUsageAndSyncDb({
        userId: "u@test.com",
        sessionId: "sess-1",
        action: "finalize",
        nowMs: endMs,
      }),
    ]);

    expect(r1.claimedSeconds + r2.claimedSeconds).toBe(30);
    expect(recordDailyLiveUsageMock).toHaveBeenCalledTimes(1);
    expect(recordDailyLiveUsageMock).toHaveBeenCalledWith(
      expect.objectContaining({ mode: "live_1", seconds: 30 })
    );
    expect(await getActiveLiveSession("u@test.com")).toBeNull();
  });

  it("NP-B02-1, NP-B02-3, NP-B02-4: enforces atomic SET NX, orphan-only guard, and conditional metadata/release", async () => {
    const startMs = 1_700_000_000_000;
    const [a1, a2] = await Promise.all([
      acquireLiveSession("u@test.com", {
        sessionId: "sess-A",
        mode: "live_1",
        maxDurationSeconds: 300,
        isByok: false,
        utcDate: "2026-12-18",
        nowMs: startMs,
      }),
      acquireLiveSession("u@test.com", {
        sessionId: "sess-B",
        mode: "live_1",
        maxDurationSeconds: 300,
        isByok: false,
        utcDate: "2026-12-18",
        nowMs: startMs,
      }),
    ]);
    expect([a1, a2].filter(Boolean)).toHaveLength(1);

    // NP-B02-4: onlyIfNoActive returns active_conflict without deleting sess-A
    const conflictClaim = await reconcilePendingLiveSession("u@test.com", startMs + 5_000, {
      onlyIfNoActive: true,
    });
    expect(conflictClaim.status).toBe("active_conflict");
    expect(store.has("live:active:u@test.com")).toBe(true);
    expect(store.has("live:pending:u@test.com")).toBe(true);

    // Metadata update succeeds for matching session and preserves encryptedAuthToken
    expect(
      await updateLiveSessionMetadata("u@test.com", "sess-A", {
        interactionId: "int-A",
        encryptedAuthToken: "sealed-tok-A",
      })
    ).toBe(true);
    expect(
      await updateLiveSessionMetadata("u@test.com", "sess-other", {
        interactionId: "int-other",
      })
    ).toBe(false);

    // Force takeover reconciles and returns encryptedAuthToken
    const prevClaim = await reconcilePendingLiveSession("u@test.com", startMs + 10_000, {
      onlyIfNoActive: false,
    });
    expect(prevClaim.status).toBe("ok");
    expect(prevClaim.interactionId).toBe("int-A");
    expect(prevClaim.encryptedAuthToken).toBe("sealed-tok-A");

    expect(
      await acquireLiveSession("u@test.com", {
        sessionId: "sess-new",
        mode: "live_duplex",
        maxDurationSeconds: 600,
        isByok: true,
        utcDate: "2026-12-18",
        forceTakeover: true,
        nowMs: startMs + 10_000,
      })
    ).toBe(true);

    // NP-B02-3: releasing sess-old must NOT delete sess-new
    expect(await releaseLiveSessionIfMatches("u@test.com", "sess-A")).toBe(false);
    expect((await getActiveLiveSession("u@test.com"))?.sessionId).toBe("sess-new");
    expect(await releaseLiveSessionIfMatches("u@test.com", "sess-new")).toBe(true);
    expect(await getActiveLiveSession("u@test.com")).toBeNull();
  });

  it("enforces same atomic guards in in-memory fallback when Redis is null", async () => {
    useNullRedis = true;
    const startMs = 1_700_000_000_000;
    expect(
      await acquireLiveSession("u@mem.com", {
        sessionId: "mem-1",
        mode: "live_1",
        maxDurationSeconds: 300,
        isByok: false,
        utcDate: "2026-12-18",
        nowMs: startMs,
      })
    ).toBe(true);
    expect(
      await acquireLiveSession("u@mem.com", {
        sessionId: "mem-2",
        mode: "live_1",
        maxDurationSeconds: 300,
        isByok: false,
        utcDate: "2026-12-18",
        nowMs: startMs,
      })
    ).toBe(false);
    const conflict = await reconcilePendingLiveSession("u@mem.com", startMs + 1_000, {
      onlyIfNoActive: true,
    });
    expect(conflict.status).toBe("active_conflict");
    expect((await getActiveLiveSession("u@mem.com", startMs + 1_000))?.sessionId).toBe("mem-1");
  });

  it("TC-TOK-05: estimates active session read-only without deleting live:pending, and reconciles when expired", async () => {
    const startMs = 1_700_000_000_000;
    await acquireLiveSession("u@test.com", {
      sessionId: "sess-a",
      mode: "live_1",
      maxDurationSeconds: 300,
      isByok: false,
      utcDate: "2026-12-17",
      nowMs: startMs,
    });

    const display = await resolveUsageWithPendingDisplayEstimate(
      "u@test.com",
      async () => ({
        utcDate: "2026-12-17",
        dictationSeconds: 0,
        live1Seconds: 60,
        liveDuplexSeconds: 0,
      }),
      startMs + 25_000
    );
    expect(display.live1Seconds).toBe(85);
    expect(store.has("live:pending:u@test.com")).toBe(true);
    expect(recordDailyLiveUsageMock).not.toHaveBeenCalled();

    // Simulate active lock expiring while client skipped /usage
    store.delete("live:active:u@test.com");
    await reconcilePendingLiveSession("u@test.com", startMs + 45_000);
    expect(recordDailyLiveUsageMock).toHaveBeenCalledWith(
      expect.objectContaining({ mode: "live_1", seconds: 45 })
    );
    expect(store.has("live:pending:u@test.com")).toBe(false);
  });

  it("skips DB RPC for BYOK sessions and fails closed (503) when Redis throws", async () => {
    const startMs = 1_700_000_000_000;
    await acquireLiveSession("u@test.com", {
      sessionId: "sess-byok",
      mode: "live_duplex",
      maxDurationSeconds: 1800,
      isByok: true,
      utcDate: "2026-12-17",
      nowMs: startMs,
    });

    const res = await claimUsageAndSyncDb({
      userId: "u@test.com",
      sessionId: "sess-byok",
      action: "finalize",
      nowMs: startMs + 20_000,
    });
    expect(res.claimedSeconds).toBe(20);
    expect(recordDailyLiveUsageMock).not.toHaveBeenCalled();

    shouldThrowRedis = true;
    await expect(getActiveLiveSession("u@test.com")).rejects.toBeInstanceOf(
      ServiceUnavailableError
    );
  });
});
