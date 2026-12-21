import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Use vi.hoisted() to ensure mock instances are available before vi.mock() factory runs
const { mockRedisInstance, mockSupabaseAdmin } = vi.hoisted(() => {
  return {
    mockRedisInstance: {
      get: vi.fn(),
      setex: vi.fn(),
    },
    mockSupabaseAdmin: {
      from: vi.fn(),
    },
  };
});

vi.mock("@upstash/redis", () => ({
  // Must use function() not arrow — arrow functions cannot be used as constructors with `new`
  Redis: vi.fn().mockImplementation(function () {
    return mockRedisInstance;
  }),
}));

vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: () => mockSupabaseAdmin,
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    withContext: () => ({
      warn: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
    }),
  },
}));

import {
  bumpAuthVersion,
  getAuthVersion,
  computeSessionRevocationTtl,
  revokeSessionJti,
  isSessionRevoked,
  refreshTokenFromDB,
  refreshTokenFromDBDetailed,
  AUTH_VERSION_TTL,
  SESSION_REVOCATION_MIN_TTL,
  SESSION_REVOCATION_KEY_PREFIX,
} from "./authRevocation";
import { resetSharedRedisForTests } from "@/lib/core/redis.server";

describe("authRevocation", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    resetSharedRedisForTests();
    process.env = {
      ...originalEnv,
      UPSTASH_REDIS_REST_URL: "https://test-redis.upstash.io",
      UPSTASH_REDIS_REST_TOKEN: "test-token",
    };
  });

  afterEach(() => {
    process.env = originalEnv;
    resetSharedRedisForTests();
  });

  describe("bumpAuthVersion", () => {
    it("should set Redis key with current timestamp and TTL", async () => {
      mockRedisInstance.setex.mockResolvedValue("OK");

      await bumpAuthVersion("user-123");

      expect(mockRedisInstance.setex).toHaveBeenCalledWith(
        "auth:version:user-123",
        AUTH_VERSION_TTL,
        expect.any(Number)
      );
    });

    it("should handle missing Redis gracefully", async () => {
      process.env.UPSTASH_REDIS_REST_URL = "";
      vi.resetModules();

      const { bumpAuthVersion: bump } = await import("./authRevocation");
      await expect(bump("user-123")).resolves.not.toThrow();
    });

    it("should handle Redis errors gracefully", async () => {
      mockRedisInstance.setex.mockRejectedValue(new Error("Redis connection failure"));

      await expect(bumpAuthVersion("user-123")).resolves.not.toThrow();
    });
  });

  describe("getAuthVersion", () => {
    it("should return timestamp number when Redis returns a number", async () => {
      mockRedisInstance.get.mockResolvedValue(1700000000000);

      const result = await getAuthVersion("user-123");

      expect(result).toBe(1700000000000);
      expect(mockRedisInstance.get).toHaveBeenCalledWith("auth:version:user-123");
    });

    it("should parse and return timestamp number when Redis returns a valid string", async () => {
      mockRedisInstance.get.mockResolvedValue("1700000000000");

      const result = await getAuthVersion("user-123");

      expect(result).toBe(1700000000000);
    });

    it("should return null when key does not exist", async () => {
      mockRedisInstance.get.mockResolvedValue(null);

      const result = await getAuthVersion("user-123");

      expect(result).toBeNull();
    });

    it("should return null when Redis is unavailable", async () => {
      process.env.UPSTASH_REDIS_REST_URL = "";
      vi.resetModules();

      const { getAuthVersion: getVer } = await import("./authRevocation");
      const result = await getVer("user-123");

      expect(result).toBeNull();
    });

    it("should return null when Redis throws an error", async () => {
      mockRedisInstance.get.mockRejectedValue(new Error("Redis error"));

      const result = await getAuthVersion("user-123");

      expect(result).toBeNull();
    });
  });

  describe("refreshTokenFromDB", () => {
    it("should return profile data when user is found", async () => {
      const mockEq = vi.fn().mockReturnValue({
        maybeSingle: vi.fn().mockResolvedValue({
          data: { id: "user-123", rank: "pro", is_blocked: false },
          error: null,
        }),
      });

      const mockSelect = vi.fn().mockReturnValue({
        eq: mockEq,
      });

      mockSupabaseAdmin.from.mockReturnValue({
        select: mockSelect,
      });

      const result = await refreshTokenFromDB("test@example.com");

      expect(result).toEqual({
        userId: "test@example.com",
        rank: "pro",
        isBlocked: false,
      });
    });

    it("should return null when user is not found", async () => {
      const mockEq = vi.fn().mockReturnValue({
        maybeSingle: vi.fn().mockResolvedValue({
          data: null,
          error: null,
        }),
      });

      mockSupabaseAdmin.from.mockReturnValue({
        select: vi.fn().mockReturnValue({ eq: mockEq }),
      });

      const result = await refreshTokenFromDB("notfound@example.com");

      expect(result).toBeNull();
    });

    it("should return null on DB error", async () => {
      const mockEq = vi.fn().mockReturnValue({
        maybeSingle: vi.fn().mockResolvedValue({
          data: null,
          error: new Error("DB connection error"),
        }),
      });

      mockSupabaseAdmin.from.mockReturnValue({
        select: vi.fn().mockReturnValue({ eq: mockEq }),
      });

      const result = await refreshTokenFromDB("test@example.com");

      expect(result).toBeNull();
    });

    it("should return null when email is empty", async () => {
      const result = await refreshTokenFromDB("  ");
      expect(result).toBeNull();
    });
  });

  describe("refreshTokenFromDBDetailed (TC-W1-04)", () => {
    it("returns status ok with normalized userId when found", async () => {
      mockSupabaseAdmin.from.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: "user-123", rank: "admin", is_blocked: false },
              error: null,
            }),
          }),
        }),
      });

      const result = await refreshTokenFromDBDetailed("Admin@Example.com");
      expect(result).toEqual({
        status: "ok",
        userId: "admin@example.com",
        rank: "admin",
        isBlocked: false,
      });
    });

    it("returns status not_found when profile row is absent or email is blank", async () => {
      mockSupabaseAdmin.from.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
          }),
        }),
      });

      expect(await refreshTokenFromDBDetailed("deleted@example.com")).toEqual({
        status: "not_found",
      });
      expect(await refreshTokenFromDBDetailed("   ")).toEqual({ status: "not_found" });
    });

    it("returns status error on DB query error or thrown exception", async () => {
      mockSupabaseAdmin.from.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: null,
              error: { message: "connection timeout" },
            }),
          }),
        }),
      });
      expect(await refreshTokenFromDBDetailed("user@example.com")).toEqual({ status: "error" });

      mockSupabaseAdmin.from.mockImplementationOnce(() => {
        throw new Error("Network failure");
      });
      expect(await refreshTokenFromDBDetailed("user@example.com")).toEqual({ status: "error" });
    });
  });

  describe("single-session revocation (TC-SEC-01)", () => {
    it("computes clamped TTL from JWT exp and falls back to AUTH_VERSION_TTL when missing/invalid", () => {
      const nowMs = 1_700_000_000_000;
      const nowSec = nowMs / 1000;

      expect(computeSessionRevocationTtl(nowSec + 3600, nowMs)).toBe(3600);
      expect(computeSessionRevocationTtl(nowSec - 100, nowMs)).toBe(SESSION_REVOCATION_MIN_TTL);
      expect(computeSessionRevocationTtl(nowSec + 5, nowMs)).toBe(SESSION_REVOCATION_MIN_TTL);
      expect(computeSessionRevocationTtl(nowSec + AUTH_VERSION_TTL + 5000, nowMs)).toBe(
        AUTH_VERSION_TTL
      );
      expect(computeSessionRevocationTtl(undefined, nowMs)).toBe(AUTH_VERSION_TTL);
      expect(computeSessionRevocationTtl(Number.NaN, nowMs)).toBe(AUTH_VERSION_TTL);
      expect(computeSessionRevocationTtl(Number.POSITIVE_INFINITY, nowMs)).toBe(AUTH_VERSION_TTL);
    });

    it("stores revoked jti with clamped TTL and skips empty/whitespace jti", async () => {
      mockRedisInstance.setex.mockResolvedValue("OK");
      const nowSec = Math.floor(Date.now() / 1000);

      await revokeSessionJti("   ", nowSec + 3600);
      expect(mockRedisInstance.setex).not.toHaveBeenCalled();

      await revokeSessionJti(" sid-1 ", nowSec + 3600);
      expect(mockRedisInstance.setex).toHaveBeenCalledWith(
        `${SESSION_REVOCATION_KEY_PREFIX}sid-1`,
        expect.any(Number),
        "1"
      );
      const ttlUsed = mockRedisInstance.setex.mock.calls[0][1] as number;
      expect(ttlUsed).toBeGreaterThanOrEqual(3595);
      expect(ttlUsed).toBeLessThanOrEqual(3605);
    });

    it("handles missing Redis and Redis errors gracefully on revokeSessionJti", async () => {
      mockRedisInstance.setex.mockRejectedValueOnce(new Error("Redis write failure"));
      await expect(revokeSessionJti("sid-err")).resolves.not.toThrow();

      process.env.UPSTASH_REDIS_REST_URL = "";
      vi.resetModules();
      const { revokeSessionJti: revokeWithoutRedis } = await import("./authRevocation");
      await expect(revokeWithoutRedis("sid-no-redis")).resolves.not.toThrow();
    });

    it("treats both numeric 1 and string '1' from Upstash Redis as revoked, and returns false otherwise", async () => {
      mockRedisInstance.get.mockResolvedValueOnce(1);
      expect(await isSessionRevoked("sid-1")).toBe(true);
      expect(mockRedisInstance.get).toHaveBeenCalledWith(`${SESSION_REVOCATION_KEY_PREFIX}sid-1`);

      mockRedisInstance.get.mockResolvedValueOnce("1");
      expect(await isSessionRevoked("sid-2")).toBe(true);

      mockRedisInstance.get.mockResolvedValueOnce(null);
      expect(await isSessionRevoked("sid-3")).toBe(false);

      expect(await isSessionRevoked("   ")).toBe(false);

      mockRedisInstance.get.mockRejectedValueOnce(new Error("Redis read failure"));
      expect(await isSessionRevoked("sid-err")).toBe(false);

      process.env.UPSTASH_REDIS_REST_URL = "";
      vi.resetModules();
      const { isSessionRevoked: checkWithoutRedis } = await import("./authRevocation");
      expect(await checkWithoutRedis("sid-no-redis")).toBe(false);
    });
  });
});
