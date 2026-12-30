import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AccessPendingError,
  ServiceUnavailableError,
  UnauthorizedError,
  UserBlockedError,
} from "@/lib/utils/errors";

const mockRequireApprovedUser = vi.fn();

vi.mock("@/lib/features/auth/requireApprovedUser", () => ({
  requireApprovedUser: () => mockRequireApprovedUser(),
}));

import { requireUser } from "./auth";

function makeReq() {
  return new NextRequest("http://localhost/api/conversations");
}

describe("conversations/auth requireUser (D1-F01 / WP-01 / NP-01)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("delegates directly to requireApprovedUser and preserves RequireUserSuccess shape", async () => {
    mockRequireApprovedUser.mockResolvedValueOnce({
      userId: "user@example.com",
      rank: "pro",
    });

    const result = await requireUser(makeReq());
    expect(mockRequireApprovedUser).toHaveBeenCalledTimes(1);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.userId).toBe("user@example.com");
      expect(result.session).toEqual({
        user: { email: "user@example.com", rank: "pro" },
      });
    }
  });

  it("maps UnauthorizedError, AccessPendingError, UserBlockedError, and ServiceUnavailableError cleanly", async () => {
    const cases = [
      { err: new UnauthorizedError(), status: 401, code: "UNAUTHORIZED" },
      { err: new AccessPendingError(), status: 403, code: "ACCESS_PENDING" },
      { err: new UserBlockedError(), status: 403, code: "USER_BLOCKED" },
      { err: new ServiceUnavailableError(), status: 503, code: "SERVICE_UNAVAILABLE" },
    ];

    for (const c of cases) {
      mockRequireApprovedUser.mockRejectedValueOnce(c.err);
      const result = await requireUser(makeReq());
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.response.status).toBe(c.status);
        const body = (await result.response.json()) as { error?: { code?: string } };
        expect(body.error?.code).toBe(c.code);
      }
    }
  });

  it("falls back to 401 Unauthorized on unexpected non-AppError throw", async () => {
    mockRequireApprovedUser.mockRejectedValueOnce(new Error("boom"));
    const result = await requireUser(makeReq());
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(401);
    }
  });
});
