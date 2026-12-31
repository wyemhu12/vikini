// /app/api/admin/stats/route.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/features/auth/requireApprovedUser", () => ({
  requireAdminUser: vi.fn(),
}));

const mockConsumeRateLimit = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ allowed: true, retryAfterSeconds: 60 })
);
vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: (...args: unknown[]) => mockConsumeRateLimit(...args),
}));

const capturedCalls: Array<{ table: string; method: string; args: unknown[] }> = [];

function createChainable(table: string, resolvedValue: unknown) {
  const handler: ProxyHandler<Record<string, unknown>> = {
    get(_target, prop) {
      if (prop === "then") {
        const promise = Promise.resolve(resolvedValue);
        return promise.then.bind(promise);
      }
      return (...args: unknown[]) => {
        capturedCalls.push({ table, method: String(prop), args });
        return new Proxy({}, handler);
      };
    },
  };
  return new Proxy({}, handler);
}

let fromCallIndex = 0;
const fromResults: unknown[] = [];

vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: vi.fn(() => ({
    from: (table: string) => {
      const result = fromResults[fromCallIndex] ?? { data: null, count: 0, error: null };
      fromCallIndex++;
      return createChainable(table, result);
    },
  })),
}));

const mockLoggerWarn = vi.hoisted(() => vi.fn());
vi.mock("@/lib/utils/logger", () => ({
  logger: {
    withContext: vi.fn(() => ({
      info: vi.fn(),
      warn: (...args: unknown[]) => mockLoggerWarn(...args),
      error: vi.fn(),
      debug: vi.fn(),
      audit: vi.fn(),
    })),
    info: vi.fn(),
    warn: (...args: unknown[]) => mockLoggerWarn(...args),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import { GET } from "./route";
import { requireAdminUser } from "@/lib/features/auth/requireApprovedUser";
import { ForbiddenError, ServiceUnavailableError, UnauthorizedError } from "@/lib/utils/errors";

const LEGACY_UUID = "11111111-2222-4333-8444-555555555555";

function createRequest(method: string, url: string): NextRequest {
  return new NextRequest(new URL(url, "http://localhost:3000"), {
    method,
    headers: { "Content-Type": "application/json" },
  });
}

function mockAdmin() {
  vi.mocked(requireAdminUser).mockResolvedValue({
    userId: "admin@test.com",
    rank: "admin",
  });
}

describe("/api/admin/stats", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConsumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 60 });
    fromCallIndex = 0;
    fromResults.length = 0;
    capturedCalls.length = 0;
  });

  describe("GET", () => {
    it("should return 401/403/503 according to requireAdminUser errors", async () => {
      vi.mocked(requireAdminUser).mockRejectedValueOnce(new UnauthorizedError());
      expect((await GET(createRequest("GET", "/api/admin/stats"))).status).toBe(401);

      vi.mocked(requireAdminUser).mockRejectedValueOnce(
        new ForbiddenError("Admin access required")
      );
      expect((await GET(createRequest("GET", "/api/admin/stats"))).status).toBe(403);

      vi.mocked(requireAdminUser).mockRejectedValueOnce(new ServiceUnavailableError());
      expect((await GET(createRequest("GET", "/api/admin/stats"))).status).toBe(503);
    });

    it("returns 429 with Retry-After when rate limited without querying DB", async () => {
      mockAdmin();
      mockConsumeRateLimit.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 42 });
      const res = await GET(createRequest("GET", "/api/admin/stats"));
      expect(res.status).toBe(429);
      expect(res.headers.get("Retry-After")).toBe("42");
      expect(fromCallIndex).toBe(0);
    });

    it("returns global stats with paginated BYOK/live aggregates and 7-day trend series without exposing secrets (TC-08, NP-02)", async () => {
      mockAdmin();

      // 9 core head-only counts
      fromResults.push(
        { count: 2500, error: null },
        { count: 120, error: null },
        { count: 5, error: null },
        { count: 400, error: null },
        { count: 1900, error: null },
        { count: 195, error: null },
        { count: 4200, error: null },
        { count: 55, error: null },
        { count: 1230, error: null }
      );

      // BYOK page 1 (1000 rows -> triggers page 2) + live page 1 (<1000 rows)
      const byokPage1 = Array.from({ length: 1000 }, (_, i) => ({ user_id: `u${i}@example.com` }));
      const byokPage2 = [{ user_id: "u1000@example.com" }, { user_id: "U0@EXAMPLE.COM" }]; // duplicate case
      const livePage1 = [
        { dictation_seconds: 120, live_1_seconds: 60, live_duplex_seconds: 0 },
        { dictation_seconds: 0, live_1_seconds: 0, live_duplex_seconds: 0 },
      ];
      // Note: Promise.all invokes byok page 1 and live page 1 first, then byok page 2
      fromResults.push({ data: byokPage1, error: null });
      fromResults.push({ data: livePage1, error: null });
      fromResults.push({ data: byokPage2, error: null });

      // 7-day trend series: 6 prior days * 3 queries + today * 1 query = 19 head-only count queries
      for (let i = 0; i < 19; i++) {
        fromResults.push({ count: i + 1, error: null });
      }
      // D9-F01: telemetry rollup row queried AFTER dailySeries (index 31)
      fromResults.push({
        data: [
          {
            feature: "chat",
            model: "gemini-4-hydrogen",
            request_count: 4,
            error_count: 1,
            input_tokens: 1000,
            output_tokens: 500,
            cached_input_tokens: 200,
            estimated_cost_usd: 0.00525,
            total_ttft_ms: 1600,
            ttft_sample_count: 4,
          },
        ],
        error: null,
      });

      const res = await GET(createRequest("GET", "/api/admin/stats"));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.users).toEqual({
        total: 2500,
        active: 2380,
        blocked: 120,
        byRank: { admin: 5, pro: 400, basic: 1900, not_whitelisted: 195 },
      });
      expect(json.data.conversations).toEqual({ total: 4200, today: 55 });
      expect(json.data.messages).toEqual({ today: 1230 });
      expect(json.data.byokUsers).toBe(1001);
      expect(json.data.liveUsageToday).toEqual({
        dictationSeconds: 120,
        live1Seconds: 60,
        liveDuplexSeconds: 0,
        totalSeconds: 180,
        activeUsers: 1,
      });
      expect(json.data.dailySeries).toHaveLength(7);
      expect(json.data.dailySeries[6].conversations).toBe(55);
      expect(json.data.dailySeries[6].messages).toBe(1230);
      expect(json.data.aiTelemetryToday).toEqual({
        requestCount: 4,
        errorCount: 1,
        inputTokens: 1000,
        outputTokens: 500,
        cachedInputTokens: 200,
        estimatedCostUsd: 0.00525,
        avgTtftMs: 400,
        byFeature: { chat: { requests: 4, tokens: 1500, costUsd: 0.00525 } },
        byModel: { "gemini-4-hydrogen": { requests: 4, tokens: 1500, costUsd: 0.00525 } },
      });

      // NP-02: never select encrypted_key, key_hint, or * on user_byok_keys
      const byokSelects = capturedCalls.filter(
        (c) => c.table === "user_byok_keys" && c.method === "select"
      );
      expect(byokSelects.length).toBeGreaterThanOrEqual(1);
      for (const call of byokSelects) {
        const cols = String(call.args[0] ?? "");
        expect(cols).not.toContain("encrypted_key");
        expect(cols).not.toContain("key_hint");
        expect(cols).not.toBe("*");
      }
      // Verify deterministic tie-breaker order on user_byok_keys
      expect(
        capturedCalls.some(
          (c) => c.table === "user_byok_keys" && c.method === "order" && c.args[0] === "provider"
        )
      ).toBe(true);
    });

    it("rejects invalid userId format with 400", async () => {
      mockAdmin();
      const res = await GET(createRequest("GET", "/api/admin/stats?userId=not-an-id"));
      expect(res.status).toBe(400);
      expect((await res.json()).error.code).toBe("VALIDATION_ERROR");
    });

    it("returns enriched user-specific stats without querying target_id when profileId === canonicalEmail", async () => {
      mockAdmin();
      // profile lookup
      fromResults.push({
        data: { id: "user@example.com", email: "user@example.com", default_model: "gemini-4-neon" },
        error: null,
      });
      // auditByEmail is constructed BEFORE Promise.all, then conversations, messages, byok, dailyMsg, dailyLive
      fromResults.push(
        {
          data: [{ id: "log-1", action: "UPDATE_USER_RANK", created_at: "2026-12-19T00:00:00Z" }],
          error: null,
        },
        { count: 10, error: null },
        { count: 50, error: null },
        { data: [{ provider: "gemini" }], error: null },
        { data: { count: 7 }, error: null },
        {
          data: { dictation_seconds: 60, live_1_seconds: 120, live_duplex_seconds: 30 },
          error: null,
        }
      );

      const res = await GET(createRequest("GET", "/api/admin/stats?userId=USER@EXAMPLE.COM"));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data).toEqual({
        conversations: 10,
        messages: 50,
        defaultModel: "gemini-4-neon",
        byokProviders: ["gemini"],
        todayMessages: 7,
        todayLiveSeconds: { dictation: 60, live1: 120, liveDuplex: 30, total: 210 },
        recentAuditLogs: [
          { id: "log-1", action: "UPDATE_USER_RANK", created_at: "2026-12-19T00:00:00Z" },
        ],
      });
      expect(
        capturedCalls.some(
          (c) => c.table === "admin_audit_logs" && c.method === "eq" && c.args[0] === "target_id"
        )
      ).toBe(false);
    });

    it("fails closed with 500 DATABASE_ERROR when any global or user audit query fails (non-42P01)", async () => {
      mockAdmin();
      fromResults.push(
        { count: 100, error: null },
        { count: null, error: { message: "Connection failed" } }
      );
      const res1 = await GET(createRequest("GET", "/api/admin/stats"));
      expect(res1.status).toBe(500);
      expect((await res1.json()).error.code).toBe("DATABASE_ERROR");

      fromCallIndex = 0;
      fromResults.length = 0;
      fromResults.push(
        {
          data: { id: "user@example.com", email: "user@example.com", default_model: null },
          error: null,
        },
        { data: null, error: { code: "ECONNREFUSED", message: "audit DB down" } },
        { count: 1, error: null },
        { count: 2, error: null },
        { data: [], error: null },
        { data: null, error: null },
        { data: null, error: null }
      );
      const res2 = await GET(createRequest("GET", "/api/admin/stats?userId=user@example.com"));
      expect(res2.status).toBe(500);
      expect((await res2.json()).error.code).toBe("DATABASE_ERROR");
    });

    it("TC-A4-13: resolves legacy UUID userId via profiles.email and deduplicates audit logs across email + target_id", async () => {
      mockAdmin();
      fromResults.push({
        data: { id: LEGACY_UUID, email: "Legacy@Example.com", default_model: null },
        error: null,
      });
      // auditByEmail, auditById (created before Promise.all), then conversations, messages, byok, dailyMsg, dailyLive
      fromResults.push(
        {
          data: [{ id: "a1", action: "BLOCK_USER", created_at: "2026-12-18T00:00:00Z" }],
          error: null,
        },
        {
          data: [
            { id: "a1", action: "BLOCK_USER", created_at: "2026-12-18T00:00:00Z" },
            { id: "a2", action: "UPDATE_USER_RANK", created_at: "2026-12-19T00:00:00Z" },
          ],
          error: null,
        },
        { count: 4, error: null },
        { count: 22, error: null },
        { data: [], error: null },
        { data: null, error: null },
        { data: null, error: null }
      );

      const res = await GET(createRequest("GET", `/api/admin/stats?userId=${LEGACY_UUID}`));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data.conversations).toBe(4);
      expect(json.data.messages).toBe(22);
      expect(json.data.recentAuditLogs.map((l: { id: string }) => l.id)).toEqual(["a2", "a1"]);
      expect(
        capturedCalls.some(
          (c) =>
            c.table === "conversations" && c.method === "eq" && c.args[1] === "legacy@example.com"
        )
      ).toBe(true);
      expect(
        capturedCalls.some(
          (c) => c.table === "admin_audit_logs" && c.method === "eq" && c.args[0] === "target_id"
        )
      ).toBe(true);
    });

    it("MINOR-09: logs statsLogger.warn on non-42P01 daily_ai_telemetry_rollups error and stays silent on 42P01", async () => {
      mockAdmin();
      mockLoggerWarn.mockClear();
      // 9 global counts + 2 single-page queries (byok, live) + 19 dailySeries counts = 30 queries
      const okPrefix = () => [
        { count: 10, error: null },
        { count: 1, error: null },
        { count: 1, error: null },
        { count: 2, error: null },
        { count: 6, error: null },
        { count: 1, error: null },
        { count: 20, error: null },
        { count: 3, error: null },
        { count: 15, error: null },
        { data: [], error: null },
        { data: [], error: null },
        ...Array.from({ length: 19 }, () => ({ count: 0, error: null })),
      ];

      fromResults.push(...okPrefix(), {
        data: null,
        error: { code: "57014", message: "statement timeout" },
      });
      const resNon42 = await GET(createRequest("GET", "/api/admin/stats"));
      expect(resNon42.status).toBe(200);
      expect(mockLoggerWarn).toHaveBeenCalledTimes(1);

      mockLoggerWarn.mockClear();
      fromCallIndex = 0;
      fromResults.length = 0;
      fromResults.push(...okPrefix(), {
        data: null,
        error: { code: "42P01", message: "relation does not exist" },
      });
      const res42 = await GET(createRequest("GET", "/api/admin/stats"));
      expect(res42.status).toBe(200);
      expect(mockLoggerWarn).not.toHaveBeenCalled();
    });
  });
});
