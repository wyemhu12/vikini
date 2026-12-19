// /lib/core/rankConfigs.ts
// Rank configuration fetching, Redis caching, Tier B Live quota normalization, and invalidation.

import { getSupabaseAdmin } from "./supabase.server";
import { getSharedRedis } from "./redis.server";
import { logger } from "@/lib/utils/logger";
import { ServiceUnavailableError } from "@/lib/utils/errors";
import { DEFAULT_MODEL, DEFAULT_GEMINI_UTILITY_MODEL } from "./modelRegistry";
import { canonicalizeAllowedModels } from "./modelAccess";
import {
  DEFAULT_IMAGE_BATCH_LIMITS,
  normalizeImageBatchLimits,
  type BatchGenLimitConfig,
} from "./imageBatchLimits";

const rankConfigsLogger = logger.withContext("rankConfigs");

export interface RankFeatures {
  web_search: boolean;
  unlimited_gems: boolean;
  live_voice?: boolean;
  live_video?: boolean;
  [key: string]: boolean | undefined;
}

export interface RankConfig {
  rank: "not_whitelisted" | "basic" | "pro" | "admin";
  daily_message_limit: number;
  max_file_size_mb: number;
  daily_dictation_minutes?: number;
  daily_live_1_minutes?: number;
  daily_live_duplex_minutes?: number;
  image_batch_limits?: BatchGenLimitConfig;
  features: RankFeatures;
  allowed_models?: string[];
}

export interface RankConfigFetchOptions {
  bypassCache?: boolean;
}

export type UserRank = RankConfig["rank"];

export interface ResolvedTierBLimits {
  dailyDictationMinutes: number;
  dailyLive1Minutes: number;
  dailyLiveDuplexMinutes: number;
  liveVoice: boolean;
  liveVideo: boolean;
}

export const APPROVED_RANKS: ReadonlySet<string> = new Set(["basic", "pro", "admin"]);

const CANONICAL_RANK_ORDER: ReadonlyArray<Exclude<UserRank, "not_whitelisted">> = [
  "basic",
  "pro",
  "admin",
];

const TIER_B_RANK_DEFAULTS: Record<UserRank, ResolvedTierBLimits> = {
  not_whitelisted: {
    dailyDictationMinutes: 0,
    dailyLive1Minutes: 0,
    dailyLiveDuplexMinutes: 0,
    liveVoice: false,
    liveVideo: false,
  },
  basic: {
    dailyDictationMinutes: 10,
    dailyLive1Minutes: 5,
    dailyLiveDuplexMinutes: 0,
    liveVoice: true,
    liveVideo: false,
  },
  pro: {
    dailyDictationMinutes: 45,
    dailyLive1Minutes: 25,
    dailyLiveDuplexMinutes: 5,
    liveVoice: true,
    liveVideo: true,
  },
  admin: {
    dailyDictationMinutes: -1,
    dailyLive1Minutes: -1,
    dailyLiveDuplexMinutes: -1,
    liveVoice: true,
    liveVideo: true,
  },
};

/** Used when an approved rank's config row is missing (keeps approved users working). */
export const BASIC_FALLBACK_CONFIG: RankConfig = {
  rank: "basic",
  daily_message_limit: 20,
  max_file_size_mb: 5,
  daily_dictation_minutes: 10,
  daily_live_1_minutes: 5,
  daily_live_duplex_minutes: 0,
  image_batch_limits: {
    ...DEFAULT_IMAGE_BATCH_LIMITS.basic,
    quotas: { ...DEFAULT_IMAGE_BATCH_LIMITS.basic.quotas },
  },
  features: { web_search: false, unlimited_gems: false, live_voice: true, live_video: false },
  allowed_models: [DEFAULT_MODEL, DEFAULT_GEMINI_UTILITY_MODEL],
};

/**
 * Used for unapproved / unknown ranks when no config row exists, and for missing profiles.
 * Denies everything (fail-closed).
 */
export const DENY_CONFIG: RankConfig = {
  rank: "not_whitelisted",
  daily_message_limit: 0,
  max_file_size_mb: 0,
  daily_dictation_minutes: 0,
  daily_live_1_minutes: 0,
  daily_live_duplex_minutes: 0,
  image_batch_limits: { maxBatchSize: 1, quotas: {} },
  features: { web_search: false, unlimited_gems: false, live_voice: false, live_video: false },
  allowed_models: [],
};

const RANK_CONFIGS_CACHE_KEY = "rank_configs:all";
const RANK_CONFIGS_TTL_SECONDS = 5 * 60; // 5 minutes

function pickMinuteLimit(raw: unknown, fallback: number): number {
  return typeof raw === "number" && Number.isInteger(raw) && raw >= -1 ? raw : fallback;
}

/**
 * Coalesces stale Redis cache entries or partial rows during rolling deploys
 * so Tier B quota columns and flags are always well-typed.
 */
