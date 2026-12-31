// src/types/live.ts
// Shared Live Voice usage & dynamic limits response types (D5-F02).

export interface DailyLiveUsage {
  utcDate: string;
  dictationSeconds: number;
  live1Seconds: number;
  liveDuplexSeconds: number;
}

export interface DynamicFeaturesLimitsResponse {
  currentUser: {
    rank: "basic" | "pro" | "admin";
    dailyMessagesUsed: number;
    hasByok?: boolean;
    liveUsageToday: DailyLiveUsage;
  };
  ranks: Array<{
    rank: "basic" | "pro" | "admin";
    dailyMessageLimit: number;
    maxFileSizeMb: number;
    dailyDictationMinutes: number;
    dailyLive1Minutes: number;
    dailyLiveDuplexMinutes: number;
    features: {
      web_search: boolean;
      unlimited_gems: boolean;
      live_voice: boolean;
      live_video: boolean;
    };
    imageBatchLimits: {
      source: "rank_config" | "system_constant";
      maxBatchSize: number;
      quotas: Record<number, number>;
    };
    allowedModels: Array<{
      id: string;
      name: string;
      uiGroup: string;
      contextWindow: number;
      priceTier: "free" | "budget" | "standard" | "premium";
    }>;
  }>;
}
