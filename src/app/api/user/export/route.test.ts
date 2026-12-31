import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const mockGetUserId = vi.fn();
vi.mock("@/lib/features/auth/getUserId", () => ({
  getUserId: () => mockGetUserId(),
}));

const mockConsumeRateLimit = vi.fn();
vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: (...args: unknown[]) => mockConsumeRateLimit(...args),
  rateLimitHeaders: () => ({ "X-RateLimit-Remaining": "4" }),
}));

const mockExportUserAccountData = vi.fn();
vi.mock("@/lib/core/userAccountLifecycle.server", () => ({
  exportUserAccountData: (u: string) => mockExportUserAccountData(u),
}));

import { GET } from "./route";
import { ServiceUnavailableError, UnauthorizedError } from "@/lib/utils/errors";

describe("GET /api/user/export", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUserId.mockResolvedValue("not-whitelisted@example.com");
    mockConsumeRateLimit.mockResolvedValue({
      allowed: true,
      limit: 5,
      remaining: 4,
      resetInMs: 60000,
      retryAfterSeconds: 0,
      backend: "memory",
    });
    mockExportUserAccountData.mockResolvedValue({
      schemaVersion: "vikini.gdpr-export.v1",
      exportedAt: "2026-12-31T00:00:00.000Z",
      dataSubjectId: "not-whitelisted@example.com",
      byokKeys: [{ provider: "gemini", key_hint: "AIza...1234", created_at: "", updated_at: "" }],
    });
  });

  it("returns 401 when unauthenticated", async () => {
    mockGetUserId.mockRejectedValueOnce(new UnauthorizedError());
    const res = await GET(new NextRequest("http://localhost:3000/api/user/export"));
    expect(res.status).toBe(401);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns 429 when rate limited", async () => {
    mockConsumeRateLimit.mockResolvedValueOnce({
      allowed: false,
      retryAfterSeconds: 42,
    });
    const res = await GET(new NextRequest("http://localhost:3000/api/user/export"));
    expect(res.status).toBe(429);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns 503 when rate limiter fails closed", async () => {
    mockConsumeRateLimit.mockRejectedValueOnce(new ServiceUnavailableError());
    const res = await GET(new NextRequest("http://localhost:3000/api/user/export"));
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns 200 JSON export with no-store header even for not_whitelisted users", async () => {
    const res = await GET(new NextRequest("http://localhost:3000/api/user/export"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("Content-Disposition")).toContain("vikini-account-export.json");
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.schemaVersion).toBe("vikini.gdpr-export.v1");
    expect(JSON.stringify(json)).not.toContain("encrypted_key");
  });
});
