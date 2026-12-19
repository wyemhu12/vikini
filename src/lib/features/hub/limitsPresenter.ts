// /lib/features/hub/limitsPresenter.ts
// Pure mapper building dynamic /features?tab=limits payload from rank_configs, model registry, and usage.

import { BATCH_GEN_LIMITS } from "@/lib/core/batchGenQuota";
import { resolveModelComparisonEntries } from "@/lib/core/modelPricing";
import { UI_GROUP_LABELS, coerceStoredModel, normalizeModelForApi } from "@/lib/core/modelRegistry";
import { resolveTierBLiveLimits, type RankConfig } from "@/lib/core/rankConfigs";
import type { DailyLiveUsage } from "@/lib/features/live/liveQuota.server";
import type { DynamicFeaturesLimitsResponse } from "@/lib/features/live/liveTypes";

export interface BuildDynamicLimitsInput {
  userRank: "basic" | "pro" | "admin";
  dailyMessagesUsed: number;
  hasByok?: boolean;
  liveUsageToday: DailyLiveUsage;
  rankConfigs: readonly RankConfig[];
}

export function buildDynamicLimitsResponse(
  input: BuildDynamicLimitsInput
): DynamicFeaturesLimitsResponse {
  const modelEntries = resolveModelComparisonEntries();

  const ranks: DynamicFeaturesLimitsResponse["ranks"] = input.rankConfigs
    .filter(
      (cfg): cfg is RankConfig & { rank: "basic" | "pro" | "admin" } =>
        cfg.rank === "basic" || cfg.rank === "pro" || cfg.rank === "admin"
    )
    .map((cfg) => {
      const tierB = resolveTierBLiveLimits(cfg);
      const allowedSet = new Set(
        (cfg.allowed_models ?? []).flatMap((m) => [
          m,
          normalizeModelForApi(m),
          coerceStoredModel(m),
        ])
      );

      const allowedModels = modelEntries
        .filter(
          (entry) =>
            allowedSet.has(entry.model.id) ||
            allowedSet.has(normalizeModelForApi(entry.model.id)) ||
            allowedSet.has(coerceStoredModel(entry.model.id))
        )
        .map((entry) => ({
          id: entry.model.id,
          name: entry.model.name ?? entry.model.id,
          uiGroup: UI_GROUP_LABELS[entry.model.uiGroup],
          contextWindow: entry.model.contextWindow,
          priceTier: entry.priceTier,
        }));

      const batchCfg = BATCH_GEN_LIMITS[cfg.rank] ?? BATCH_GEN_LIMITS.basic;

      return {
        rank: cfg.rank,
        dailyMessageLimit: cfg.daily_message_limit,
        maxFileSizeMb: cfg.max_file_size_mb,
        dailyDictationMinutes: tierB.dailyDictationMinutes,
        dailyLive1Minutes: tierB.dailyLive1Minutes,
        dailyLiveDuplexMinutes: tierB.dailyLiveDuplexMinutes,
        features: {
          web_search: Boolean(cfg.features.web_search),
          unlimited_gems: Boolean(cfg.features.unlimited_gems),
          live_voice: tierB.liveVoice,
          live_video: tierB.liveVideo,
        },
        imageBatchLimits: {
          source: "system_constant",
          maxBatchSize: batchCfg.maxBatchSize,
          quotas: { ...batchCfg.quotas },
        },
        allowedModels,
      };
    });

  return {
    currentUser: {
      rank: input.userRank,
      dailyMessagesUsed: input.dailyMessagesUsed,
      ...(input.hasByok !== undefined ? { hasByok: input.hasByok } : {}),
      liveUsageToday: {
        utcDate: input.liveUsageToday.utcDate,
        dictationSeconds: input.liveUsageToday.dictationSeconds,
        live1Seconds: input.liveUsageToday.live1Seconds,
        liveDuplexSeconds: input.liveUsageToday.liveDuplexSeconds,
      },
    },
    ranks,
  };
}

export type FormattedQuotaKind = "unlimited" | "locked" | "minutes";

export function classifyMinuteLimit(minutes: number): {
  kind: FormattedQuotaKind;
  minutes: number;
} {
  if (minutes === -1) return { kind: "unlimited", minutes: -1 };
  if (minutes <= 0) return { kind: "locked", minutes: 0 };
  return { kind: "minutes", minutes };
}

export function formatUsedMinutes(seconds: number): string {
  const mins = Math.round((Math.max(0, seconds) / 60) * 10) / 10;
  return Number.isInteger(mins) ? String(mins) : mins.toFixed(1);
}
