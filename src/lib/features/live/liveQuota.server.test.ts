import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  assertLiveFeatureAccess,
  evaluateLiveQuota,
  getDailyLiveUsage,
  getUtcDateString,
  recordDailyLiveUsage,
} from "./liveQuota.server";
import type { UserLimits } from "@/lib/core/limits";
import { AppError } from "@/lib/utils/errors";

const rpcMock = vi.fn();
const maybeSingleMock = vi.fn();

vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: () => ({
    rpc: rpcMock,
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: maybeSingleMock,
          }),
        }),
      }),
    }),
  }),
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    withContext: () => ({
      warn: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
    }),
  },
}));

const basicLimits: UserLimits = {
  userId: "u@test.com",
  email: "u@test.com",
  rank: "basic",
  daily_message_limit: 100,
  max_file_size_mb: 10,
  daily_dictation_minutes: 10,
  daily_live_1_minutes: 5,
  daily_live_duplex_minutes: 0,
  features: { web_search: true, unlimited_gems: true, live_voice: true, live_video: false },
  allowed_models: [],
};

describe("liveQuota.server", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reads daily live usage using UTC date and skips RPC when isByok=true", async () => {
    maybeSingleMock.mockResolvedValue({
      data: { dictation_seconds: 30, live_1_seconds: 120, live_duplex_seconds: 0 },
      error: null,
    });

    const utc = getUtcDateString(new Date("2026-12-17T23:55:00Z"));
    expect(utc).toBe("2026-12-17");

    const usage = await getDailyLiveUsage("u@test.com", utc);
    expect(usage).toEqual({
      utcDate: "2026-12-17",
      dictationSeconds: 30,
      live1Seconds: 120,
      liveDuplexSeconds: 0,
    });

    await recordDailyLiveUsage({
      userId: "u@test.com",
      mode: "live_1",
      seconds: 45,
      utcDate: utc,
      isByok: true,
    });
    expect(rpcMock).not.toHaveBeenCalled();

    rpcMock.mockResolvedValue({ error: null });
    await recordDailyLiveUsage({
      userId: "u@test.com",
      mode: "live_1",
      seconds: 45,
      utcDate: utc,
      isByok: false,
    });
    expect(rpcMock).toHaveBeenCalledWith("increment_daily_live_usage", {
      p_user_id: "u@test.com",
      p_date: "2026-12-17",
      p_mode: "live_1",
      p_seconds: 45,
    });
  });

  it("enforces Tier B gating, caps expireTime to remaining quota, and unlocks via BYOK", () => {
    const usage = {
      utcDate: "2026-12-17",
      dictationSeconds: 0,
      live1Seconds: 180,
      liveDuplexSeconds: 0,
    };

    const evalOk = evaluateLiveQuota({
      limits: basicLimits,
      usage,
      mode: "live_1",
      enableVideo: false,
      isByok: false,
      nowMs: 1_700_000_000_000,
    });
    expect(evalOk.remainingSecondsToday).toBe(120);
    expect(evalOk.maxDurationSeconds).toBe(120);
    expect(evalOk.expiresAt).toBe(new Date(1_700_000_120_000).toISOString());

    expect(() =>
      evaluateLiveQuota({
        limits: basicLimits,
        usage,
        mode: "live_duplex",
        enableVideo: false,
        isByok: false,
      })
    ).toThrow(AppError);

    expect(() =>
      evaluateLiveQuota({
        limits: basicLimits,
        usage,
        mode: "live_1",
        enableVideo: true,
        isByok: false,
      })
    ).toThrow(AppError);

    const byokEval = evaluateLiveQuota({
      limits: basicLimits,
      usage,
      mode: "live_duplex",
      enableVideo: true,
      isByok: true,
    });
    expect(byokEval.videoAllowed).toBe(true);
    expect(byokEval.limitSecondsToday).toBeNull();

    expect(() =>
      evaluateLiveQuota({
        limits: basicLimits,
        usage: { ...usage, live1Seconds: 300 },
        mode: "live_1",
        enableVideo: false,
        isByok: false,
      })
    ).toThrow(AppError);
  });

  it("TC-REM-B02 (e): assertLiveFeatureAccess blocks all 4 unauthorized states upfront", () => {
    expect(() =>
      assertLiveFeatureAccess({
        limits: { ...basicLimits, rank: "not_whitelisted" },
        mode: "dictation",
        enableVideo: false,
        isByok: true,
      })
    ).toThrow(AppError);

    expect(() =>
      assertLiveFeatureAccess({
        limits: {
          ...basicLimits,
          features: { ...basicLimits.features, live_voice: false },
        },
        mode: "live_1",
        enableVideo: false,
        isByok: false,
      })
    ).toThrow(AppError);

    expect(() =>
      assertLiveFeatureAccess({
        limits: basicLimits,
        mode: "live_1",
        enableVideo: true,
        isByok: false,
      })
    ).toThrow(AppError);

    expect(() =>
      assertLiveFeatureAccess({
        limits: basicLimits,
        mode: "live_duplex",
        enableVideo: false,
        isByok: false,
      })
    ).toThrow(AppError);

    expect(() =>
      assertLiveFeatureAccess({
        limits: basicLimits,
        mode: "live_duplex",
        enableVideo: true,
        isByok: true,
      })
    ).not.toThrow();
  });
});
