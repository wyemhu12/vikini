import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  MAX_TRACKED_PROBE_ACTORS,
  requireApprovedUser,
  requireAdminUser,
  resetAdminUnauthorizedProbeWindowForTests,
} from "./requireApprovedUser";
import { getUserId } from "./getUserId";
import { parseCanonicalUserId } from "@/lib/core/brandedTypes";
import { getUserProfileStrict } from "@/lib/core/limits";
import { APPROVED_RANKS } from "@/lib/utils/constants";
import {
  AccessPendingError,
  ForbiddenError,
  ServiceUnavailableError,
  UnauthorizedError,
  UserBlockedError,
} from "@/lib/utils/errors";

vi.mock("./getUserId", () => ({ getUserId: vi.fn() }));
vi.mock("@/lib/core/limits", () => ({ getUserProfileStrict: vi.fn() }));

const profile = (rank: string, is_blocked = false) => ({
  id: "a@b.com",
  email: "a@b.com",
  rank,
  is_blocked,
});

describe("requireApprovedUser", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getUserId).mockResolvedValue(parseCanonicalUserId("a@b.com"));
  });

  it("propagates 401 when there is no session", async () => {
    vi.mocked(getUserId).mockRejectedValue(new UnauthorizedError());
    await expect(requireApprovedUser()).rejects.toBeInstanceOf(UnauthorizedError);
    expect(getUserProfileStrict).not.toHaveBeenCalled();
  });

  it("propagates 503 when the profile cannot be read", async () => {
    vi.mocked(getUserProfileStrict).mockRejectedValue(new ServiceUnavailableError());
    await expect(requireApprovedUser()).rejects.toBeInstanceOf(ServiceUnavailableError);
  });

  it("denies a missing profile as pending", async () => {
    vi.mocked(getUserProfileStrict).mockResolvedValue(null);
    await expect(requireApprovedUser()).rejects.toBeInstanceOf(AccessPendingError);
  });

  it("denies not_whitelisted and unknown ranks as pending", async () => {
    vi.mocked(getUserProfileStrict).mockResolvedValue(profile("not_whitelisted"));
    await expect(requireApprovedUser()).rejects.toBeInstanceOf(AccessPendingError);

    vi.mocked(getUserProfileStrict).mockResolvedValue(profile("superuser"));
    await expect(requireApprovedUser()).rejects.toBeInstanceOf(AccessPendingError);
  });

  it("denies blocked users even with an approved rank", async () => {
    vi.mocked(getUserProfileStrict).mockResolvedValue(profile("admin", true));
    await expect(requireApprovedUser()).rejects.toBeInstanceOf(UserBlockedError);
  });

  it.each(["basic", "pro", "admin"])("allows rank %s", async (rank) => {
    vi.mocked(getUserProfileStrict).mockResolvedValue(profile(rank));
    await expect(requireApprovedUser()).resolves.toEqual({ userId: "a@b.com", rank });
  });

  it("maps errors to the expected HTTP status codes", () => {
    expect(new AccessPendingError().statusCode).toBe(403);
    expect(new AccessPendingError().code).toBe("ACCESS_PENDING");
    expect(new UserBlockedError().code).toBe("USER_BLOCKED");
    expect(new ServiceUnavailableError().statusCode).toBe(503);
  });
});

