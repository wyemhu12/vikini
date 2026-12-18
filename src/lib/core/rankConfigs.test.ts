import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getAllRankConfigs,
  getRankConfig,
  invalidateRankConfigsCache,
  normalizeRankConfig,
  resolveTierBLiveLimits,
  type RankConfig,
} from "./rankConfigs";
import { resetSharedRedisForTests } from "./redis.server";
import { ServiceUnavailableError } from "@/lib/utils/errors";

type QueryResult = { data: unknown; error: { message: string } | null };
let rankRowsResult: QueryResult = { data: [], error: null };

vi.mock("./supabase.server", () => ({
  getSupabaseAdmin: () => ({
    from: () => ({
      select: () => ({
        order: () => Promise.resolve(rankRowsResult),
      }),
    }),
  }),
}));

const mockRedis = {
  get: vi.fn().mockResolvedValue(null),
  setex: vi.fn().mockResolvedValue("OK"),
  del: vi.fn().mockResolvedValue(1),
};

vi.mock("@upstash/redis", () => ({
  Redis: vi.fn().mockImplementation(function () {
    return mockRedis;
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

describe("rankConfigs (Tier B & rolling cache normalization)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetSharedRedisForTests();
    mockRedis.get.mockResolvedValue(null);
    rankRowsResult = {
      data: [
        {
          rank: "admin",
          daily_message_limit: 9999,
          max_file_size_mb: 500,
          daily_dictation_minutes: -1,
          daily_live_1_minutes: -1,
          daily_live_duplex_minutes: -1,
          features: { web_search: true, unlimited_gems: true, live_voice: true, live_video: true },
          allowed_models: ["gemini-4-neon"],
        },
        {
          rank: "basic",
          daily_message_limit: 100,
          max_file_size_mb: 10,
          daily_dictation_minutes: 10,
          daily_live_1_minutes: 5,
          daily_live_duplex_minutes: 0,
          features: { web_search: true, unlimited_gems: true, live_voice: true, live_video: false },
          allowed_models: ["openai/gpt-oss-120b"],
        },
        {
          rank: "pro",
          daily_message_limit: 500,
          max_file_size_mb: 50,
          daily_dictation_minutes: 45,
          daily_live_1_minutes: 25,
          daily_live_duplex_minutes: 5,
          features: { web_search: true, unlimited_gems: true, live_voice: true, live_video: true },
          allowed_models: ["gemini-4-hydrogen"],
        },
      ],
      error: null,
    };
  });

  it("returns ordered approved rank configs with Tier B minutes and flags", async () => {
    const all = await getAllRankConfigs();
    expect(all.map((c) => c.rank)).toEqual(["basic", "pro", "admin"]);
    expect(resolveTierBLiveLimits(all[0])).toEqual({
      dailyDictationMinutes: 10,
      dailyLive1Minutes: 5,
      dailyLiveDuplexMinutes: 0,
      liveVoice: true,
      liveVideo: false,
    });
    expect(resolveTierBLiveLimits(all[2])).toEqual({
      dailyDictationMinutes: -1,
      dailyLive1Minutes: -1,
      dailyLiveDuplexMinutes: -1,
      liveVoice: true,
      liveVideo: true,
    });
  });

  it("coalesces stale Redis cache entries missing Tier B columns during rolling deploy", async () => {
    mockRedis.get.mockResolvedValueOnce([
      {
        rank: "pro",
        daily_message_limit: 500,
        max_file_size_mb: 50,
        features: { web_search: true, unlimited_gems: true },
        allowed_models: ["gemini-4-hydrogen"],
      } satisfies RankConfig,
    ]);

    const pro = await getRankConfig("pro");
    expect(pro.daily_dictation_minutes).toBe(45);
    expect(pro.daily_live_1_minutes).toBe(25);
    expect(pro.daily_live_duplex_minutes).toBe(5);
    expect(pro.features.live_voice).toBe(true);
    expect(pro.features.live_video).toBe(true);
  });

  it("fails closed for not_whitelisted and unknown ranks", async () => {
    const deny = await getRankConfig("not_whitelisted");
    expect(deny.daily_dictation_minutes).toBe(0);
    expect(deny.daily_live_1_minutes).toBe(0);
    expect(deny.daily_live_duplex_minutes).toBe(0);
    expect(deny.features.live_voice).toBe(false);
    expect(deny.features.live_video).toBe(false);

    const unknown = normalizeRankConfig({
      rank: "unknown" as RankConfig["rank"],
      daily_message_limit: 0,
      max_file_size_mb: 0,
      features: { web_search: false, unlimited_gems: false },
    });
    expect(unknown.rank).toBe("not_whitelisted");
    expect(unknown.daily_live_1_minutes).toBe(0);
  });

  it("throws ServiceUnavailableError on DB failure and invalidates Redis key", async () => {
    rankRowsResult = { data: null, error: { message: "connection timeout" } };
    await expect(getAllRankConfigs()).rejects.toBeInstanceOf(ServiceUnavailableError);

    await invalidateRankConfigsCache();
    expect(mockRedis.del).toHaveBeenCalledWith("rank_configs:all");
  });
});
