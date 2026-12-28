import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthorizedError } from "@/lib/utils/errors";

const { mockAuth } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
}));

vi.mock("./auth", () => ({
  auth: mockAuth,
}));

import { getUserId, getUserSession } from "./getUserId";

describe("auth/getUserId (TC-A5-15)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns trimmed lowercased canonical email for getUserId and getUserSession", async () => {
    const fakeSession = { user: { id: "u-1", email: "  Admin@Vikini.AI  ", rank: "pro" } };
    mockAuth.mockResolvedValue(fakeSession);

    await expect(getUserId()).resolves.toBe("admin@vikini.ai");
    await expect(getUserSession()).resolves.toEqual({
      userId: "admin@vikini.ai",
      session: fakeSession,
    });
  });

  it("throws UnauthorizedError when session, email, or canonical format is invalid", async () => {
    mockAuth.mockResolvedValueOnce(null);
    await expect(getUserId()).rejects.toBeInstanceOf(UnauthorizedError);

    mockAuth.mockResolvedValueOnce({ user: { id: "u-1", email: "" } });
    await expect(getUserSession()).rejects.toBeInstanceOf(UnauthorizedError);

    mockAuth.mockResolvedValueOnce({ user: { id: "u-1", email: "   " } });
    await expect(getUserId()).rejects.toBeInstanceOf(UnauthorizedError);

    mockAuth.mockResolvedValueOnce({ user: { id: "u-1", email: "admin\n@vikini.ai" } });
    await expect(getUserSession()).rejects.toBeInstanceOf(UnauthorizedError);
  });
});
