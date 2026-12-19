import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { mockRequireApprovedUser, mockConsumeRateLimit, mockGetStatus, mockSaveKey, mockDeleteKey } =
  vi.hoisted(() => ({
    mockRequireApprovedUser: vi.fn(),
    mockConsumeRateLimit: vi.fn(),
    mockGetStatus: vi.fn(),
    mockSaveKey: vi.fn(),
    mockDeleteKey: vi.fn(),
  }));

vi.mock("@/lib/features/auth/requireApprovedUser", () => ({
  requireApprovedUser: () => mockRequireApprovedUser(),
}));

vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: (...args: unknown[]) => mockConsumeRateLimit(...args),
  rateLimitHeaders: () => ({ "X-RateLimit-Remaining": "59" }),
}));

vi.mock("@/lib/features/byok/byokVault.server", () => ({
  getUserByokStatus: (...args: unknown[]) => mockGetStatus(...args),
  saveUserByokKey: (...args: unknown[]) => mockSaveKey(...args),
  deleteUserByokKey: (...args: unknown[]) => mockDeleteKey(...args),
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    withContext: () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn() }),
  },
}));

import { AppError, ForbiddenError, UnauthorizedError } from "@/lib/utils/errors";
import { DELETE, GET, PUT } from "./route";

describe("/api/user/byok (TC-BYOK-03)", () => {
  const validKey = "AIzaSyValidRouteTestKey_1234567890abcd";

  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireApprovedUser.mockResolvedValue({ userId: "u@example.com", rank: "basic" });
    mockConsumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  });

  it("GET returns masked status with Cache-Control: no-store and never exposes secrets", async () => {
    mockGetStatus.mockResolvedValueOnce({
      configured: true,
      keyHint: "AIza...abcd",
      updatedAt: "2026-12-18T12:00:00.000Z",
    });

    const res = await GET();
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(json).toEqual({
      success: true,
      data: {
        configured: true,
        keyHint: "AIza...abcd",
        updatedAt: "2026-12-18T12:00:00.000Z",
      },
    });
    expect(JSON.stringify(json)).not.toContain("encrypted_key");
  });

  it("PUT validates payload size, JSON, key format, and saves via server vault", async () => {
    const reqTooLarge = new NextRequest("http://localhost/api/user/byok", {
      method: "PUT",
      body: JSON.stringify({ apiKey: `AIza${"a".repeat(5000)}` }),
    });
    const res413 = await PUT(reqTooLarge);
    expect(res413.status).toBe(413);
    expect(res413.headers.get("Cache-Control")).toBe("no-store");

    const reqInvalid = new NextRequest("http://localhost/api/user/byok", {
      method: "PUT",
      body: JSON.stringify({ apiKey: "bad-key" }),
    });
    const res400 = await PUT(reqInvalid);
    expect(res400.status).toBe(400);
    expect(res400.headers.get("Cache-Control")).toBe("no-store");
    expect(mockSaveKey).not.toHaveBeenCalled();

    mockSaveKey.mockResolvedValueOnce({
      configured: true,
      keyHint: "AIza...abcd",
      updatedAt: "2026-12-18T12:00:00.000Z",
    });
    const reqOk = new NextRequest("http://localhost/api/user/byok", {
      method: "PUT",
      body: JSON.stringify({ apiKey: validKey }),
    });
    const res200 = await PUT(reqOk);
    const json = await res200.json();
    expect(res200.status).toBe(200);
    expect(res200.headers.get("Cache-Control")).toBe("no-store");
    expect(mockSaveKey).toHaveBeenCalledWith("u@example.com", validKey);
    expect(JSON.stringify(json)).not.toContain(validKey);
  });

  it("DELETE removes user key and returns unconfigured status", async () => {
    mockDeleteKey.mockResolvedValueOnce({ configured: false, keyHint: null, updatedAt: null });
    const res = await DELETE();
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(json.data).toEqual({ configured: false, keyHint: null, updatedAt: null });
  });

  it("enforces auth (401/403), rate limit (429), and secret redaction on errors", async () => {
    mockRequireApprovedUser.mockRejectedValueOnce(new UnauthorizedError("Sign in required"));
    const res401 = await GET();
    expect(res401.status).toBe(401);
    expect(res401.headers.get("Cache-Control")).toBe("no-store");

    mockRequireApprovedUser.mockRejectedValueOnce(new ForbiddenError("Not approved"));
    const res403 = await DELETE();
    expect(res403.status).toBe(403);
    expect(res403.headers.get("Cache-Control")).toBe("no-store");

    mockConsumeRateLimit.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 45 });
    const res429 = await GET();
    expect(res429.status).toBe(429);
    expect(res429.headers.get("Retry-After")).toBe("45");
    expect(res429.headers.get("Cache-Control")).toBe("no-store");

    mockGetStatus.mockRejectedValueOnce(new AppError(`Leak ${validKey}`, 500, "INTERNAL"));
    const res500 = await GET();
    const json500 = await res500.json();
    expect(res500.status).toBe(500);
    expect(JSON.stringify(json500)).not.toContain(validKey);
    expect(JSON.stringify(json500)).toContain("[REDACTED_API_KEY]");
  });
});
