import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";

vi.mock("@/lib/features/auth/requireApprovedUser", () => ({
  requireApprovedUser: vi.fn(),
}));

vi.mock("@/lib/core/limits", async () => {
  const actual = await vi.importActual<typeof import("@/lib/core/limits")>("@/lib/core/limits");
  return {
    ...actual,
    getUserLimits: vi.fn(),
  };
});

vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: vi.fn(),
}));

vi.mock("@/lib/features/live/liveSessionLock.server", () => ({
  claimUsageAndSyncDb: vi.fn(),
}));

vi.mock("@/lib/features/live/liveQuota.server", async () => {
  const actual = await vi.importActual<typeof import("@/lib/features/live/liveQuota.server")>(
    "@/lib/features/live/liveQuota.server"
  );
  return {
    ...actual,
    getDailyLiveUsage: vi.fn(),
  };
});

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    withContext: () => ({ warn: vi.fn(), error: vi.fn(), info: vi.fn() }),
  },
}));

import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { getUserLimits } from "@/lib/core/limits";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { claimUsageAndSyncDb } from "@/lib/features/live/liveSessionLock.server";
import { getDailyLiveUsage } from "@/lib/features/live/liveQuota.server";

function makeReq(body: unknown) {
  return new NextRequest(new URL("/api/live/usage", "http://localhost:3000"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/live/usage", () => {
  const sessionId = "11111111-1111-4111-8111-111111111111";

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireApprovedUser).mockResolvedValue({ userId: "u@test.com", rank: "basic" });
    vi.mocked(consumeRateLimit).mockResolvedValue({
      allowed: true,
      limit: 60,
      remaining: 59,
      resetInMs: 60000,
      retryAfterSeconds: 1,
      backend: "memory",
    });
    vi.mocked(getUserLimits).mockResolvedValue({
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
    });
  });

  it("TC-USG-01: uses server-clock claim, flags shouldDisconnect at ceiling, and returns 409 on session mismatch", async () => {
    vi.mocked(claimUsageAndSyncDb).mockResolvedValueOnce({
      status: "ok",
      claimedSeconds: 30,
      mode: "live_1",
      utcDate: "2026-12-17",
      isByok: false,
    });
    vi.mocked(getDailyLiveUsage).mockResolvedValueOnce({
      utcDate: "2026-12-17",
      dictationSeconds: 0,
      live1Seconds: 300,
      liveDuplexSeconds: 0,
    });

    const res = await POST(
      makeReq({ sessionId, mode: "live_1", action: "heartbeat", deltaSeconds: 0 })
    );
    expect(consumeRateLimit).toHaveBeenCalledWith("live-usage:u@test.com", {
      limit: 60,
      windowSeconds: 60,
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.accountedDeltaSeconds).toBe(30);
    expect(json.data.remainingSecondsToday).toBe(0);
    expect(json.data.shouldDisconnect).toBe(true);

    vi.mocked(claimUsageAndSyncDb).mockResolvedValueOnce({
      status: "mismatch",
      claimedSeconds: 0,
      mode: null,
      utcDate: null,
      isByok: false,
    });
    const mismatchRes = await POST(makeReq({ sessionId, mode: "live_1", action: "finalize" }));
    expect(mismatchRes.status).toBe(409);
  });
});
