import { describe, it, expect, vi } from "vitest";
import * as fc from "fast-check";
import { evaluateLiveQuota } from "./liveQuota.server";
import type { UserLimits } from "@/lib/core/limits";
import type { LiveSessionMode } from "./liveTypes";

vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: () => ({
    rpc: vi.fn(),
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: vi.fn(),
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

const modeArb: fc.Arbitrary<LiveSessionMode> = fc.constantFrom(
  "dictation",
  "live_1",
  "live_duplex"
);

describe("liveQuota.server property invariants", () => {
  it("enforces remainingSecondsToday and maxDurationSeconds bounds for finite non-BYOK quotas", async () => {
    await fc.assert(
      fc.property(
        modeArb,
        fc.integer({ min: 1, max: 60 }),
        fc.integer({ min: 0, max: 3600 }),
        fc.integer({ min: 1_700_000_000_000, max: 1_900_000_000_000 }),
        (mode, limitMinutes, usedSeconds, nowMs) => {
          const limits: UserLimits = {
            userId: "u@test.com",
            email: "u@test.com",
            rank: "pro",
            daily_message_limit: 100,
            max_file_size_mb: 10,
            daily_dictation_minutes: limitMinutes,
            daily_live_1_minutes: limitMinutes,
            daily_live_duplex_minutes: limitMinutes,
            features: {
              web_search: true,
              unlimited_gems: true,
              live_voice: true,
              live_video: true,
            },
            allowed_models: [],
          };

          const usage = {
            utcDate: "2026-12-28",
            dictationSeconds: mode === "dictation" ? usedSeconds : 0,
            live1Seconds: mode === "live_1" ? usedSeconds : 0,
            liveDuplexSeconds: mode === "live_duplex" ? usedSeconds : 0,
          };

          const limitSeconds = limitMinutes * 60;
          if (usedSeconds >= limitSeconds) {
            expect(() =>
              evaluateLiveQuota({ limits, usage, mode, enableVideo: false, isByok: false, nowMs })
            ).toThrow(/Daily live voice quota exceeded/);
            return;
          }

          const result = evaluateLiveQuota({
            limits,
            usage,
            mode,
            enableVideo: false,
            isByok: false,
            nowMs,
          });

          expect(result.remainingSecondsToday).not.toBeNull();
          const remaining = result.remainingSecondsToday as number;
          expect(remaining).toBeGreaterThanOrEqual(1);
          expect(remaining).toBe(limitSeconds - usedSeconds);
          expect(result.maxDurationSeconds).toBeGreaterThanOrEqual(1);
          expect(result.maxDurationSeconds).toBeLessThanOrEqual(Math.min(remaining, 1800));
          expect(Date.parse(result.expiresAt)).toBe(nowMs + result.maxDurationSeconds * 1000);
        }
      ),
      { numRuns: 100 }
    );
  });

  it("always rejects not_whitelisted with 403 even when isByok is true", async () => {
    await fc.assert(
      fc.property(modeArb, fc.boolean(), fc.boolean(), (mode, enableVideo, isByok) => {
        const limits: UserLimits = {
          userId: "blocked@test.com",
          email: "blocked@test.com",
          rank: "not_whitelisted",
          daily_message_limit: 0,
          max_file_size_mb: 0,
          daily_dictation_minutes: 0,
          daily_live_1_minutes: 0,
          daily_live_duplex_minutes: 0,
          features: {
            web_search: false,
            unlimited_gems: false,
            live_voice: false,
            live_video: false,
          },
          allowed_models: [],
        };
        const usage = {
          utcDate: "2026-12-28",
          dictationSeconds: 0,
          live1Seconds: 0,
          liveDuplexSeconds: 0,
        };

        expect(() => evaluateLiveQuota({ limits, usage, mode, enableVideo, isByok })).toThrow(
          /not approved/
        );
      }),
      { numRuns: 100 }
    );
  });
});
