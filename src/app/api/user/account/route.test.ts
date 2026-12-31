import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const mockGetUserId = vi.fn();
vi.mock("@/lib/features/auth/getUserId", () => ({
  getUserId: () => mockGetUserId(),
}));

const mockConsumeRateLimit = vi.fn();
vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: (...args: unknown[]) => mockConsumeRateLimit(...args),
  rateLimitHeaders: () => ({ "X-RateLimit-Remaining": "2" }),
}));

const mockPurgeUserAccountData = vi.fn();
vi.mock("@/lib/core/userAccountLifecycle.server", () => ({
  purgeUserAccountData: (arg: unknown) => mockPurgeUserAccountData(arg),
}));

import { DELETE, maxDuration } from "./route";
import { ForbiddenError, ServiceUnavailableError, UnauthorizedError } from "@/lib/utils/errors";

function makeReq(body: unknown): NextRequest {
  return new NextRequest("http://localhost:3000/api/user/account", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("DELETE /api/user/account", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUserId.mockResolvedValue("member@example.com");
    mockConsumeRateLimit.mockResolvedValue({
      allowed: true,
      limit: 3,
      remaining: 2,
      resetInMs: 60000,
      retryAfterSeconds: 0,
      backend: "memory",
    });
    mockPurgeUserAccountData.mockResolvedValue({
      purged: true,
      canonicalEmail: "member@example.com",
      deletedProfiles: [],
      deletedCounts: { conversations: 2, messages: 5 },
      premadeAttributionScrubbed: { gems: 0, gemVersions: 0 },
      storagePathsRemoved: 1,
      geminiFilesDeleted: 0,
    });
  });

  it("exports maxDuration = 60", () => {
    expect(maxDuration).toBe(60);
  });

  it("returns 401 when unauthenticated", async () => {
    mockGetUserId.mockRejectedValueOnce(new UnauthorizedError());
    const res = await DELETE(makeReq({ confirmText: "DELETE" }));
    expect(res.status).toBe(401);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns 400 when confirmText is missing or wrong", async () => {
    const res = await DELETE(makeReq({ confirmText: "delete" }));
    expect(res.status).toBe(400);
    expect(mockPurgeUserAccountData).not.toHaveBeenCalled();
  });

  it("returns 403 when attempting to delete sole active admin account", async () => {
    mockPurgeUserAccountData.mockRejectedValueOnce(
      new ForbiddenError("Cannot delete the sole active admin account")
    );
    const res = await DELETE(makeReq({ confirmText: "DELETE" }));
    expect(res.status).toBe(403);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns 429 when rate limited and 503 when Redis is unavailable", async () => {
    mockConsumeRateLimit.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 60 });
    expect((await DELETE(makeReq({ confirmText: "DELETE" }))).status).toBe(429);

    mockConsumeRateLimit.mockRejectedValueOnce(new ServiceUnavailableError());
    expect((await DELETE(makeReq({ confirmText: "DELETE" }))).status).toBe(503);
  });

  it("purges account and returns 200 with no-store header when valid", async () => {
    const res = await DELETE(makeReq({ confirmText: "DELETE" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(mockPurgeUserAccountData).toHaveBeenCalledWith({
      userId: "member@example.com",
      requireProfileRow: false,
    });
    const json = await res.json();
    expect(json.data.deleted).toBe(true);
    expect(json.data.storagePathsRemoved).toBe(1);
  });
});
