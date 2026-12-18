"use client";

import React, { useState, useEffect, useCallback } from "react";
import { AlertCircle, Check, KeyRound, Lock, RotateCcw } from "lucide-react";
import type { DynamicFeaturesLimitsResponse } from "@/lib/features/live/liveTypes";
import { classifyMinuteLimit, formatUsedMinutes } from "@/lib/features/hub/limitsPresenter";
import { readStoredApiKey } from "@/lib/features/image-gen/studioHelpers";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import SettingsModal from "@/app/features/image-gen/components/SettingsModal";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";

export function FeatureLimitsTab() {
  const { t } = useLanguage();
  const [data, setData] = useState<DynamicFeaturesLimitsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasByok, setHasByok] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const syncByokState = useCallback(() => {
    setHasByok(Boolean(readStoredApiKey("vikini-gemini-key")));
  }, []);

  const loadLimits = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch("/api/features/limits", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || t("featuresHubLoadError"));
      }
      setData(json.data as DynamicFeaturesLimitsResponse);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t("featuresHubLoadError");
      logger.error("[FeatureLimitsTab] Failed to fetch dynamic limits:", err);
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    syncByokState();
    void loadLimits();
  }, [loadLimits, syncByokState]);

  const formatMinutes = (minutes: number): string => {
    const info = classifyMinuteLimit(minutes);
    if (info.kind === "unlimited") return t("featuresHubUnlimitedValue");
    if (info.kind === "locked") return t("featuresHubLockedValue");
    return t("featuresHubMinutesUnit").replace("{count}", String(info.minutes));
  };

  const renderUsagePill = (label: string, usedSeconds: number, limitMinutes: number) => {
    const info = classifyMinuteLimit(limitMinutes);
    const usedText = formatUsedMinutes(usedSeconds);
    const summary =
      hasByok || info.kind === "unlimited"
        ? t("featuresHubUsedUnlimitedValue").replace("{used}", usedText)
        : info.kind === "locked"
          ? t("featuresHubLockedValue")
          : t("featuresHubUsedMinutesValue")
              .replace("{used}", usedText)
              .replace("{limit}", String(info.minutes));

    return (
      <div className="rounded-xl border border-(--line) bg-(--raised) px-3 py-2.5">
        <div className="text-xs text-(--muted)">{label}</div>
        <div className="mt-1 text-sm font-semibold text-(--text)">{summary}</div>
      </div>
    );
  };

  if (loading) {
    return (
      <div role="status" className="space-y-4">
        <span className="sr-only">{t("loadingConfigs")}</span>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-(--danger)/30 bg-(--danger)/10 p-4 text-(--danger)"
      >
        <div className="flex items-center gap-2 text-sm font-medium">
          <AlertCircle aria-hidden="true" className="h-5 w-5 shrink-0" />
          <span>{error}</span>
        </div>
        <button
          type="button"
          onClick={() => void loadLimits()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-(--line) bg-(--raised) px-3 py-1.5 text-xs font-semibold text-(--text) hover:bg-(--raised-hover) cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
        >
          <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
          {t("tryAgain")}
        </button>
      </div>
    );
  }

  if (!data || data.ranks.length === 0) {
    return (
      <EmptyState
        title={t("featuresHubLoadError")}
        action={{ label: t("tryAgain"), onClick: () => void loadLimits() }}
      />
    );
  }

  const currentRankConfig =
    data.ranks.find((r) => r.rank === data.currentUser.rank) ?? data.ranks[0];

  return (
    <div className="space-y-6">
      {/* Current User Summary + Today Usage */}
      <section className="rounded-2xl border border-(--line) bg-(--surface) p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-medium text-(--muted)">
              {t("featuresHubYourRankLabel")}
            </div>
            <div className="mt-1 flex items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-(--soft) border border-(--accent)/30 px-3 py-1 text-sm font-semibold capitalize text-(--text)">
                {data.currentUser.rank}
              </span>
              {hasByok && (
                <span className="inline-flex items-center gap-1 rounded-full bg-(--accent) px-2.5 py-0.5 text-xs font-semibold text-(--on-accent)">
                  <KeyRound aria-hidden="true" className="h-3 w-3" />
                  {t("liveByokBadge")}
                </span>
              )}
            </div>
          </div>

          <div className="text-xs text-(--muted)">
            {t("featuresHubTodayUsageLabel")}: {data.currentUser.liveUsageToday.utcDate}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-(--line) bg-(--raised) px-3 py-2.5">
            <div className="text-xs text-(--muted)">{t("featuresHubRowDailyMsgs")}</div>
            <div className="mt-1 text-sm font-semibold text-(--text)">
              {data.currentUser.dailyMessagesUsed} /{" "}
              {currentRankConfig.dailyMessageLimit < 0
                ? t("featuresHubUnlimitedValue")
                : currentRankConfig.dailyMessageLimit}
            </div>
          </div>
          {renderUsagePill(
            t("featuresHubRowDictation"),
            data.currentUser.liveUsageToday.dictationSeconds,
            currentRankConfig.dailyDictationMinutes
          )}
          {renderUsagePill(
            t("featuresHubRowLive1"),
            data.currentUser.liveUsageToday.live1Seconds,
            currentRankConfig.dailyLive1Minutes
          )}
          {renderUsagePill(
            t("featuresHubRowLiveDuplex"),
            data.currentUser.liveUsageToday.liveDuplexSeconds,
            currentRankConfig.dailyLiveDuplexMinutes
          )}
        </div>
      </section>

      {/* Dynamic Rank Comparison Table / Cards */}
      <section className="rounded-2xl border border-(--line) bg-(--surface) overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-(--line) bg-(--raised)">
                <th className="p-4 text-xs font-semibold text-(--muted)">
                  {t("featuresHubColMetric")}
                </th>
                {data.ranks.map((r) => (
                  <th
                    key={r.rank}
                    className={`p-4 text-sm font-semibold capitalize ${
                      r.rank === data.currentUser.rank ? "text-(--accent)" : "text-(--text)"
                    }`}
                  >
                    {r.rank}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-(--line) text-sm">
              <tr>
                <td className="p-4 font-medium text-(--text)">{t("featuresHubRowDailyMsgs")}</td>
                {data.ranks.map((r) => (
                  <td key={r.rank} className="p-4 text-(--muted)">
                    {r.dailyMessageLimit < 0 ? t("featuresHubUnlimitedValue") : r.dailyMessageLimit}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-medium text-(--text)">{t("featuresHubRowMaxFileSize")}</td>
                {data.ranks.map((r) => (
                  <td key={r.rank} className="p-4 text-(--muted)">
                    {r.maxFileSizeMb} MB
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-medium text-(--text)">{t("featuresHubRowDictation")}</td>
                {data.ranks.map((r) => (
                  <td key={r.rank} className="p-4 text-(--muted)">
                    {formatMinutes(r.dailyDictationMinutes)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-medium text-(--text)">{t("featuresHubRowLive1")}</td>
                {data.ranks.map((r) => (
                  <td key={r.rank} className="p-4 text-(--muted)">
                    {formatMinutes(r.dailyLive1Minutes)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-medium text-(--text)">{t("featuresHubRowLiveDuplex")}</td>
                {data.ranks.map((r) => (
                  <td key={r.rank} className="p-4 text-(--muted)">
                    {formatMinutes(r.dailyLiveDuplexMinutes)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-medium text-(--text)">{t("featuresHubRowLiveVideo")}</td>
                {data.ranks.map((r) => (
                  <td key={r.rank} className="p-4">
                    {r.features.live_video ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-(--success)">
                        <Check aria-hidden="true" className="h-3.5 w-3.5" />
                        {t("featuresHubYes")}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-(--muted)">
                        <Lock aria-hidden="true" className="h-3.5 w-3.5" />
                        {t("featuresHubLockedValue")}
                      </span>
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-medium text-(--text)">{t("featuresHubRowWebSearch")}</td>
                {data.ranks.map((r) => (
                  <td key={r.rank} className="p-4 text-(--muted)">
                    {r.features.web_search ? t("featuresHubYes") : t("featuresHubNo")}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-medium text-(--text)">
                  {t("featuresHubRowUnlimitedGems")}
                </td>
                {data.ranks.map((r) => (
                  <td key={r.rank} className="p-4 text-(--muted)">
                    {r.features.unlimited_gems ? t("featuresHubYes") : t("featuresHubNo")}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 align-top">
                  <div className="font-medium text-(--text)">{t("featuresHubRowImageBatch")}</div>
                  <div className="text-xs text-(--muted)">
                    {t("featuresHubImageBatchSystemNote")}
                  </div>
                </td>
                {data.ranks.map((r) => (
                  <td key={r.rank} className="p-4 align-top text-xs text-(--muted) space-y-1">
                    <div className="font-semibold text-(--text)">
                      ≤ {r.imageBatchLimits.maxBatchSize}
                    </div>
                    {Object.entries(r.imageBatchLimits.quotas).map(([size, quota]) => (
                      <div key={size}>
                        {size}× ({quota})
                      </div>
                    ))}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 align-top font-medium text-(--text)">
                  {t("featuresHubRowModels")}
                </td>
                {data.ranks.map((r) => (
                  <td key={r.rank} className="p-4 align-top space-y-2">
                    <div className="text-xs font-semibold text-(--accent)">
                      {t("featuresHubModelCount").replace(
                        "{count}",
                        String(r.allowedModels.length)
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {r.allowedModels.map((model) => (
                        <span
                          key={model.id}
                          className="inline-flex items-center rounded-md border border-(--line) bg-(--raised) px-2 py-0.5 text-xs text-(--text)"
                        >
                          {model.name}
                        </span>
                      ))}
                    </div>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* BYOK Callout */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-(--accent)/30 bg-(--soft) p-5">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-(--text)">{t("featuresHubByokNoteTitle")}</h2>
          <p className="text-xs text-(--muted) leading-relaxed">{t("featuresHubByokNoteDesc")}</p>
        </div>
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-(--accent) px-4 py-2 text-xs font-semibold text-(--on-accent) hover:brightness-110 transition-[filter] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
        >
          <KeyRound aria-hidden="true" className="h-4 w-4" />
          {t("featuresHubOpenSettings")}
        </button>
      </section>

      <SettingsModal
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        onKeySaved={syncByokState}
      />
    </div>
  );
}
