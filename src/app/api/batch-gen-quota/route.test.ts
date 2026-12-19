// Tests for /api/batch-gen-quota route
import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Mock dependencies BEFORE importing the route ──────────────────────
vi.mock("@/lib/features/auth/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/core/limits", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/core/limits")>();
  return {
    ...actual,
    getUserProfileStrict: vi.fn(),
    getRankConfig: vi.fn().mockImplementation(async (rank: string) => ({
      rank,
      daily_message_limit: 100,
      max_file_size_mb: 10,
      features: {
        web_search: true,
        unlimited_gems: true,
        live_voice: true,
        live_video: rank !== "basic",
      },
      image_batch_limits:
        rank === "pro"
          ? { maxBatchSize: 3, quotas: { 2: 10, 3: 10 } }
          : rank === "admin"
            ? { maxBatchSize: 4, quotas: { 2: 999, 3: 999, 4: 999 } }
            : rank === "basic"
              ? { maxBatchSize: 2, quotas: { 2: 10 } }
              : { maxBatchSize: 1, quotas: {} },
    })),
  };
});

const mockRedisGet = vi.fn();
vi.mock("@/lib/core/batchGenQuota", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/core/batchGenQuota")>();
  return {
    ...actual,
    getRedis: vi.fn(() => ({
      get: mockRedisGet,
    })),
  };
});

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    withContext: () => ({
      error: vi.fn(),
      warn: vi.fn(),
      info: vi.fn(),
    }),
  },
}));

// ── Import route handlers AFTER mocks ─────────────────────────────────
import { GET } from "./route";
import { auth } from "@/lib/features/auth/auth";
import { getRankConfig, getUserProfileStrict } from "@/lib/core/limits";
import { ServiceUnavailableError } from "@/lib/utils/errors";
import { getRedis } from "@/lib/core/batchGenQuota";

// ── Helpers ───────────────────────────────────────────────────────────
const TEST_EMAIL = "test@example.com";
const TEST_USER_ID = "user-123";

function mockAuthenticated() {
  vi.mocked(auth).mockResolvedValue({
    user: { email: TEST_EMAIL, id: TEST_USER_ID },
  } as unknown as Awaited<ReturnType<typeof auth>>);
}

function mockUnauthenticated() {
  vi.mocked(auth).mockResolvedValue(null as unknown as Awaited<ReturnType<typeof auth>>);
}

