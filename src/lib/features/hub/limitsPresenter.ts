// /lib/features/hub/limitsPresenter.ts
// Pure mapper building dynamic /features?tab=limits payload from rank_configs, model registry, and usage.

import { normalizeImageBatchLimits } from "@/lib/core/imageBatchLimits";
import { canonicalizeAllowedModels } from "@/lib/core/modelAccess";
import { resolveModelComparisonEntries } from "@/lib/core/modelPricing";
import { UI_GROUP_LABELS } from "@/lib/core/modelRegistry";
import type { RankConfig } from "@/lib/core/rankConfigs";
import type { DailyLiveUsage, DynamicFeaturesLimitsResponse } from "@/lib/features/live/liveTypes";

export {
  classifyMinuteLimit,
  formatUsedMinutes,
  type FormattedQuotaKind,
} from "./limitsFormatting";

export interface BuildDynamicLimitsInput {
  userRank: "basic" | "pro" | "admin";
  dailyMessagesUsed: number;
  hasByok?: boolean;
  liveUsageToday: DailyLiveUsage;
  rankConfigs: readonly RankConfig[];
}

const RANK_TIER_B_DEFAULTS = {
  basic: { dictation: 10, live1: 5, duplex: 0, voice: true, video: false },
  pro: { dictation: 45, live1: 25, duplex: 5, voice: true, video: true },
  admin: { dictation: -1, live1: -1, duplex: -1, voice: true, video: true },
} as const;

function pickMinute(raw: unknown, fallback: number): number {
  return typeof raw === "number" && Number.isInteger(raw) && raw >= -1 ? raw : fallback;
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
      const defaults = RANK_TIER_B_DEFAULTS[cfg.rank];
      const allowedSet = new Set(canonicalizeAllowedModels(cfg.allowed_models ?? []));

      const allowedModels = modelEntries
        .filter((entry) => allowedSet.has(entry.model.id))
        .map((entry) => ({
          id: entry.model.id,
          name: entry.model.name ?? entry.model.id,
          uiGroup: UI_GROUP_LABELS[entry.model.uiGroup],
          contextWindow: entry.model.contextWindow,
          priceTier: entry.priceTier,
        }));

      const batchCfg = normalizeImageBatchLimits(cfg.image_batch_limits, cfg.rank);

      return {
        rank: cfg.rank,
        dailyMessageLimit: cfg.daily_message_limit,
        maxFileSizeMb: cfg.max_file_size_mb,
        dailyDictationMinutes: pickMinute(cfg.daily_dictation_minutes, defaults.dictation),
        dailyLive1Minutes: pickMinute(cfg.daily_live_1_minutes, defaults.live1),
        dailyLiveDuplexMinutes: pickMinute(cfg.daily_live_duplex_minutes, defaults.duplex),
        features: {
          web_search: Boolean(cfg.features.web_search),
          unlimited_gems: Boolean(cfg.features.unlimited_gems),
          live_voice:
            typeof cfg.features.live_voice === "boolean" ? cfg.features.live_voice : defaults.voice,
          live_video:
            typeof cfg.features.live_video === "boolean" ? cfg.features.live_video : defaults.video,
        },
        imageBatchLimits: {
          source: "rank_config",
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