export function normalizeRankConfig(raw: RankConfig): RankConfig {
  const rankKey: UserRank =
    raw.rank === "basic" || raw.rank === "pro" || raw.rank === "admin"
      ? raw.rank
      : "not_whitelisted";
  const defaults = TIER_B_RANK_DEFAULTS[rankKey];
  const rawFeatures = raw.features ?? { web_search: false, unlimited_gems: false };

  const isDenied = rankKey === "not_whitelisted";
  const imageBatchLimits = normalizeImageBatchLimits(raw.image_batch_limits, rankKey);
  const allowedModels = isDenied
    ? []
    : canonicalizeAllowedModels(Array.isArray(raw.allowed_models) ? raw.allowed_models : []);

  return {
    ...raw,
    rank: rankKey,
    daily_message_limit: isDenied ? 0 : raw.daily_message_limit,
    max_file_size_mb: isDenied ? 0 : raw.max_file_size_mb,
    daily_dictation_minutes: isDenied
      ? 0
      : pickMinuteLimit(raw.daily_dictation_minutes, defaults.dailyDictationMinutes),
    daily_live_1_minutes: isDenied
      ? 0
      : pickMinuteLimit(raw.daily_live_1_minutes, defaults.dailyLive1Minutes),
    daily_live_duplex_minutes: isDenied
      ? 0
      : pickMinuteLimit(raw.daily_live_duplex_minutes, defaults.dailyLiveDuplexMinutes),
    image_batch_limits: imageBatchLimits,
    features: isDenied
      ? {
          web_search: false,
          unlimited_gems: false,
          live_voice: false,
          live_video: false,
        }
      : {
          ...rawFeatures,
          web_search: Boolean(rawFeatures.web_search),
          unlimited_gems: Boolean(rawFeatures.unlimited_gems),
          live_voice:
            typeof rawFeatures.live_voice === "boolean"
              ? rawFeatures.live_voice
              : defaults.liveVoice,
          live_video:
            typeof rawFeatures.live_video === "boolean"
              ? rawFeatures.live_video
              : defaults.liveVideo,
        },
    allowed_models: allowedModels,
  };
}

export function resolveRankImageBatchLimits(config: RankConfig): BatchGenLimitConfig {
  return normalizeImageBatchLimits(config.image_batch_limits, config.rank);
}

export function resolveTierBLiveLimits(config: RankConfig): ResolvedTierBLimits {
  const normalized = normalizeRankConfig(config);
  return {
    dailyDictationMinutes: normalized.daily_dictation_minutes ?? 0,
    dailyLive1Minutes: normalized.daily_live_1_minutes ?? 0,
    dailyLiveDuplexMinutes: normalized.daily_live_duplex_minutes ?? 0,
    liveVoice: Boolean(normalized.features.live_voice),
    liveVideo: Boolean(normalized.features.live_video),
  };
}

/**
 * Get all rank configurations from Redis cache or Supabase database.
 */
export async function getRankConfigs(
  options?: RankConfigFetchOptions
): Promise<Map<string, RankConfig>> {
  const r = getSharedRedis();

  if (r && !options?.bypassCache) {
    try {
      const cached = await r.get<RankConfig[]>(RANK_CONFIGS_CACHE_KEY);
      if (cached && Array.isArray(cached)) {
        const map = new Map<string, RankConfig>();
        for (const config of cached) {
          const normalized = normalizeRankConfig(config);
          map.set(normalized.rank, normalized);
        }
        return map;
      }
    } catch (err) {
      rankConfigsLogger.warn("Redis cache read error:", err);
    }
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.from("rank_configs").select("*").order("rank");

  if (error) {
    rankConfigsLogger.error("Failed to fetch rank configs:", error);
    throw new ServiceUnavailableError("Unable to load rank configuration");
  }

  const configs = ((data || []) as RankConfig[]).map(normalizeRankConfig);
  const map = new Map<string, RankConfig>();
  for (const config of configs) {
    map.set(config.rank, config);
  }

  if (r && configs.length > 0) {
    try {
      await r.setex(RANK_CONFIGS_CACHE_KEY, RANK_CONFIGS_TTL_SECONDS, configs);
    } catch (err) {
      rankConfigsLogger.warn("Redis cache write error:", err);
    }
  }

  return map;
}

/**
 * Get all approved rank configurations ordered consistently (basic -> pro -> admin).
 */
export async function getAllRankConfigs(options?: RankConfigFetchOptions): Promise<RankConfig[]> {
  const configs = await getRankConfigs(options);
  return CANONICAL_RANK_ORDER.map((rank) => {
    const found = configs.get(rank);
    if (found) return found;
    return normalizeRankConfig({ ...BASIC_FALLBACK_CONFIG, rank });
  });
}

/**
 * Get rank config for a specific rank (fail-closed for unknown or unapproved ranks).
 */
export async function getRankConfig(
  rank: string,
  options?: RankConfigFetchOptions
): Promise<RankConfig> {
  const configs = await getRankConfigs(options);
  const config = configs.get(rank);

  if (config) return config;

  if (APPROVED_RANKS.has(rank)) {
    rankConfigsLogger.warn(`Rank config missing for "${rank}", falling back to basic`);
    return configs.get("basic") || BASIC_FALLBACK_CONFIG;
  }
  if (rank !== "not_whitelisted") {
    rankConfigsLogger.error(`Unknown rank "${rank}", denying access`);
  }
  return DENY_CONFIG;
}

/**
 * Invalidate rank configs cache (call when admin updates configs).
 */
export async function invalidateRankConfigsCache(): Promise<void> {
  const r = getSharedRedis();
  if (r) {
    try {
      await r.del(RANK_CONFIGS_CACHE_KEY);
    } catch (err) {
      rankConfigsLogger.warn("Failed to invalidate cache:", err);
    }
  }
}