// ── Tests ─────────────────────────────────────────────────────────────
describe("/api/batch-gen-quota", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ────────────────────────────────────────────────────────────────────
  // GET
  // ────────────────────────────────────────────────────────────────────
  describe("GET", () => {
    it("should return 401 if not authenticated", async () => {
      mockUnauthenticated();

      const res = await GET();
      const json = await res.json();

      expect(res.status).toBe(401);
      expect(json.success).toBe(false);
    });

    it("should return 401 if session has no email", async () => {
      vi.mocked(auth).mockResolvedValue({
        user: { id: TEST_USER_ID },
      } as unknown as Awaited<ReturnType<typeof auth>>);

      const res = await GET();

      expect(res.status).toBe(401);
    });

    it("should return quota data on success for basic rank", async () => {
      mockAuthenticated();
      vi.mocked(getUserProfileStrict).mockResolvedValue({
        id: TEST_USER_ID,
        email: TEST_EMAIL,
        rank: "basic",
        is_blocked: false,
      });
      mockRedisGet.mockResolvedValue(3);

      const res = await GET();
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.rank).toBe("basic");
      expect(json.data.maxBatchSize).toBe(2);
      expect(json.data.quotas).toBeDefined();
      // Basic has quota for batch size 2 with limit 10
      expect(json.data.quotas["2"].limit).toBe(10);
      expect(json.data.quotas["2"].used).toBe(3);
      expect(json.data.quotas["2"].remaining).toBe(7);
    });

    it("should return quota data for pro rank", async () => {
      mockAuthenticated();
      vi.mocked(getUserProfileStrict).mockResolvedValue({
        id: TEST_USER_ID,
        email: TEST_EMAIL,
        rank: "pro",
        is_blocked: false,
      });
      mockRedisGet.mockResolvedValue(0);

      const res = await GET();
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.data.rank).toBe("pro");
      expect(json.data.maxBatchSize).toBe(3);
      expect(json.data.quotas["2"]).toBeDefined();
      expect(json.data.quotas["3"]).toBeDefined();
    });

    it("should use the most restrictive tier (never basic) when the profile is missing", async () => {
      mockAuthenticated();
      vi.mocked(getUserProfileStrict).mockResolvedValue(null);
      mockRedisGet.mockResolvedValue(null);

      const res = await GET();
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.data.rank).toBe("not_whitelisted");
      expect(json.data.maxBatchSize).toBe(1);
    });

    it("should return 503 when the profile cannot be read (fail-closed)", async () => {
      mockAuthenticated();
      vi.mocked(getUserProfileStrict).mockRejectedValue(new ServiceUnavailableError());

      const res = await GET();

      expect(res.status).toBe(503);
    });

    it("should return 403 USER_BLOCKED for blocked users", async () => {
      mockAuthenticated();
      vi.mocked(getUserProfileStrict).mockResolvedValue({
        id: TEST_USER_ID,
        email: TEST_EMAIL,
        rank: "pro",
        is_blocked: true,
      });

      const res = await GET();
      const json = await res.json();

      expect(res.status).toBe(403);
      expect(json.error.code).toBe("USER_BLOCKED");
    });

    it("should handle Redis returning null (no usage yet)", async () => {
      mockAuthenticated();
      vi.mocked(getUserProfileStrict).mockResolvedValue({
        id: TEST_USER_ID,
        email: TEST_EMAIL,
        rank: "basic",
        is_blocked: false,
      });
      mockRedisGet.mockResolvedValue(null);

      const res = await GET();
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.data.quotas["2"].used).toBe(0);
      expect(json.data.quotas["2"].remaining).toBe(10);
    });

    it("should handle Redis errors gracefully and return used=0", async () => {
      mockAuthenticated();
      vi.mocked(getUserProfileStrict).mockResolvedValue({
        id: TEST_USER_ID,
        email: TEST_EMAIL,
        rank: "basic",
        is_blocked: false,
      });
      mockRedisGet.mockRejectedValue(new Error("Redis down"));

      const res = await GET();
      const json = await res.json();

      expect(res.status).toBe(200);
      // Should fallback to used=0 when Redis fails
      expect(json.data.quotas["2"].used).toBe(0);
    });

    it("should return remaining=0 when usage exceeds limit", async () => {
      mockAuthenticated();
      vi.mocked(getUserProfileStrict).mockResolvedValue({
        id: TEST_USER_ID,
        email: TEST_EMAIL,
        rank: "basic",
        is_blocked: false,
      });
      mockRedisGet.mockResolvedValue(15);

      const res = await GET();
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.data.quotas["2"].remaining).toBe(0);
      expect(json.data.quotas["2"].used).toBe(15);
    });

    it("should return 500 on unexpected error", async () => {
      mockAuthenticated();
      vi.mocked(getUserProfileStrict).mockRejectedValue(new Error("DB down"));

      const res = await GET();
      const json = await res.json();

      expect(res.status).toBe(500);
      expect(json.success).toBe(false);
    });

    it("should lowercase the email for Redis key", async () => {
      vi.mocked(auth).mockResolvedValue({
        user: { email: "TEST@EXAMPLE.COM", id: TEST_USER_ID },
      } as unknown as Awaited<ReturnType<typeof auth>>);
      vi.mocked(getUserProfileStrict).mockResolvedValue({
        id: TEST_USER_ID,
        email: TEST_EMAIL,
        rank: "basic",
        is_blocked: false,
      });
      mockRedisGet.mockResolvedValue(0);

      const res = await GET();

      expect(res.status).toBe(200);
      // The Redis key should use the lowercased email
      expect(mockRedisGet).toHaveBeenCalledWith(expect.stringContaining("test@example.com"));
    });

    // This test overrides getRedis so it must run last to avoid affecting other tests
    it("should handle Redis being unavailable (getRedis returns null)", async () => {
      mockAuthenticated();
      vi.mocked(getUserProfileStrict).mockResolvedValue({
        id: TEST_USER_ID,
        email: TEST_EMAIL,
        rank: "basic",
        is_blocked: false,
      });
      vi.mocked(getRedis).mockReturnValueOnce(null);

      const res = await GET();
      const json = await res.json();

      expect(json.data.quotas["2"].used).toBe(0);
      expect(json.data.quotas["2"].remaining).toBe(10);
    });

    it("should return empty quotas and maxBatchSize 1 for not_whitelisted rank", async () => {
      mockAuthenticated();
      vi.mocked(getUserProfileStrict).mockResolvedValue({
        id: TEST_USER_ID,
        email: TEST_EMAIL,
        rank: "not_whitelisted",
        is_blocked: false,
      });

      const res = await GET();
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.data.rank).toBe("not_whitelisted");
      expect(json.data.maxBatchSize).toBe(1);
      expect(json.data.quotas).toEqual({});
    });

    it("TC-BGQ-API: reflects admin-configured image_batch_limits dynamically with no-store header", async () => {
      mockAuthenticated();
      vi.mocked(getUserProfileStrict).mockResolvedValue({
        id: TEST_USER_ID,
        email: TEST_EMAIL,
        rank: "basic",
        is_blocked: false,
      });
      vi.mocked(getRankConfig).mockResolvedValueOnce({
        rank: "basic",
        daily_message_limit: 100,
        max_file_size_mb: 10,
        features: { web_search: true, unlimited_gems: true, live_voice: true, live_video: false },
        image_batch_limits: { maxBatchSize: 3, quotas: { 2: 15, 3: 4 } },
      });
      mockRedisGet.mockResolvedValue(1);

      const res = await GET();
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      expect(json.data.maxBatchSize).toBe(3);
      expect(json.data.quotas["3"]).toEqual({ limit: 4, used: 1, remaining: 3 });
    });
  });
});
