import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET } from "./route";
import { AccessPendingError, UnauthorizedError } from "@/lib/utils/errors";

vi.mock("@/lib/features/auth/requireApprovedUser", () => ({
  requireApprovedUser: vi.fn(),
}));

vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: vi.fn(),
  rateLimitHeaders: vi.fn(() => ({ "X-RateLimit-Remaining": "59" })),
}));

vi.mock("@/lib/core/limits", () => ({
  getAllRankConfigs: vi.fn(),
  getDailyMessageCount: vi.fn(),
}));

vi.mock("@/lib/features/live/liveQuota.server", () => ({
  getDailyLiveUsage: vi.fn(),
}));

vi.mock("@/lib/features/live/liveSessionLock.server", () => ({
  resolveUsageWithPendingDisplayEstimate: vi.fn(),
}));

vi.mock("@/lib/features/byok/byokVault.server", () => ({
  getUserByokStatus: vi.fn(),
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

import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { getAllRankConfigs, getDailyMessageCount } from "@/lib/core/limits";
import { resolveUsageWithPendingDisplayEstimate } from "@/lib/features/live/liveSessionLock.server";
import { getUserByokStatus } from "@/lib/features/byok/byokVault.server";

describe("GET /api/features/limits", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(consumeRateLimit).mockResolvedValue({
      allowed: true,
      limit: 60,
      remaining: 59,
      resetInMs: 60000,
      retryAfterSeconds: 1,
      backend: "memory",
    });
    vi.mocked(getUserByokStatus).mockResolvedValue({
      configured: false,
      keyHint: null,
      updatedAt: null,
    });
  });

  it("returns 401 when unauthenticated and 403 when not_whitelisted", async () => {
    vi.mocked(requireApprovedUser).mockRejectedValueOnce(new UnauthorizedError());
    expect((await GET()).status).toBe(401);

    vi.mocked(requireApprovedUser).mockRejectedValueOnce(new AccessPendingError());
    expect((await GET()).status).toBe(403);
  });

  it("returns 429 when rate limited", async () => {
    vi.mocked(requireApprovedUser).mockResolvedValue({ userId: "u@test.com", rank: "basic" });
    vi.mocked(consumeRateLimit).mockResolvedValueOnce({
      allowed: false,
      limit: 60,
      remaining: 0,
      resetInMs: 30000,
      retryAfterSeconds: 30,
      backend: "upstash",
    });

    const res = await GET();
    expect(res.status).toBe(429);
  });

  it("TC-HUB-01: returns dynamic rank configs, updated admin limits, allowed models, and read-only live usage", async () => {
    vi.mocked(requireApprovedUser).mockResolvedValue({ userId: "u@test.com", rank: "basic" });
    vi.mocked(getDailyMessageCount).mockResolvedValue(7);
    vi.mocked(resolveUsageWithPendingDisplayEstimate).mockResolvedValue({
      utcDate: "2026-12-17",
      dictationSeconds: 45,
      live1Seconds: 120,
      liveDuplexSeconds: 0,
    });
    vi.mocked(getAllRankConfigs).mockResolvedValue([
      {
        rank: "basic",
        daily_message_limit: 100,
        max_file_size_mb: 10,
        daily_dictation_minutes: 10,
        daily_live_1_minutes: 12,
        daily_live_duplex_minutes: 0,
        features: { web_search: true, unlimited_gems: true, live_voice: true, live_video: false },
        allowed_models: ["openai/gpt-oss-120b", "gemini-4-hydrogen"],
      },
    ]);

    vi.mocked(getUserByokStatus).mockResolvedValueOnce({
      configured: true,
      keyHint: "AIza...9x2Q",
      updatedAt: "2026-12-18T12:00:00.000Z",
    });
    const res = await GET();
    expect(consumeRateLimit).toHaveBeenCalledWith("features-limits:u@test.com", {
      limit: 60,
      windowSeconds: 60,
    });
    expect(getAllRankConfigs).toHaveBeenCalledWith({ bypassCache: true });
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.currentUser.rank).toBe("basic");
    expect(json.data.currentUser.hasByok).toBe(true);
    expect(json.data.currentUser.dailyMessagesUsed).toBe(7);
    expect(json.data.currentUser.liveUsageToday.live1Seconds).toBe(120);
    expect(json.data.ranks[0].dailyLive1Minutes).toBe(12);
    expect(json.data.ranks[0].imageBatchLimits.source).toBe("rank_config");
    expect(json.data.ranks[0].allowedModels.map((m: { id: string }) => m.id)).toEqual([
      "gemini-4-hydrogen",
      "openai/gpt-oss-120b",
    ]);
  });
});
