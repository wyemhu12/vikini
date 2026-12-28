// /lib/features/novelcrafter/streamQuotaGuard.server.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/core/limits", () => ({
  tryConsumeDailyMessageQuota: vi.fn(),
}));

import { tryConsumeDailyMessageQuota } from "@/lib/core/limits";
import { AccessPendingError, ServiceUnavailableError } from "@/lib/utils/errors";
import {
  reserveNovelcrafterStreamQuota,
  resetLocalInFlightQuotaForTests,
} from "./streamQuotaGuard.server";

describe("streamQuotaGuard.server (Atomic PostgreSQL Reserve-Then-Refund)", () => {
  beforeEach(() => {
    resetLocalInFlightQuotaForTests();
    vi.clearAllMocks();
  });

  it("reserves atomically, blocks concurrent overflow, refunds when no output, and commits on first model output", async () => {
    let dbCount = 9;
    const limit = 10;
    const releaseSpy = vi.fn(async () => {
      dbCount = Math.max(0, dbCount - 1);
    });

    vi.mocked(tryConsumeDailyMessageQuota).mockImplementation(async () => {
      if (dbCount >= limit) {
        return { allowed: false, count: dbCount, limit, remaining: 0, rank: "basic" };
      }
      dbCount += 1;
      let released = false;
      return {
        allowed: true,
        count: dbCount,
        limit,
        remaining: Math.max(0, limit - dbCount),
        rank: "basic",
        release: async () => {
          if (released) return;
          released = true;
          await releaseSpy();
        },
      };
    });

    const lease1 = await reserveNovelcrafterStreamQuota("user-1");
    expect(lease1.allowed).toBe(true);
    expect(dbCount).toBe(10);

    const lease2 = await reserveNovelcrafterStreamQuota("user-1");
    expect(lease2).toEqual({ allowed: false, count: 10, limit: 10 });

    if (lease1.allowed) {
      await lease1.releaseReservation();
      expect(releaseSpy).toHaveBeenCalledTimes(1);
      expect(dbCount).toBe(9);
    }

    const lease3 = await reserveNovelcrafterStreamQuota("user-1");
    expect(lease3.allowed).toBe(true);
    if (lease3.allowed) {
      lease3.onFirstModelOutput();
      lease3.onFirstModelOutput();
      await lease3.releaseReservation();
      expect(releaseSpy).toHaveBeenCalledTimes(1);
      expect(dbCount).toBe(10);
    }
  });

  it("shares a single-flight releasePromise across concurrent releaseReservation() calls", async () => {
    let resolveDeferred!: () => void;
    const releaseMock = vi.fn(
      () =>
        new Promise<void>((res) => {
          resolveDeferred = res;
        })
    );
    vi.mocked(tryConsumeDailyMessageQuota).mockResolvedValueOnce({
      allowed: true,
      count: 1,
      limit: 10,
      remaining: 9,
      rank: "basic",
      release: releaseMock,
    });

    const lease = await reserveNovelcrafterStreamQuota("user-flight");
    expect(lease.allowed).toBe(true);

    const done = [false, false];
    if (lease.allowed) {
      const p1 = lease.releaseReservation().then(() => {
        done[0] = true;
      });
      const p2 = lease.releaseReservation().then(() => {
        done[1] = true;
      });

      await Promise.resolve();
      expect(done).toEqual([false, false]);
      expect(releaseMock).toHaveBeenCalledTimes(1);

      // Late onFirstModelOutput after release started must not break settlement
      lease.onFirstModelOutput();
      resolveDeferred();
      await Promise.all([p1, p2]);
      expect(done).toEqual([true, true]);
    }
  });

  it("throws AccessPendingError for not_whitelisted and propagates ServiceUnavailableError (503)", async () => {
    vi.mocked(tryConsumeDailyMessageQuota).mockResolvedValueOnce({
      allowed: false,
      count: 0,
      limit: 0,
      remaining: 0,
      rank: "not_whitelisted",
    });
    await expect(reserveNovelcrafterStreamQuota("pending@x.com")).rejects.toBeInstanceOf(
      AccessPendingError
    );

    vi.mocked(tryConsumeDailyMessageQuota).mockRejectedValueOnce(
      new ServiceUnavailableError("DB down")
    );
    await expect(reserveNovelcrafterStreamQuota("u@x.com")).rejects.toBeInstanceOf(
      ServiceUnavailableError
    );
  });

  it("forwards preloadedLimits to tryConsumeDailyMessageQuota", async () => {
    const preloaded = {
      userId: "user-preloaded",
      email: "user-preloaded",
      rank: "pro" as const,
      daily_message_limit: 500,
      max_file_size_mb: 25,
      features: { web_search: true, unlimited_gems: true },
      allowed_models: ["gemini-4-argon"],
    };
    const releaseMock = vi.fn().mockResolvedValue(undefined);
    vi.mocked(tryConsumeDailyMessageQuota).mockResolvedValueOnce({
      allowed: true,
      count: 1,
      limit: 500,
      remaining: 499,
      rank: "pro",
      release: releaseMock,
    });

    const lease = await reserveNovelcrafterStreamQuota("user-preloaded", preloaded);
    expect(lease.allowed).toBe(true);
    expect(tryConsumeDailyMessageQuota).toHaveBeenCalledWith("user-preloaded", preloaded);
    if (lease.allowed) await lease.releaseReservation();
    expect(releaseMock).toHaveBeenCalledTimes(1);
  });
});
