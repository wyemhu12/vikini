// /app/api/admin/audit-log/route.test.ts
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

const capturedCalls: Array<{ method: string; args: unknown[] }> = [];
let nextResult: { data: unknown; count?: number | null; error: unknown } = {
  data: [],
  count: 0,
  error: null,
};

function createChainable() {
  const handler: ProxyHandler<Record<string, unknown>> = {
    get(_target, prop) {
      if (prop === "then") {
        const promise = Promise.resolve(nextResult);
        return promise.then.bind(promise);
      }
      return (...args: unknown[]) => {
        capturedCalls.push({ method: String(prop), args });
        return new Proxy({}, handler);
      };
    },
  };
  return new Proxy({}, handler);
}

vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: vi.fn(() => ({
    from: (...args: unknown[]) => {
      capturedCalls.push({ method: "from", args });
      return createChainable();
    },
  })),
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    withContext: vi.fn(() => ({
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
      audit: vi.fn(),
    })),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import { GET } from "./route";
import { requireAdminUser } from "@/lib/features/auth/requireApprovedUser";
import { ForbiddenError, ServiceUnavailableError, UnauthorizedError } from "@/lib/utils/errors";

function createRequest(url: string): NextRequest {
  return new NextRequest(new URL(url, "http://localhost:3000"), { method: "GET" });
}

function mockAdmin() {
  vi.mocked(requireAdminUser).mockResolvedValue({
    userId: "admin@test.com",
    rank: "admin",
  });
}

describe("/api/admin/audit-log", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConsumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 60 });
    capturedCalls.length = 0;
    nextResult = { data: [], count: 0, error: null };
  });

  describe("GET", () => {
    it("returns 401/403/503 on auth failure", async () => {
      vi.mocked(requireAdminUser).mockRejectedValueOnce(new UnauthorizedError());
      expect((await GET()).status).toBe(401);

      vi.mocked(requireAdminUser).mockRejectedValueOnce(
        new ForbiddenError("Admin access required")
      );
      expect((await GET()).status).toBe(403);

      vi.mocked(requireAdminUser).mockRejectedValueOnce(new ServiceUnavailableError());
      expect((await GET()).status).toBe(503);
    });

    it("returns 429 with Retry-After when rate limited without querying DB", async () => {
      mockAdmin();
      mockConsumeRateLimit.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 42 });
      const res = await GET(createRequest("/api/admin/audit-log"));
      expect(res.status).toBe(429);
      expect(res.headers.get("Retry-After")).toBe("42");
      expect(capturedCalls).toHaveLength(0);
    });

    it("returns audit logs with pagination when called without params", async () => {
      mockAdmin();
      const mockLogs = [
        { id: "1", action: "BLOCK_USER", created_at: "2026-01-01" },
        { id: "2", action: "UPDATE_USER_RANK", created_at: "2026-01-02" },
      ];
      nextResult = { data: mockLogs, count: 2, error: null };

      const res = await GET();
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.logs).toEqual(mockLogs);
      expect(json.data.tableExists).toBe(true);
      expect(json.data.pagination).toEqual({
        total: 2,
        limit: 50,
        offset: 0,
        hasMore: false,
      });
    });

    it("supports action filter, sanitized search (NP-03), and pagination", async () => {
      mockAdmin();
      nextResult = { data: [], count: 120, error: null };

      const res = await GET(
        createRequest(
          '/api/admin/audit-log?limit=20&offset=20&action=DELETE_USER&q=alice@a.com",action.eq.BLOCK_USER)'
        )
      );
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data.pagination).toEqual({
        total: 120,
        limit: 20,
        offset: 20,
        hasMore: true,
      });
      expect(
        capturedCalls.some(
          (c) => c.method === "eq" && c.args[0] === "action" && c.args[1] === "DELETE_USER"
        )
      ).toBe(true);
      const orCall = capturedCalls.find((c) => c.method === "or");
      expect(orCall).toBeDefined();
      const filterStr = String(orCall?.args[0] ?? "");
      expect(filterStr).not.toContain('"');
      expect(filterStr).not.toContain(")");
      expect(filterStr).not.toContain("(");
      expect(
        capturedCalls.some((c) => c.method === "range" && c.args[0] === 20 && c.args[1] === 39)
      ).toBe(true);
    });

    it("rejects limit > 100, negative offset, or unknown action with 400", async () => {
      mockAdmin();
      expect((await GET(createRequest("/api/admin/audit-log?limit=101"))).status).toBe(400);
      expect((await GET(createRequest("/api/admin/audit-log?offset=-5"))).status).toBe(400);
      expect((await GET(createRequest("/api/admin/audit-log?action=DROP_DB"))).status).toBe(400);
    });

    it("returns empty logs when table does not exist (42P01)", async () => {
      mockAdmin();
      nextResult = {
        data: null,
        error: { message: 'relation "admin_audit_logs" does not exist', code: "42P01" },
      };

      const res = await GET();
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data.logs).toEqual([]);
      expect(json.data.tableExists).toBe(false);
    });

    it("returns 500 DATABASE_ERROR on unexpected database error", async () => {
      mockAdmin();
      nextResult = {
        data: null,
        error: { message: "Connection refused", code: "ECONNREFUSED" },
      };

      const res = await GET();
      expect(res.status).toBe(500);
      expect((await res.json()).error.code).toBe("DATABASE_ERROR");
    });
  });
});
