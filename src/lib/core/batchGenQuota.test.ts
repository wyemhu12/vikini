import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as fc from "fast-check";
import { Redis } from "@upstash/redis";
import {
  CLAIM_BATCH_GEN_LUA,
  ROLLBACK_BATCH_GEN_LUA,
  incrementBatchGenUsage,
  tryClaimBatchGenSlot,
  resetInMemoryQuotaStore,
  getRedis,
} from "./batchGenQuota";
import { ValidationError } from "@/lib/utils/errors";
import { resetSharedRedisForTests } from "./redis.server";

const mockRedisInstance = {
  incr: vi.fn(),
  decr: vi.fn(),
  expire: vi.fn(),
  eval: vi.fn(),
};

vi.mock("@upstash/redis", () => {
  return {
    Redis: vi.fn().mockImplementation(function () {
      return mockRedisInstance;
    }),
  };
});

describe("batchGenQuota - tryClaimBatchGenSlot", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    resetInMemoryQuotaStore();
    resetSharedRedisForTests();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    process.env = originalEnv;
    resetSharedRedisForTests();
  });

  it("should allow batchSize === 1 without checking Redis and reject invalid batchSize values fail-closed (Loại C)", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://shared-redis.upstash.io");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "shared-token");

    const single = await tryClaimBatchGenSlot("user-1", "basic", 1);
    expect(single.claimed).toBe(true);
    expect(mockRedisInstance.eval).not.toHaveBeenCalled();

    for (const badSize of [
      0,
      -1,
      -100,
      1.5,
      Number.NaN,
      Infinity,
      -Infinity,
      Number.MAX_SAFE_INTEGER + 1,
    ]) {
      const res = await tryClaimBatchGenSlot("user-1", "basic", badSize);
      expect(res.claimed).toBe(false);
      if (!res.claimed) {
        expect(res.code).toBe("INVALID_BATCH_SIZE");
      }
    }
    expect(mockRedisInstance.eval).not.toHaveBeenCalled();
  });

  it("should reject batchSize exceeding rank maxBatchSize", async () => {
    // Basic maxBatchSize is 2
    const result = await tryClaimBatchGenSlot("user-1", "basic", 3);
    expect(result.claimed).toBe(false);
    if (!result.claimed) {
      expect(result.code).toBe("BATCH_SIZE_EXCEEDS_RANK");
      expect(result.reason).toContain("exceeds rank limit");
    }
  });

  it("should reject batchSize for not_whitelisted rank", async () => {
    const result = await tryClaimBatchGenSlot("user-1", "not_whitelisted", 2);
    expect(result.claimed).toBe(false);
    if (!result.claimed) {
      expect(result.code).toBe("BATCH_SIZE_EXCEEDS_RANK");
    }
  });

  it("should fail-closed in production when Redis is unavailable", async () => {
    vi.stubEnv("NODE_ENV", "production");
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;

    const result = await tryClaimBatchGenSlot("user-1", "basic", 2);
    expect(result.claimed).toBe(false);
    if (!result.claimed) {
      expect(result.code).toBe("SERVICE_UNAVAILABLE");
    }
  });

  it("should use in-memory fallback in development when Redis is unavailable", async () => {
    vi.stubEnv("NODE_ENV", "development");
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;

    // Basic rank batchSize: 2 has quota 10
    for (let i = 0; i < 10; i++) {
      const res = await tryClaimBatchGenSlot("user-dev", "basic", 2);
      expect(res.claimed).toBe(true);
    }

    // 11th should exceed quota
    const exceeded = await tryClaimBatchGenSlot("user-dev", "basic", 2);
    expect(exceeded.claimed).toBe(false);
    if (!exceeded.claimed) {
      expect(exceeded.code).toBe("BATCH_GEN_LIMIT_EXCEEDED");
    }
  });

  it("should allow rollback in in-memory fallback", async () => {
    vi.stubEnv("NODE_ENV", "development");
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;

    // Fill to 10
    const claims = [];
    for (let i = 0; i < 10; i++) {
      claims.push(await tryClaimBatchGenSlot("user-rb", "basic", 2));
    }

    // Rollback one slot
    const lastClaim = claims[claims.length - 1];
    if (lastClaim.claimed) {
      await lastClaim.rollback();
    }

    // Should be able to claim 1 more
    const retry = await tryClaimBatchGenSlot("user-rb", "basic", 2);
    expect(retry.claimed).toBe(true);
  });

  it("delegates getRedis() to shared Redis singleton (TC-W2A-13)", () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://shared-redis.upstash.io");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "shared-token");

    const r1 = getRedis();
    const r2 = getRedis();
    expect(r1).toBe(r2);
    expect(Redis).toHaveBeenCalledTimes(1);
  });

  it("TC-A4-07 / NP-03: fails closed for unknown or Object.prototype ranks without throwing", async () => {
    vi.stubEnv("NODE_ENV", "development");
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;

    for (const badRank of ["", "unknown", "toString", "constructor", "__proto__"]) {
      const res = await tryClaimBatchGenSlot("u1", badRank, 2);
      expect(res).toEqual(
        expect.objectContaining({ claimed: false, code: "BATCH_SIZE_EXCEEDS_RANK" })
      );
    }
  });

  it("TC-BGQ-OVR: honors limitConfigOverride for approved ranks, denies quota=0 without Redis eval, and ignores override for not_whitelisted", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://shared-redis.upstash.io");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "shared-token");

    const zeroQuota = await tryClaimBatchGenSlot("u1", "basic", 3, {
      maxBatchSize: 3,
      quotas: { 2: 5, 3: 0 },
    });
    expect(zeroQuota).toEqual(
      expect.objectContaining({ claimed: false, code: "BATCH_GEN_LIMIT_EXCEEDED" })
    );
    expect(mockRedisInstance.eval).not.toHaveBeenCalled();

    const deniedRank = await tryClaimBatchGenSlot("u1", "not_whitelisted", 2, {
      maxBatchSize: 4,
      quotas: { 2: 10 },
    });
    expect(deniedRank).toEqual(
      expect.objectContaining({ claimed: false, code: "BATCH_SIZE_EXCEEDS_RANK" })
    );
  });

  it("rejects non-integer, NaN, Infinity, and negative quota overrides fail-closed on both Redis and in-memory paths", async () => {
    for (const badQuota of [Number.NaN, 1.5, -1, Infinity, -Infinity, 0]) {
      vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://shared-redis.upstash.io");
      vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "shared-token");
      resetSharedRedisForTests();

      const redisRes = await tryClaimBatchGenSlot("u1", "basic", 2, {
        maxBatchSize: 2,
        quotas: { 2: badQuota },
      });
      expect(redisRes).toEqual(
        expect.objectContaining({ claimed: false, code: "BATCH_GEN_LIMIT_EXCEEDED" })
      );
      expect(mockRedisInstance.eval).not.toHaveBeenCalled();

      vi.stubEnv("NODE_ENV", "development");
      delete process.env.UPSTASH_REDIS_REST_URL;
      delete process.env.UPSTASH_REDIS_REST_TOKEN;
      resetSharedRedisForTests();

      const memRes = await tryClaimBatchGenSlot("u1", "basic", 2, {
        maxBatchSize: 2,
        quotas: { 2: badQuota },
      });
      expect(memRes).toEqual(
        expect.objectContaining({ claimed: false, code: "BATCH_GEN_LIMIT_EXCEEDED" })
      );
    }
  });

  it("handles Redis Lua eval results strictly, fails closed on malformed responses/errors, and keeps rollback monotonic", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://shared-redis.upstash.io");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "shared-token");

    // Numeric & string claim success
    mockRedisInstance.eval.mockResolvedValueOnce([1, 1]);
    const okNum = await tryClaimBatchGenSlot("u-lua", "basic", 2);
    expect(okNum.claimed).toBe(true);

    mockRedisInstance.eval.mockResolvedValueOnce(["1", "2"]);
    const okStr = await tryClaimBatchGenSlot("u-lua", "basic", 2);
    expect(okStr.claimed).toBe(true);

    // Numeric & string limit exceeded
    mockRedisInstance.eval.mockResolvedValueOnce([0, 10]);
    const overNum = await tryClaimBatchGenSlot("u-lua", "basic", 2);
    expect(overNum).toEqual(
      expect.objectContaining({ claimed: false, code: "BATCH_GEN_LIMIT_EXCEEDED" })
    );

    mockRedisInstance.eval.mockResolvedValueOnce(["0", "10"]);
    const overStr = await tryClaimBatchGenSlot("u-lua", "basic", 2);
    expect(overStr).toEqual(
      expect.objectContaining({ claimed: false, code: "BATCH_GEN_LIMIT_EXCEEDED" })
    );

    // Malformed eval responses must fail closed with SERVICE_UNAVAILABLE
    for (const badResult of [[true, 1], [null, 0], ["", 0], [1], null, "bad"]) {
      mockRedisInstance.eval.mockResolvedValueOnce(badResult);
      const res = await tryClaimBatchGenSlot("u-bad", "basic", 2);
      expect(res).toEqual(expect.objectContaining({ claimed: false, code: "SERVICE_UNAVAILABLE" }));
    }

    // Thrown Redis error fails closed
    mockRedisInstance.eval.mockRejectedValueOnce(new Error("Redis down"));
    const errRes = await tryClaimBatchGenSlot("u-err", "basic", 2);
    expect(errRes).toEqual(
      expect.objectContaining({ claimed: false, code: "SERVICE_UNAVAILABLE" })
    );

    // Sequential double rollback calls rollback eval only once
    mockRedisInstance.eval.mockClear();
    mockRedisInstance.eval.mockResolvedValueOnce([1, 1]).mockResolvedValueOnce(0);
    const seqClaim = await tryClaimBatchGenSlot("u-seq", "basic", 2);
    expect(seqClaim.claimed).toBe(true);
    if (seqClaim.claimed) {
      await seqClaim.rollback();
      await seqClaim.rollback();
    }
    expect(mockRedisInstance.eval).toHaveBeenCalledTimes(2);
    expect(mockRedisInstance.eval).toHaveBeenNthCalledWith(
      2,
      ROLLBACK_BATCH_GEN_LUA,
      [expect.stringContaining("batch-gen:u-seq:")],
      []
    );

    // Concurrent double rollback via Promise.all calls rollback eval only once
    mockRedisInstance.eval.mockClear();
    mockRedisInstance.eval.mockResolvedValueOnce([1, 1]).mockResolvedValueOnce(0);
    const concClaim = await tryClaimBatchGenSlot("u-conc", "basic", 2);
    expect(concClaim.claimed).toBe(true);
    if (concClaim.claimed) {
      await Promise.all([concClaim.rollback(), concClaim.rollback()]);
    }
    expect(mockRedisInstance.eval).toHaveBeenCalledTimes(2);

    // Rollback error does not reset idempotency latch
    mockRedisInstance.eval.mockClear();
    mockRedisInstance.eval
      .mockResolvedValueOnce([1, 1])
      .mockRejectedValueOnce(new Error("Network timeout"));
    const errRbClaim = await tryClaimBatchGenSlot("u-rberr", "basic", 2);
    expect(errRbClaim.claimed).toBe(true);
    if (errRbClaim.claimed) {
      await errRbClaim.rollback();
      await errRbClaim.rollback();
    }
    expect(mockRedisInstance.eval).toHaveBeenCalledTimes(2);
  });

  it("enforces idempotent monotonic rollback on in-memory fallback without affecting other claims", async () => {
    vi.stubEnv("NODE_ENV", "development");
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;

    const cfg = { maxBatchSize: 2, quotas: { 2: 2 } };
    const c1 = await tryClaimBatchGenSlot("u-mem-idemp", "basic", 2, cfg);
    const c2 = await tryClaimBatchGenSlot("u-mem-idemp", "basic", 2, cfg);
    expect(c1.claimed).toBe(true);
    expect(c2.claimed).toBe(true);

    // Full at 2/2
    const blocked = await tryClaimBatchGenSlot("u-mem-idemp", "basic", 2, cfg);
    expect(blocked.claimed).toBe(false);

    // Double rollback on c1 (sequential + concurrent) frees only 1 slot (not c2's slot)
    if (c1.claimed) {
      await Promise.all([c1.rollback(), c1.rollback()]);
      await c1.rollback();
    }

    const c3 = await tryClaimBatchGenSlot("u-mem-idemp", "basic", 2, cfg);
    expect(c3.claimed).toBe(true);
    const stillBlocked = await tryClaimBatchGenSlot("u-mem-idemp", "basic", 2, cfg);
    expect(stillBlocked.claimed).toBe(false);
  });

  it("enforces static Lua contract invariants (TTL repair when over-limit, floor at 0, no KEEPTTL)", () => {
    expect(CLAIM_BATCH_GEN_LUA).toContain('redis.call("TTL", KEYS[1]) < 0');
    expect(CLAIM_BATCH_GEN_LUA).toContain("if current >= quota then");
    expect(CLAIM_BATCH_GEN_LUA).toContain("if current < 0 then");
    expect(CLAIM_BATCH_GEN_LUA).not.toContain("KEEPTTL");

    expect(ROLLBACK_BATCH_GEN_LUA).toContain("if current <= 0 then");
    expect(ROLLBACK_BATCH_GEN_LUA).toContain("return 0");
    expect(ROLLBACK_BATCH_GEN_LUA).not.toContain("KEEPTTL");

    const overLimitIdx = CLAIM_BATCH_GEN_LUA.indexOf("if current >= quota then");
    const incrIdx = CLAIM_BATCH_GEN_LUA.indexOf('redis.call("INCR", KEYS[1])');
    const overLimitBlock = CLAIM_BATCH_GEN_LUA.slice(overLimitIdx, incrIdx);
    expect(overLimitBlock).toContain('redis.call("EXPIRE", KEYS[1], ttl)');
  });

  it("property: rejects every non-positive or non-integer batchSize without invoking Redis", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://shared-redis.upstash.io");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "shared-token");

    await fc.assert(
      fc.property(
        fc.oneof(
          fc.integer({ min: -1000, max: 0 }),
          fc.double({ noNaN: false, noDefaultInfinity: false }).filter((n) => !Number.isInteger(n))
        ),
        async (badSize) => {
          mockRedisInstance.eval.mockClear();
          const res = await tryClaimBatchGenSlot("u-prop", "basic", badSize);
          expect(res.claimed).toBe(false);
          if (!res.claimed) {
            expect(res.code).toBe("INVALID_BATCH_SIZE");
          }
          expect(mockRedisInstance.eval).not.toHaveBeenCalled();
        }
      ),
      { numRuns: 50 }
    );
  });

  it("property: keeps 0 <= usedQuota <= quota across random claim and multi-rollback sequences (in-memory & simulated Lua)", async () => {
    const opsArb = fc.array(
      fc.record({
        action: fc.constantFrom("claim", "rollback"),
        claimIndex: fc.nat({ max: 20 }),
        repeatCount: fc.integer({ min: 1, max: 4 }),
      }),
      { maxLength: 30 }
    );

    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 8 }), opsArb, async (quota, ops) => {
        const cfg = { maxBatchSize: 2, quotas: { 2: quota } };

        // 1. In-memory fallback simulation
        resetInMemoryQuotaStore();
        resetSharedRedisForTests();
        vi.stubEnv("NODE_ENV", "development");
        delete process.env.UPSTASH_REDIS_REST_URL;
        delete process.env.UPSTASH_REDIS_REST_TOKEN;

        const memRollbacks: Array<() => Promise<void>> = [];

        for (const op of ops) {
          if (op.action === "claim") {
            const res = await tryClaimBatchGenSlot("u-pbt-mem", "basic", 2, cfg);
            if (res.claimed) {
              memRollbacks.push(res.rollback);
            }
          } else if (memRollbacks.length > 0) {
            const idx = op.claimIndex % memRollbacks.length;
            const rb = memRollbacks[idx];
            for (let r = 0; r < op.repeatCount; r++) {
              await rb();
            }
          }
        }

        // Releasing every claim once (even after repeated rollbacks) must drain quota back to 0..quota
        for (const rb of memRollbacks) {
          await rb();
        }
        let memCapacity = 0;
        for (let i = 0; i < quota + 2; i++) {
          const res = await tryClaimBatchGenSlot("u-pbt-mem", "basic", 2, cfg);
          if (res.claimed) memCapacity += 1;
        }
        expect(memCapacity).toBe(quota);

        // 2. Simulated atomic Redis Lua store
        vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://shared-redis.upstash.io");
        vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "shared-token");
        resetSharedRedisForTests();
        const store = new Map<string, number>();

        mockRedisInstance.eval.mockImplementation(
          async (script: string, keys: string[], args: string[]) => {
            const key = keys[0];
            if (script === CLAIM_BATCH_GEN_LUA) {
              const limit = Number(args[0]);
              const cur = Math.max(0, store.get(key) ?? 0);
              if (cur >= limit) return [0, cur];
              const next = cur + 1;
              store.set(key, next);
              return [1, next];
            }
            const cur = store.get(key) ?? 0;
            if (cur <= 0) {
              store.set(key, 0);
              return 0;
            }
            const next = cur - 1;
            store.set(key, next);
            return next;
          }
        );

        const luaRollbacks: Array<() => Promise<void>> = [];
        for (const op of ops) {
          if (op.action === "claim") {
            const res = await tryClaimBatchGenSlot("u-pbt-lua", "basic", 2, cfg);
            if (res.claimed) {
              luaRollbacks.push(res.rollback);
            }
          } else if (luaRollbacks.length > 0) {
            const idx = op.claimIndex % luaRollbacks.length;
            const rb = luaRollbacks[idx];
            await Promise.all(Array.from({ length: op.repeatCount }, () => rb()));
          }
          for (const val of store.values()) {
            expect(val).toBeGreaterThanOrEqual(0);
            expect(val).toBeLessThanOrEqual(quota);
          }
        }

        for (const rb of luaRollbacks) {
          await rb();
        }
        for (const val of store.values()) {
          expect(val).toBe(0);
        }
      }),
      { numRuns: 50 }
    );
  });

  it("canonicalizes userId in tryClaimBatchGenSlot (even for batchSize === 1) and incrementBatchGenUsage", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://shared-redis.upstash.io");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "shared-token");

    await expect(tryClaimBatchGenSlot("   ", "basic", 1)).rejects.toBeInstanceOf(ValidationError);
    await expect(tryClaimBatchGenSlot("alice\nx.com", "basic", 2)).rejects.toBeInstanceOf(
      ValidationError
    );

    mockRedisInstance.eval.mockResolvedValueOnce([1, 1]);
    const claimed = await tryClaimBatchGenSlot("  Alice@X.COM  ", "basic", 2);
    expect(claimed.claimed).toBe(true);
    expect(mockRedisInstance.eval).toHaveBeenCalledWith(
      CLAIM_BATCH_GEN_LUA,
      [expect.stringContaining("batch-gen:alice@x.com:")],
      ["10", "86400"]
    );

    // incrementBatchGenUsage: count === 1 sets TTL
    mockRedisInstance.incr.mockResolvedValueOnce(1);
    mockRedisInstance.expire.mockResolvedValueOnce(1);
    const inc1 = await incrementBatchGenUsage("  Alice@X.COM  ", 2);
    expect(inc1).toBe(1);
    expect(mockRedisInstance.incr).toHaveBeenLastCalledWith(
      expect.stringContaining("batch-gen:alice@x.com:")
    );
    expect(mockRedisInstance.expire).toHaveBeenCalledTimes(1);

    // count > 1 skips expire
    mockRedisInstance.incr.mockResolvedValueOnce(2);
    mockRedisInstance.expire.mockClear();
    const inc2 = await incrementBatchGenUsage("alice@x.com", 2);
    expect(inc2).toBe(2);
    expect(mockRedisInstance.expire).not.toHaveBeenCalled();

    // Redis error returns 0 safely
    mockRedisInstance.incr.mockRejectedValueOnce(new Error("Redis boom"));
    await expect(incrementBatchGenUsage("alice@x.com", 2)).resolves.toBe(0);

    // Invalid userId / batchSize throws ValidationError even when Redis is null
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    resetSharedRedisForTests();
    await expect(incrementBatchGenUsage("   ", 2)).rejects.toBeInstanceOf(ValidationError);
    await expect(incrementBatchGenUsage("alice@x.com", 0)).rejects.toBeInstanceOf(ValidationError);
    await expect(incrementBatchGenUsage("alice@x.com", 2.5)).rejects.toBeInstanceOf(
      ValidationError
    );
    await expect(incrementBatchGenUsage("alice@x.com", 2)).resolves.toBe(0);
  });
});
