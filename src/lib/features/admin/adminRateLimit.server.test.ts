import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockConsumeRateLimit } = vi.hoisted(() => ({
  mockConsumeRateLimit: vi.fn(),
}));

vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: (...args: unknown[]) => mockConsumeRateLimit(...args),
}));

import { enforceAdminMutationRateLimit } from "./adminRateLimit.server";

describe("enforceAdminMutationRateLimit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns null when request is within limit and normalizes key", async () => {
    mockConsumeRateLimit.mockResolvedValue({
      allowed: true,
      limit: 60,
      remaining: 59,
      resetInMs: 60_000,
      retryAfterSeconds: 60,
      backend: "memory",
    });

    const res = await enforceAdminMutationRateLimit("  Admin@Example.COM ", "users");
    expect(res).toBeNull();
    expect(mockConsumeRateLimit).toHaveBeenCalledWith("admin:users:admin@example.com", {
      limit: 60,
      windowSeconds: 60,
    });
  });

  it("returns 429 NextResponse with Retry-After header when rate limit is exceeded", async () => {
    mockConsumeRateLimit.mockResolvedValue({
      allowed: false,
      limit: 60,
      remaining: 0,
      resetInMs: 12_000,
      retryAfterSeconds: 12,
      backend: "upstash",
    });

    const res = await enforceAdminMutationRateLimit("admin@example.com", "gems");
    expect(res).not.toBeNull();
    expect(res?.status).toBe(429);
    expect(res?.headers.get("Retry-After")).toBe("12");
    const json = (await res?.json()) as {
      success: boolean;
      error: { code: string; retryAfterSeconds: number };
    };
    expect(json.success).toBe(false);
    expect(json.error.code).toBe("RATE_LIMIT_EXCEEDED");
    expect(json.error.retryAfterSeconds).toBe(12);
  });

  it("allows requests when consumeRateLimit falls back to in-memory backend", async () => {
    mockConsumeRateLimit.mockResolvedValue({
      allowed: true,
      limit: 60,
      remaining: 58,
      resetInMs: 59_000,
      retryAfterSeconds: 59,
      backend: "memory",
    });

    const res = await enforceAdminMutationRateLimit("admin@example.com", "personas");
    expect(res).toBeNull();
  });
});