describe("requireAdminUser (TC-W1-04)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetAdminUnauthorizedProbeWindowForTests();
    vi.mocked(getUserId).mockResolvedValue(parseCanonicalUserId("admin@b.com"));
  });

  afterEach(() => {
    vi.useRealTimers();
    resetAdminUnauthorizedProbeWindowForTests();
  });

  it("propagates 401 when unauthenticated without querying DB", async () => {
    vi.mocked(getUserId).mockRejectedValue(new UnauthorizedError());
    await expect(requireAdminUser()).rejects.toBeInstanceOf(UnauthorizedError);
    expect(getUserProfileStrict).not.toHaveBeenCalled();
  });

  it("propagates 503 when DB profile lookup fails (fail-closed)", async () => {
    vi.mocked(getUserProfileStrict).mockRejectedValue(new ServiceUnavailableError());
    await expect(requireAdminUser()).rejects.toBeInstanceOf(ServiceUnavailableError);
  });

  it("throws ForbiddenError when profile is missing", async () => {
    vi.mocked(getUserProfileStrict).mockResolvedValue(null);
    await expect(requireAdminUser()).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("throws UserBlockedError when admin account is blocked in DB", async () => {
    vi.mocked(getUserProfileStrict).mockResolvedValue(profile("admin", true));
    await expect(requireAdminUser()).rejects.toBeInstanceOf(UserBlockedError);
  });

  it.each(["basic", "pro", "not_whitelisted"])(
    "throws ForbiddenError when DB rank is %s (demoted mid-session)",
    async (rank) => {
      vi.mocked(getUserProfileStrict).mockResolvedValue(profile(rank, false));
      await expect(requireAdminUser()).rejects.toBeInstanceOf(ForbiddenError);
    }
  );

  it("resolves with AdminUser when DB rank is admin and not blocked", async () => {
    vi.mocked(getUserProfileStrict).mockResolvedValue(profile("admin", false));
    await expect(requireAdminUser()).resolves.toEqual({ userId: "admin@b.com", rank: "admin" });
  });

  it("aligns approved rank gating with APPROVED_RANKS SSOT", async () => {
    for (const rank of APPROVED_RANKS) {
      vi.mocked(getUserProfileStrict).mockResolvedValue(profile(rank, false));
      await expect(requireApprovedUser()).resolves.toEqual({ userId: "admin@b.com", rank });
    }
  });

  it("D9-F05: logs anonymized 401/403 denials, escalates bursts at >= 5/60s, ignores 503, and bounds actor map", async () => {
    vi.useFakeTimers();
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      vi.mocked(getUserProfileStrict).mockResolvedValue(profile("basic", false));
      const ctx = {
        req: {
          method: "PATCH",
          headers: new Headers({ "x-forwarded-for": "203.0.113.55" }),
        },
        route: "/api/admin/users",
      };

      for (let i = 0; i < 4; i++) {
        await expect(requireAdminUser(ctx)).rejects.toBeInstanceOf(ForbiddenError);
      }
      expect(warnSpy).toHaveBeenCalledTimes(4);
      expect(errSpy).not.toHaveBeenCalled();

      await expect(requireAdminUser(ctx)).rejects.toBeInstanceOf(ForbiddenError);
      expect(errSpy).toHaveBeenCalledTimes(1);
      const serialized = JSON.stringify(errSpy.mock.calls[0]);
      expect(serialized).toContain("ADMIN_UNAUTHORIZED_BURST");
      expect(serialized).not.toContain("admin@b.com");
      expect(serialized).not.toContain("203.0.113.55");
      expect(serialized).toMatch(/usr_[0-9a-f]{16}/);

      // 503 DB error does NOT increment unauthorized probe counters
      errSpy.mockClear();
      warnSpy.mockClear();
      vi.mocked(getUserProfileStrict).mockRejectedValueOnce(new ServiceUnavailableError());
      await expect(requireAdminUser(ctx)).rejects.toBeInstanceOf(ServiceUnavailableError);
      expect(warnSpy).not.toHaveBeenCalled();
      expect(errSpy).not.toHaveBeenCalled();

      // Advance past 60s window -> resets counter back to warn
      vi.advanceTimersByTime(61_000);
      await expect(requireAdminUser(ctx)).rejects.toBeInstanceOf(ForbiddenError);
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(errSpy).not.toHaveBeenCalled();

      // Flood > MAX_TRACKED_PROBE_ACTORS distinct IPs -> stays bounded without triggering burst
      warnSpy.mockClear();
      errSpy.mockClear();
      vi.mocked(getUserId).mockRejectedValue(new UnauthorizedError());
      for (let i = 0; i < MAX_TRACKED_PROBE_ACTORS + 76; i++) {
        await expect(
          requireAdminUser({
            req: {
              method: "GET",
              headers: new Headers({
                "x-forwarded-for": `198.51.${Math.floor(i / 256)}.${i % 256}`,
              }),
            },
            route: "/api/admin/stats",
          })
        ).rejects.toBeInstanceOf(UnauthorizedError);
      }
      expect(warnSpy).toHaveBeenCalledTimes(MAX_TRACKED_PROBE_ACTORS + 76);
      expect(errSpy).not.toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
      errSpy.mockRestore();
    }
  });
});
