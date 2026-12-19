import { describe, it, expect } from "vitest";
import {
  buildDynamicLimitsResponse,
  classifyMinuteLimit,
  formatUsedMinutes,
} from "./limitsPresenter";
import type { RankConfig } from "@/lib/core/rankConfigs";

describe("limitsPresenter", () => {
  const configs: RankConfig[] = [
    {
      rank: "basic",
      daily_message_limit: 100,
      max_file_size_mb: 10,
      daily_dictation_minutes: 12,
      daily_live_1_minutes: 8,
      daily_live_duplex_minutes: 0,
      image_batch_limits: { maxBatchSize: 3, quotas: { 2: 15, 3: 4 } },
      features: { web_search: true, unlimited_gems: true, live_voice: true, live_video: false },
      allowed_models: ["openai/gpt-oss-120b", "gemini-4-hydrogen", "stale-deleted-id"],
    },
    {
      rank: "pro",
      daily_message_limit: 500,
      max_file_size_mb: 50,
      daily_dictation_minutes: 45,
      daily_live_1_minutes: 25,
      daily_live_duplex_minutes: 5,
      features: { web_search: true, unlimited_gems: true, live_voice: true, live_video: true },
      allowed_models: ["gemini-4-neon"],
    },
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
  ];

  it("maps updated rank_configs, dynamic allowed_models, and BATCH_GEN_LIMITS accurately", () => {
    const res = buildDynamicLimitsResponse({
      userRank: "basic",
      dailyMessagesUsed: 14,
      hasByok: true,
      liveUsageToday: {
        utcDate: "2026-12-17",
        dictationSeconds: 90,
        live1Seconds: 120,
        liveDuplexSeconds: 0,
      },
      rankConfigs: configs,
    });

    expect(res.currentUser.rank).toBe("basic");
    expect(res.currentUser.hasByok).toBe(true);
    expect(res.ranks[0].dailyLive1Minutes).toBe(8);
    expect(res.ranks[0].allowedModels.map((m) => m.id)).toEqual([
      "gemini-4-hydrogen",
      "openai/gpt-oss-120b",
    ]);
    expect(res.ranks[0].imageBatchLimits).toEqual({
      source: "rank_config",
      maxBatchSize: 3,
      quotas: { 2: 15, 3: 4 },
    });
    expect(res.ranks[2].dailyLiveDuplexMinutes).toBe(-1);
  });

  it("drops stale unknown model IDs without ghost GPT-OSS 120B fallback", () => {
    const res = buildDynamicLimitsResponse({
      userRank: "pro",
      dailyMessagesUsed: 0,
      liveUsageToday: {
        utcDate: "2026-12-19",
        dictationSeconds: 0,
        live1Seconds: 0,
        liveDuplexSeconds: 0,
      },
      rankConfigs: [
        {
          rank: "pro",
          daily_message_limit: 500,
          max_file_size_mb: 50,
          features: { web_search: true, unlimited_gems: true, live_voice: true, live_video: true },
          allowed_models: ["gemini-4-hydrogen", "deleted-legacy-id"],
        },
      ],
    });
    expect(res.ranks[0].allowedModels.map((m) => m.id)).toEqual(["gemini-4-hydrogen"]);
  });

  it("classifies -1 as unlimited, 0 as locked, and formats used seconds cleanly", () => {
    expect(classifyMinuteLimit(-1)).toEqual({ kind: "unlimited", minutes: -1 });
    expect(classifyMinuteLimit(0)).toEqual({ kind: "locked", minutes: 0 });
    expect(classifyMinuteLimit(25)).toEqual({ kind: "minutes", minutes: 25 });
    expect(formatUsedMinutes(90)).toBe("1.5");
    expect(formatUsedMinutes(120)).toBe("2");
  });
});
