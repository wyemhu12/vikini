import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as fc from "fast-check";
import { Redis } from "@upstash/redis";
import * as limits from "./limits";
import { resetSharedRedisForTests } from "./redis.server";
import {
  ForbiddenError,
  ServiceUnavailableError,
  UserBlockedError,
  ValidationError,
} from "@/lib/utils/errors";

const rpcMock = vi.fn();

type QueryResult = { data: unknown; error: { message: string } | null };
const tableResults: Record<string, QueryResult> = {};

/** Minimal chainable query builder: every call resolves to the table's configured result. */
function builderFor(table: string) {
  const result = () => Promise.resolve(tableResults[table] ?? { data: null, error: null });
  const builder: Record<string, unknown> = {};
  for (const m of ["select", "eq", "update", "upsert"]) builder[m] = () => builder;
  builder.order = result;
  builder.maybeSingle = result;
  builder.then = (resolve: (v: QueryResult) => unknown) => result().then(resolve);
  return builder;
}

vi.mock("./supabase.server", () => ({
  getSupabaseAdmin: () => ({
    rpc: rpcMock,
    from: (table: string) => builderFor(table),
  }),
}));

const mockRedisClient = {
  get: vi.fn().mockResolvedValue(null),
  setex: vi.fn().mockResolvedValue("OK"),
  del: vi.fn().mockResolvedValue(1),
};

// Mock Redis (shared singleton imported via redis.server.ts)
vi.mock("@upstash/redis", () => ({
  Redis: vi.fn().mockImplementation(function () {
    return mockRedisClient;
  }),
}));

// Mock logger
vi.mock("@/lib/utils/logger", () => ({
  logger: {
    withContext: () => ({
      warn: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
    }),
  },
}));

describe("incrementDailyMessageCount", () => {
  const fixedDate = new Date("2024-05-01T12:00:00Z");

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(fixedDate);
    rpcMock.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("calls RPC with correct user_id and today's date", async () => {
    rpcMock.mockResolvedValue({ data: null, error: null });

    await limits.incrementDailyMessageCount("user-123");

    expect(rpcMock).toHaveBeenCalledWith("increment_daily_message_count", {
      p_user_id: "user-123",
      p_date: "2024-05-01",
    });
  });

  it("handles RPC error gracefully without throwing", async () => {
    rpcMock.mockResolvedValue({
      data: null,
      error: { message: "DB connection failed" },
    });

    // Should not throw - function logs warning internally
    await expect(limits.incrementDailyMessageCount("user-123")).resolves.toBeUndefined();

    expect(rpcMock).toHaveBeenCalledTimes(1);
  });
});

// =====================================================================================
// Fail-closed behavior
// =====================================================================================

const BASIC_ROW = {
  rank: "basic",
  daily_message_limit: 100,
  max_file_size_mb: 10,
  features: { web_search: true, unlimited_gems: true },
  allowed_models: ["gemini-2.5-flash"],
};
const PRO_ROW = { ...BASIC_ROW, rank: "pro", daily_message_limit: 500 };

function setProfile(profile: unknown, error: QueryResult["error"] = null) {
  tableResults.profiles = { data: profile, error };
}
function setRankConfigs(rows: unknown[], error: QueryResult["error"] = null) {
  tableResults.rank_configs = { data: rows, error };
}
const profile = (rank: string, is_blocked = false) => ({
  id: "u@x.com",
  email: "u@x.com",
  rank,
  is_blocked,
});

