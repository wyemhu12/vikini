"use client";

import { Cpu, Lock } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";

export interface AdminRankConfig {
  rank: "not_whitelisted" | "basic" | "pro" | "admin";
  daily_message_limit: number;
  max_file_size_mb: number;
  daily_dictation_minutes?: number;
  daily_live_1_minutes?: number;
  daily_live_duplex_minutes?: number;
  features: {
    web_search: boolean;
    unlimited_gems: boolean;
    live_voice?: boolean;
    live_video?: boolean;
  };
  allowed_models?: string[];
}

interface RankConfigCardProps {
  config: AdminRankConfig;
  onUpdateField: (rank: string, field: string, value: unknown) => void;
  onOpenModelsModal: (rank: string) => void;
}

const LIVE_QUOTA_FIELDS = [
  {
    field: "daily_dictation_minutes",
    labelKey: "adminDictationMinutes",
    defaultVal: 0,
  },
  {
    field: "daily_live_1_minutes",
    labelKey: "adminLive1Minutes",
    defaultVal: 0,
  },
  {
    field: "daily_live_duplex_minutes",
    labelKey: "adminLiveDuplexMinutes",
    defaultVal: 0,
  },
] as const;

const FEATURE_FLAGS = [
  { field: "features.web_search", key: "web_search", labelKey: "webSearch", defaultVal: false },
  {
    field: "features.unlimited_gems",
    key: "unlimited_gems",
    labelKey: "unlimitedGems",
    defaultVal: false,
  },
  {
    field: "features.live_voice",
    key: "live_voice",
    labelKey: "adminLiveVoiceFlag",
    defaultVal: true,
  },
  {
    field: "features.live_video",
    key: "live_video",
    labelKey: "adminLiveVideoFlag",
    defaultVal: false,
  },
] as const;

export function RankConfigCard({ config, onUpdateField, onOpenModelsModal }: RankConfigCardProps) {
  const { t } = useLanguage();
  const isReadOnly = config.rank === "not_whitelisted";

  return (
    <div className="p-5 rounded-lg bg-(--raised) border border-(--line)">
      <div className="flex items-center justify-between gap-2 mb-4">
        <h3 className="text-lg font-semibold text-(--text) capitalize">{config.rank}</h3>
        {isReadOnly && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-(--surface) border border-(--line) text-(--muted)">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            {t("adminReadOnlyNotWhitelisted")}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label
            htmlFor={`rank-${config.rank}-daily-limit`}
            className="block text-sm font-medium text-(--muted) mb-2"
          >
            {t("dailyMessageLimit")}
          </label>
          <Input
            id={`rank-${config.rank}-daily-limit`}
            type="number"
            disabled={isReadOnly}
            value={config.daily_message_limit}
            onChange={(e) =>
              onUpdateField(
                config.rank,
                "daily_message_limit",
                Math.min(Math.max(0, parseInt(e.target.value, 10) || 0), 2147483647)
              )
            }
            className="w-full bg-(--raised) border-(--line) text-(--text) focus-visible:ring-(--accent)/50"
          />
        </div>

        <div>
          <label
            htmlFor={`rank-${config.rank}-max-file-size`}
            className="block text-sm font-medium text-(--muted) mb-2"
          >
            {t("maxFileSize")}
          </label>
          <Input
            id={`rank-${config.rank}-max-file-size`}
            type="number"
            disabled={isReadOnly}
            value={config.max_file_size_mb}
            onChange={(e) =>
              onUpdateField(
                config.rank,
                "max_file_size_mb",
                Math.min(Math.max(0, parseInt(e.target.value, 10) || 0), 2147483647)
              )
            }
            className="w-full bg-(--raised) border-(--line) text-(--text) focus-visible:ring-(--accent)/50"
          />
        </div>

        <div className="md:col-span-2 pt-2 border-t border-(--line)">
          <div className="text-sm font-medium text-(--muted) mb-3">{t("adminLiveVoiceQuotas")}</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {LIVE_QUOTA_FIELDS.map(({ field, labelKey, defaultVal }) => {
              const current = config[field] ?? defaultVal;
              const isUnlimited = current === -1;
              const inputId = `rank-${config.rank}-${field}`;
              return (
                <div
                  key={field}
                  className="p-3 rounded-lg bg-(--surface) border border-(--line) space-y-2"
                >
                  <label htmlFor={inputId} className="block text-xs font-medium text-(--muted)">
                    {t(labelKey)}
                  </label>
                  <Input
                    id={inputId}
                    type="number"
                    min={-1}
                    max={1440}
                    disabled={isReadOnly || isUnlimited}
                    value={current}
                    onChange={(e) => {
                      const parsed = parseInt(e.target.value, 10);
                      const clamped = Number.isNaN(parsed)
                        ? 0
                        : Math.min(Math.max(-1, parsed), 1440);
                      onUpdateField(config.rank, field, clamped);
                    }}
                    className="w-full bg-(--raised) border-(--line) text-(--text)"
                  />
                  <label className="flex items-center gap-2 text-xs text-(--muted) cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={isReadOnly}
                      checked={isUnlimited}
                      onChange={(e) => onUpdateField(config.rank, field, e.target.checked ? -1 : 0)}
                      className="w-3.5 h-3.5 rounded bg-(--raised) border-(--line) text-(--accent)"
                    />
                    <span>{t("adminUnlimitedToggle")}</span>
                  </label>
                </div>
              );
            })}
          </div>
        </div>

        <div className="md:col-span-2">
          <div className="block text-sm font-medium text-(--muted) mb-2">{t("features")}</div>
          <div className="flex flex-wrap gap-4">
            {FEATURE_FLAGS.map(({ field, key, labelKey, defaultVal }) => {
              const checked = isReadOnly
                ? false
                : typeof config.features?.[key] === "boolean"
                  ? config.features[key]
                  : defaultVal;
              return (
                <label key={key} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isReadOnly}
                    checked={Boolean(checked)}
                    onChange={(e) => onUpdateField(config.rank, field, e.target.checked)}
                    className="w-4 h-4 rounded bg-(--raised) border-(--line) text-(--accent) focus:ring-(--accent)/50"
                  />
                  <span className="text-sm text-(--text)">{t(labelKey)}</span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="md:col-span-2">
          <div className="block text-sm font-medium text-(--muted) mb-2">{t("allowedModels")}</div>
          <button
            type="button"
            disabled={isReadOnly}
            onClick={() => onOpenModelsModal(config.rank)}
            className="flex items-center gap-2 px-4 py-2 bg-(--surface) text-(--accent) rounded-lg hover:bg-(--raised-hover) border border-(--accent)/30 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
          >
            <Cpu className="w-4 h-4" />
            {t("configureModels")} ({config.allowed_models?.length || 0})
          </button>
        </div>
      </div>
    </div>
  );
}