describe("fail-closed limits", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetSharedRedisForTests();
    mockRedisClient.get.mockResolvedValue(null);
    for (const k of Object.keys(tableResults)) delete tableResults[k];
    // Mirrors production today: no "not_whitelisted" row in rank_configs
    setRankConfigs([BASIC_ROW, PRO_ROW]);
    tableResults.daily_message_counts = { data: { count: 3 }, error: null };
  });

  describe("getUserProfileStrict / getUserProfile", () => {
    it("throws 503 on database error, while the legacy helper returns null", async () => {
      setProfile(null, { message: "connection reset" });
      await expect(limits.getUserProfileStrict("u@x.com")).rejects.toBeInstanceOf(
        ServiceUnavailableError
      );
      await expect(limits.getUserProfile("u@x.com")).resolves.toBeNull();
    });

    it("returns null only when the row is missing", async () => {
      setProfile(null);
      await expect(limits.getUserProfileStrict("u@x.com")).resolves.toBeNull();
    });
  });

  describe("getRankConfig", () => {
    it("denies not_whitelisted when its config row is missing (never falls back to basic)", async () => {
      const cfg = await limits.getRankConfig("not_whitelisted");
      expect(cfg.rank).toBe("not_whitelisted");
      expect(cfg.daily_message_limit).toBe(0);
      expect(cfg.max_file_size_mb).toBe(0);
      expect(cfg.features.web_search).toBe(false);
    });

    it("denies unknown ranks", async () => {
      expect((await limits.getRankConfig("superuser")).daily_message_limit).toBe(0);
    });

    it("falls back to basic only for approved ranks", async () => {
      setRankConfigs([BASIC_ROW]);
      expect((await limits.getRankConfig("admin")).daily_message_limit).toBe(100);
    });

    it("throws 503 when rank configs cannot be loaded", async () => {
      setRankConfigs([], { message: "timeout" });
      await expect(limits.getRankConfig("basic")).rejects.toBeInstanceOf(ServiceUnavailableError);
    });
  });

  describe("getUserLimits", () => {
    it("keeps a pending user pending even though their config row is missing", async () => {
      setProfile(profile("not_whitelisted"));
      const l = await limits.getUserLimits("u@x.com");
      expect(l.rank).toBe("not_whitelisted");
      expect(l.daily_message_limit).toBe(0);
    });

    it("treats a missing profile as unapproved", async () => {
      setProfile(null);
      const l = await limits.getUserLimits("u@x.com");
      expect(l.rank).toBe("not_whitelisted");
      expect(l.max_file_size_mb).toBe(0);
    });

    it("throws UserBlockedError for blocked users", async () => {
      setProfile(profile("pro", true));
      await expect(limits.getUserLimits("u@x.com")).rejects.toBeInstanceOf(UserBlockedError);
    });

    it("throws 503 instead of granting basic limits on database error", async () => {
      setProfile(null, { message: "down" });
      await expect(limits.getUserLimits("u@x.com")).rejects.toBeInstanceOf(ServiceUnavailableError);
    });

    it("takes the rank from the profile", async () => {
      setProfile(profile("pro"));
      const l = await limits.getUserLimits("u@x.com");
      expect(l.rank).toBe("pro");
      expect(l.daily_message_limit).toBe(500);
    });
  });

  describe("checkDailyMessageLimit", () => {
    it("reports rank not_whitelisted so chat-stream blocks pending users", async () => {
      setProfile(profile("not_whitelisted"));
      const status = await limits.checkDailyMessageLimit("u@x.com");
      expect(status.rank).toBe("not_whitelisted");
      expect(status.canSend).toBe(false);
    });

    it("computes remaining quota for approved users", async () => {
      setProfile(profile("basic"));
      const status = await limits.checkDailyMessageLimit("u@x.com");
      expect(status).toMatchObject({ count: 3, limit: 100, remaining: 97, canSend: true });
    });

    it("throws 503 when the counter cannot be read", async () => {
      setProfile(profile("basic"));
      tableResults.daily_message_counts = { data: null, error: { message: "down" } };
      await expect(limits.checkDailyMessageLimit("u@x.com")).rejects.toBeInstanceOf(
        ServiceUnavailableError
      );
    });

    it("skips getUserLimits DB lookup when preloadedLimits is provided", async () => {
      setProfile(null, { message: "should not query profiles" });
      const status = await limits.checkDailyMessageLimit("u@x.com", {
        ...PRO_ROW,
        rank: "pro",
        userId: "u@x.com",
        email: "u@x.com",
      });
      expect(status).toMatchObject({
        count: 3,
        limit: 500,
        remaining: 497,
        canSend: true,
        rank: "pro",
      });
    });
  });

  describe("legacy research helpers removed (T6)", () => {
    it("does not export removed research quota helpers", () => {
      const claimKey = ["tryClaim", "Research", "Slot"].join("");
      expect(claimKey in limits).toBe(false);
      expect("getResearchDailyCount" in limits).toBe(false);
    });
  });

  describe("assertModelAllowedForUser & isModelAllowedForUser", () => {
    const PRO_WITH_ARGON = {
      ...PRO_ROW,
      allowed_models: ["gemini-2.5-flash", "gemini-4-argon"],
    };

    beforeEach(() => {
      setRankConfigs([BASIC_ROW, PRO_WITH_ARGON]);
    });

    it("allows pro/admin user when gemini-4-argon is in allowed_models", async () => {
      setProfile(profile("pro"));
      await expect(
        limits.assertModelAllowedForUser("u@x.com", "gemini-4-argon")
      ).resolves.toBeUndefined();
      await expect(limits.isModelAllowedForUser("u@x.com", "gemini-4-argon-preview")).resolves.toBe(
        true
      );
    });

    it("rejects basic user requesting gemini-4-argon with ForbiddenError (403)", async () => {
      setProfile(profile("basic"));
      await expect(
        limits.assertModelAllowedForUser("u@x.com", "gemini-4-argon")
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(limits.isModelAllowedForUser("u@x.com", "gemini-4-argon")).resolves.toBe(false);
    });

    it("rejects not_whitelisted user with ForbiddenError", async () => {
      setProfile(profile("not_whitelisted"));
      await expect(
        limits.assertModelAllowedForUser("u@x.com", "gemini-2.5-flash")
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(limits.isModelAllowedForUser("u@x.com", "gemini-2.5-flash")).resolves.toBe(
        false
      );
    });

    it("fails closed with ServiceUnavailableError (503) on DB error", async () => {
      setProfile(null, { message: "db connection failed" });
      await expect(
        limits.assertModelAllowedForUser("u@x.com", "gemini-4-argon")
      ).rejects.toBeInstanceOf(ServiceUnavailableError);
    });

    it("allows MODEL_IDS.NOVELCRAFTER for basic/pro/admin users while blocking not_whitelisted (TC-01)", async () => {
      setProfile(profile("basic"));
      await expect(limits.isModelAllowedForUser("u@x.com", "vikini-novelcrafter")).resolves.toBe(
        true
      );
      await expect(
        limits.assertModelAllowedForUser("u@x.com", "vikini-novelcrafter")
      ).resolves.toBeUndefined();

      setProfile(profile("not_whitelisted"));
      await expect(limits.isModelAllowedForUser("u@x.com", "vikini-novelcrafter")).resolves.toBe(
        false
      );
      await expect(
        limits.assertModelAllowedForUser("u@x.com", "vikini-novelcrafter")
      ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("TC-LIM-01: allows basic user with legacy ['gemini-2.5-flash'] allowlist to use gemini-3.5-flash-lite", async () => {
      setRankConfigs([{ ...BASIC_ROW, allowed_models: ["gemini-2.5-flash"] }]);
      setProfile(profile("basic"));
      await expect(
        limits.assertModelAllowedForUser("u@x.com", "gemini-3.5-flash-lite")
      ).resolves.toBeUndefined();
      await expect(limits.isModelAllowedForUser("u@x.com", "gemini-3.5-flash-lite")).resolves.toBe(
        true
      );
    });

    it("TC-LIM-02: prevents privilege escalation for basic user with ['gemini-2.5-flash'] requesting gemini-3.8-flash or gemini-2.5-pro", async () => {
      setRankConfigs([{ ...BASIC_ROW, allowed_models: ["gemini-2.5-flash"] }]);
      setProfile(profile("basic"));
      await expect(
        limits.assertModelAllowedForUser("u@x.com", "gemini-3.8-flash")
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(limits.isModelAllowedForUser("u@x.com", "gemini-3.8-flash")).resolves.toBe(
        false
      );
      await expect(
        limits.assertModelAllowedForUser("u@x.com", "gemini-2.5-pro")
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(limits.isModelAllowedForUser("u@x.com", "gemini-2.5-pro")).resolves.toBe(false);
    });

    it("TC-LIM-03: allows pro user with legacy ['gemini-2.5-pro'] allowlist to use gemini-3.8-flash", async () => {
      setRankConfigs([{ ...PRO_ROW, allowed_models: ["gemini-2.5-pro"] }]);
      setProfile(profile("pro"));
      await expect(
        limits.assertModelAllowedForUser("u@x.com", "gemini-3.8-flash")
      ).resolves.toBeUndefined();
      await expect(limits.isModelAllowedForUser("u@x.com", "gemini-3.8-flash")).resolves.toBe(true);
    });

    it("TC-W2A-13 & preloadedLimits: skips DB lookup when preloadedLimits is provided and reuses shared Redis singleton", async () => {
      // Simulate DB outage: passing preloadedLimits avoids getUserLimits DB call
      setProfile(null, { message: "should not be queried" });
      await expect(
        limits.assertModelAllowedForUser("u@x.com", "gemini-4-argon", {
          ...PRO_WITH_ARGON,
          rank: "pro",
          userId: "u@x.com",
          email: "u@x.com",
        })
      ).resolves.toBeUndefined();

      await limits.invalidateRankConfigsCache();
      await limits.invalidateRankConfigsCache();
      expect(Redis).toHaveBeenCalledTimes(1);
    });

    it("TC-DM-01: returns default_model from profile, returns null when profile missing, and keeps both GPT-OSS & Gemini utility in BASIC_FALLBACK_CONFIG", async () => {
      setRankConfigs([]);
      setProfile(null);
      const missingLimits = await limits.getUserLimits("missing@x.com");
      expect(missingLimits.default_model).toBeNull();
      expect(missingLimits.rank).toBe("not_whitelisted");

      setProfile({ ...profile("basic"), default_model: "openai/gpt-oss-120b" } as ReturnType<
        typeof profile
      >);
      const basicFallback = await limits.getUserLimits("u@x.com");
      expect(basicFallback.default_model).toBe("openai/gpt-oss-120b");
      expect(basicFallback.allowed_models).toEqual([
        "openai/gpt-oss-120b",
        "gemini-3.5-flash-lite",
      ]);
      expect(basicFallback.daily_dictation_minutes).toBe(10);
      expect(basicFallback.daily_live_1_minutes).toBe(5);
      expect(basicFallback.daily_live_duplex_minutes).toBe(0);
      expect(basicFallback.features.live_voice).toBe(true);
      expect(basicFallback.features.live_video).toBe(false);
    });

    it("does not silently unlock DEFAULT_MODEL from unknown/stale IDs in allowed_models", async () => {
      setRankConfigs([{ ...BASIC_ROW, allowed_models: ["stale-deleted-model", "gemini-4-neon"] }]);
      setProfile(profile("basic"));
      await expect(limits.isModelAllowedForUser("u@x.com", "openai/gpt-oss-120b")).resolves.toBe(
        false
      );
      await expect(
        limits.assertModelAllowedForUser("u@x.com", "openai/gpt-oss-120b")
      ).rejects.toBeInstanceOf(ForbiddenError);
    });
  });

  describe("tryConsumeDailyMessageQuota & releaseDailyMessageQuota (TC-AQ-01..05)", () => {
    beforeEach(() => {
      rpcMock.mockReset();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("TC-AQ-01: returns allowed/denied results from atomic RPC", async () => {
      setProfile(profile("basic"));
      rpcMock.mockResolvedValueOnce({
        data: [{ allowed: true, new_count: 1, remaining: 99 }],
        error: null,
      });

      const ok = await limits.tryConsumeDailyMessageQuota("  U@X.COM  ");
      expect(ok.allowed).toBe(true);
      expect(ok).toMatchObject({
        allowed: true,
        count: 1,
        limit: 100,
        remaining: 99,
        rank: "basic",
      });
      expect(rpcMock).toHaveBeenCalledWith(
        "try_consume_daily_message_quota",
        expect.objectContaining({ p_user_id: "u@x.com", p_limit: 100 })
      );

      rpcMock.mockResolvedValueOnce({
        data: [{ allowed: false, new_count: 100, remaining: 0 }],
        error: null,
      });
      const denied = await limits.tryConsumeDailyMessageQuota("u@x.com");
      expect(denied).toEqual({
        allowed: false,
        count: 100,
        limit: 100,
        remaining: 0,
        rank: "basic",
      });
    });

    it("TC-AQ-02: fails closed for not_whitelisted, negative/non-int/MAX_INT4+1 without RPC, and handles limit === 0 via RPC", async () => {
      setProfile(profile("not_whitelisted"));
      const pending = await limits.tryConsumeDailyMessageQuota("u@x.com");
      expect(pending).toEqual({
        allowed: false,
        count: 0,
        limit: 0,
        remaining: 0,
        rank: "not_whitelisted",
      });
      expect(rpcMock).not.toHaveBeenCalled();

      for (const badLimit of [-5, 2_147_483_648, Infinity, Number.NaN, 1.5]) {
        const res = await limits.tryConsumeDailyMessageQuota("u@x.com", {
          ...BASIC_ROW,
          rank: "basic",
          userId: "u@x.com",
          email: "u@x.com",
          daily_message_limit: badLimit,
        });
        expect(res).toEqual({
          allowed: false,
          count: 0,
          limit: 0,
          remaining: 0,
          rank: "basic",
        });
      }
      expect(rpcMock).not.toHaveBeenCalled();

      rpcMock.mockResolvedValueOnce({
        data: [{ allowed: false, new_count: 0, remaining: 0 }],
        error: null,
      });
      const zero = await limits.tryConsumeDailyMessageQuota("u@x.com", {
        ...BASIC_ROW,
        rank: "basic",
        userId: "u@x.com",
        email: "u@x.com",
        daily_message_limit: 0,
      });
      expect(zero).toEqual({
        allowed: false,
        count: 0,
        limit: 0,
        remaining: 0,
        rank: "basic",
      });
      expect(rpcMock).toHaveBeenCalledTimes(1);
    });

    it("TC-AQ-03: throws 503 on RPC errors/malformed payloads and ValidationError on invalid calendar dates", async () => {
      setProfile(profile("basic"));
      for (const badResp of [
        { data: null, error: { message: "db down" } },
        { data: [], error: null },
        { data: [{ allowed: "yes", new_count: 1, remaining: 1 }], error: null },
        { data: [{ allowed: true, new_count: -1, remaining: 1 }], error: null },
      ]) {
        rpcMock.mockResolvedValueOnce(badResp);
        await expect(limits.tryConsumeDailyMessageQuota("u@x.com")).rejects.toBeInstanceOf(
          ServiceUnavailableError
        );
      }

      for (const badDate of ["", "2026-02-31", "2026-99-99", "2026-2-1", "invalid"]) {
        await expect(limits.releaseDailyMessageQuota("u@x.com", badDate)).rejects.toBeInstanceOf(
          ValidationError
        );
      }
      await expect(limits.releaseDailyMessageQuota("   ", "2026-12-28")).rejects.toBeInstanceOf(
        ValidationError
      );

      rpcMock.mockResolvedValueOnce({ data: 2, error: null });
      await expect(limits.releaseDailyMessageQuota("  U@X.COM ", "2024-02-29")).resolves.toBe(2);

      rpcMock.mockResolvedValueOnce({ data: -1, error: null });
      await expect(limits.releaseDailyMessageQuota("u@x.com", "2026-12-28")).rejects.toBeInstanceOf(
        ServiceUnavailableError
      );

      rpcMock.mockResolvedValueOnce({ data: null, error: { message: "timeout" } });
      await expect(limits.releaseDailyMessageQuota("u@x.com", "2026-12-28")).rejects.toBeInstanceOf(
        ServiceUnavailableError
      );
    });

    it("TC-AQ-04: caches single-flight releasePromise across concurrent callers and preserves consumedDate over UTC midnight", async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-12-28T23:59:59Z"));
      setProfile(profile("basic"));

      rpcMock.mockResolvedValueOnce({
        data: [{ allowed: true, new_count: 1, remaining: 99 }],
        error: null,
      });
      const quota = await limits.tryConsumeDailyMessageQuota("u@x.com");
      expect(quota.allowed).toBe(true);

      // Advance past UTC midnight
      vi.setSystemTime(new Date("2026-12-29T00:00:05Z"));

      let resolveDeferred!: (v: { data: number; error: null }) => void;
      const deferred = new Promise<{ data: number; error: null }>((res) => {
        resolveDeferred = res;
      });
      rpcMock.mockReturnValueOnce(deferred);

      const states = [false, false, false];
      if (quota.allowed) {
        const p1 = quota.release().then(() => {
          states[0] = true;
        });
        const p2 = quota.release().then(() => {
          states[1] = true;
        });
        const p3 = quota.release().then(() => {
          states[2] = true;
        });

        // None may resolve prematurely while the single RPC is in flight
        await Promise.resolve();
        expect(states).toEqual([false, false, false]);
        expect(rpcMock).toHaveBeenCalledTimes(2);
        expect(rpcMock).toHaveBeenNthCalledWith(2, "release_daily_message_quota", {
          p_user_id: "u@x.com",
          p_date: "2026-12-28",
        });

        resolveDeferred({ data: 0, error: null });
        await Promise.all([p1, p2, p3]);
        expect(states).toEqual([true, true, true]);
      }

      // Calling release again after rejection must NOT retry (monotonic single-flight)
      rpcMock.mockResolvedValueOnce({
        data: [{ allowed: true, new_count: 1, remaining: 99 }],
        error: null,
      });
      const qErr = await limits.tryConsumeDailyMessageQuota("u@x.com");
      rpcMock.mockResolvedValueOnce({ data: null, error: { message: "boom" } });
      if (qErr.allowed) {
        await expect(qErr.release()).resolves.toBeUndefined();
        await expect(qErr.release()).resolves.toBeUndefined();
      }
      expect(rpcMock).toHaveBeenCalledTimes(4);
    });

    it("TC-AQ-05: property — keeps 0 <= count <= limit across random consume/commit/release sequences", async () => {
      await fc.assert(
        fc.property(
          fc.integer({ min: 1, max: 8 }),
          fc.array(
            fc.record({
              op: fc.constantFrom("consume", "release"),
              slotIdx: fc.nat({ max: 16 }),
              repeats: fc.integer({ min: 1, max: 3 }),
            }),
            { maxLength: 25 }
          ),
          async (limit, steps) => {
            let dbCount = 0;
            rpcMock.mockReset();
            rpcMock.mockImplementation(async (fn: string, args: { p_limit?: number }) => {
              if (fn === "try_consume_daily_message_quota") {
                const lim = args.p_limit ?? 0;
                if (lim <= 0 || dbCount >= lim) {
                  return {
                    data: [{ allowed: false, new_count: dbCount, remaining: 0 }],
                    error: null,
                  };
                }
                dbCount += 1;
                return {
                  data: [
                    { allowed: true, new_count: dbCount, remaining: Math.max(0, lim - dbCount) },
                  ],
                  error: null,
                };
              }
              dbCount = Math.max(0, dbCount - 1);
              return { data: dbCount, error: null };
            });

            const preloaded = {
              ...BASIC_ROW,
              rank: "basic" as const,
              userId: "pbt@x.com",
              email: "pbt@x.com",
              daily_message_limit: limit,
            };
            const releases: Array<() => Promise<void>> = [];

            for (const step of steps) {
              if (step.op === "consume") {
                const res = await limits.tryConsumeDailyMessageQuota("pbt@x.com", preloaded);
                if (res.allowed) releases.push(res.release);
              } else if (releases.length > 0) {
                const rb = releases[step.slotIdx % releases.length];
                await Promise.all(Array.from({ length: step.repeats }, () => rb()));
              }
              expect(dbCount).toBeGreaterThanOrEqual(0);
              expect(dbCount).toBeLessThanOrEqual(limit);
            }

            for (const rb of releases) {
              await rb();
            }
            expect(dbCount).toBe(0);
          }
        ),
        { numRuns: 50 }
      );
    });
  });
});
