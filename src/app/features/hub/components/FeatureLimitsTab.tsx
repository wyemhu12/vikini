"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { AlertCircle, Check, KeyRound, Lock, RefreshCw, RotateCcw } from "lucide-react";
import type { DynamicFeaturesLimitsResponse } from "@/lib/features/live/liveTypes";
import { isStrataLocalModel } from "@/lib/core/modelRegistry";
import { classifyMinuteLimit, formatUsedMinutes } from "@/lib/features/hub/limitsFormatting";
import { getByokMutationVersion, useByokStore } from "@/lib/store/byokStore";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import SettingsModal from "@/app/features/image-gen/components/SettingsModal";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";

const RING_RADIUS = 22;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const AUTO_REFETCH_THROTTLE_MS = 2000;

function getRankGridClass(count: number): string {
  if (count <= 1) return "grid-cols-1 max-w-md mx-auto";
  if (count === 2) return "grid-cols-1 md:grid-cols-2";
  if (count === 3) return "grid-cols-1 lg:grid-cols-3";
  return "grid-cols-1 md:grid-cols-2 xl:grid-cols-4";
}

function UsageRing({ percent, unlimited }: { percent: number; unlimited: boolean }) {
  const clamped = unlimited ? 100 : Math.min(100, Math.max(0, percent));
  const offset = RING_CIRCUMFERENCE - (clamped / 100) * RING_CIRCUMFERENCE;
  return (
    <svg viewBox="0 0 56 56" className="h-14 w-14 shrink-0 -rotate-90" aria-hidden="true">
      <circle cx="28" cy="28" r={RING_RADIUS} fill="none" stroke="var(--line)" strokeWidth="5" />
      <circle
        cx="28"
        cy="28"
        r={RING_RADIUS}
        fill="none"
        stroke={unlimited ? "var(--success)" : "var(--accent)"}
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray={RING_CIRCUMFERENCE}
        strokeDashoffset={offset}
      />
    </svg>
  );
}

export function FeatureLimitsTab() {
  const { t } = useLanguage();
  const [data, setData] = useState<DynamicFeaturesLimitsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasByok = useByokStore((s) => s.configured);
  const syncConfiguredFromServer = useByokStore((s) => s.syncConfiguredFromServer);
  const fetchByokStatus = useByokStore((s) => s.fetchStatus);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const inFlightRef = useRef(false);
  const lastFetchedAtRef = useRef(0);

  const syncByokState = useCallback(() => {
    void fetchByokStatus({ force: true });
  }, [fetchByokStatus]);

  const loadLimits = useCallback(
    async (options?: { silent?: boolean }) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      const silent = Boolean(options?.silent);
      try {
        if (silent) {
          setRefreshing(true);
        } else {
          setLoading(true);
          setError(null);
        }
        const capturedVersion = getByokMutationVersion();
        const res = await fetch("/api/features/limits", { cache: "no-store" });
        const json = await res.json();
        if (!res.ok || !json?.success) {
          throw new Error(json?.error?.message || t("featuresHubLoadError"));
        }
        const payload = json.data as DynamicFeaturesLimitsResponse;
        setData(payload);
        setError(null);
        lastFetchedAtRef.current = Date.now();
        if (typeof payload.currentUser.hasByok === "boolean") {
          syncConfiguredFromServer(payload.currentUser.hasByok, capturedVersion);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : t("featuresHubLoadError");
        logger.error("[FeatureLimitsTab] Failed to fetch dynamic limits:", err);
        if (!silent) {
          setError(msg);
        }
        toast.error(msg);
      } finally {
        inFlightRef.current = false;
        setLoading(false);
        setRefreshing(false);
      }
    },
    [syncConfiguredFromServer, t]
  );

  useEffect(() => {
    void loadLimits();
  }, [loadLimits]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const maybeRefetch = () => {
      if (document.visibilityState === "hidden") return;
      if (Date.now() - lastFetchedAtRef.current < AUTO_REFETCH_THROTTLE_MS) return;
      void loadLimits({ silent: true });
    };
    window.addEventListener("focus", maybeRefetch);
    document.addEventListener("visibilitychange", maybeRefetch);
    return () => {
      window.removeEventListener("focus", maybeRefetch);
      document.removeEventListener("visibilitychange", maybeRefetch);
    };
  }, [loadLimits]);

  const formatMinutes = (minutes: number, liveVoiceEnabled: boolean): string => {
    if (!liveVoiceEnabled) return t("featuresHubDisabledValue");
    const info = classifyMinuteLimit(minutes);
    if (info.kind === "unlimited") return t("featuresHubUnlimitedValue");
    if (info.kind === "locked") return t("featuresHubLockedValue");
    return t("featuresHubMinutesUnit").replace("{count}", String(info.minutes));
  };

  const renderMinuteCard = (
    label: string,
    usedSeconds: number,
    limitMinutes: number,
    liveVoiceEnabled: boolean
  ) => {
    const effectiveLimit = hasByok ? -1 : liveVoiceEnabled ? limitMinutes : 0;
    const info = classifyMinuteLimit(effectiveLimit);
    const usedText = formatUsedMinutes(usedSeconds);
    const isUnlimited = hasByok || info.kind === "unlimited";
    const pct =
      isUnlimited || info.kind === "locked" || info.minutes <= 0
        ? 0
        : (usedSeconds / (info.minutes * 60)) * 100;
    const summary = isUnlimited
      ? t("featuresHubUsedUnlimitedValue").replace("{used}", usedText)
      : !liveVoiceEnabled
        ? t("featuresHubDisabledValue")
        : info.kind === "locked"
          ? t("featuresHubLockedValue")
          : t("featuresHubUsedMinutesValue")
              .replace("{used}", usedText)
              .replace("{limit}", String(info.minutes));

    return (
      <div className="features-glass-card flex items-center gap-3.5 rounded-2xl p-4">
        <UsageRing percent={pct} unlimited={isUnlimited} />
        <div className="min-w-0 space-y-1">
          <div className="text-xs font-medium text-(--muted) leading-snug line-clamp-2">
            {label}
          </div>
          <div className="text-sm font-semibold text-(--text)">{summary}</div>
        </div>
      </div>
    );
  };

  if (loading) {
    return (
      <div role="status" className="space-y-6">
        <span className="sr-only">{t("loadingConfigs")}</span>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-80 rounded-2xl" />
          ))}
        </div>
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
  const currentLiveVoice = Boolean(currentRankConfig.features.live_voice);
  const msgUnlimited = currentRankConfig.dailyMessageLimit < 0;
  const msgPercent =
    msgUnlimited || currentRankConfig.dailyMessageLimit <= 0
      ? 0
      : (data.currentUser.dailyMessagesUsed / currentRankConfig.dailyMessageLimit) * 100;

  return (
    <div className="space-y-8">
      {/* Live Usage Telemetry Strip */}
      <section className="features-glass-stage rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-medium text-(--muted)">
              {t("featuresHubYourRankLabel")}
            </span>
            <span className="inline-flex items-center rounded-full border border-(--accent)/45 bg-(--soft) px-3 py-1 text-xs font-semibold capitalize text-(--accent)">
              {data.currentUser.rank}
            </span>
            {hasByok && (
              <span className="inline-flex items-center gap-1 rounded-full bg-(--accent) px-2.5 py-0.5 text-xs font-semibold text-(--on-accent)">
                <KeyRound aria-hidden="true" className="h-3 w-3" />
                {t("liveByokBadge")}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-(--muted)">
              {t("featuresHubTodayUsageLabel")}: {data.currentUser.liveUsageToday.utcDate}
            </span>
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void loadLimits({ silent: true })}
              className="inline-flex items-center gap-1.5 rounded-full border border-(--line) bg-(--raised) px-3 py-1 text-xs font-medium text-(--text) transition-colors hover:bg-(--raised-hover) disabled:opacity-60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
            >
              <RefreshCw
                aria-hidden="true"
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
              <span>{t("featuresHubRefreshLimits")}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="features-glass-card flex items-center gap-3.5 rounded-2xl p-4">
            <UsageRing percent={msgPercent} unlimited={msgUnlimited} />
            <div className="min-w-0 space-y-1">
              <div className="text-xs font-medium text-(--muted) leading-snug line-clamp-2">
                {t("featuresHubRowDailyMsgs")}
              </div>
              <div className="text-sm font-semibold text-(--text)">
                {data.currentUser.dailyMessagesUsed} /{" "}
                {msgUnlimited
                  ? t("featuresHubUnlimitedValue")
                  : currentRankConfig.dailyMessageLimit}
              </div>
            </div>
          </div>

          {renderMinuteCard(
            t("featuresHubRowDictation"),
            data.currentUser.liveUsageToday.dictationSeconds,
            currentRankConfig.dailyDictationMinutes,
            currentLiveVoice
          )}
          {renderMinuteCard(
            t("featuresHubRowLive1"),
            data.currentUser.liveUsageToday.live1Seconds,
            currentRankConfig.dailyLive1Minutes,
            currentLiveVoice
          )}
          {renderMinuteCard(
            t("featuresHubRowLiveDuplex"),
            data.currentUser.liveUsageToday.liveDuplexSeconds,
            currentRankConfig.dailyLiveDuplexMinutes,
            currentLiveVoice
          )}
        </div>
      </section>

      {/* Elevated Rank Comparison Cards */}
      <section className={`grid ${getRankGridClass(data.ranks.length)} gap-4 items-stretch`}>
        {data.ranks.map((r) => {
          const isCurrent = r.rank === data.currentUser.rank;
          const liveVoiceEnabled = Boolean(r.features.live_voice);
          const liveVideoUnlocked = liveVoiceEnabled && Boolean(r.features.live_video);
          const publicModels = r.allowedModels.filter((model) => !isStrataLocalModel(model.id));
          return (
            <article
              key={r.rank}
              className={`flex flex-col rounded-3xl p-5 space-y-4 ${
                isCurrent ? "features-glass-card-active" : "features-glass-card"
              }`}
            >
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-(--line)">
                <h2 className="text-xl font-bold capitalize text-(--text)">{r.rank}</h2>
                {isCurrent && (
                  <span className="rounded-full bg-(--accent) px-2.5 py-0.5 text-xs font-semibold text-(--on-accent)">
                    {t("featuresLimitsCurrentRankBadge")}
                  </span>
                )}
              </div>

              <ul className="space-y-2.5 text-xs text-(--muted)">
                <li className="flex items-start justify-between gap-3">
                  <span className="min-w-0">{t("featuresHubRowDailyMsgs")}</span>
                  <span className="shrink-0 whitespace-nowrap text-right font-semibold text-(--text)">
                    {r.dailyMessageLimit < 0 ? t("featuresHubUnlimitedValue") : r.dailyMessageLimit}
                  </span>
                </li>
                <li className="flex items-start justify-between gap-3">
                  <span className="min-w-0">{t("featuresLimitsCardFileLabel")}</span>
                  <span className="shrink-0 whitespace-nowrap text-right font-semibold text-(--text)">
                    {r.maxFileSizeMb} MB
                  </span>
                </li>
                <li className="flex items-start justify-between gap-3">
                  <span className="min-w-0">{t("featuresHubRowLiveVoice")}</span>
                  {liveVoiceEnabled ? (
                    <span className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 font-semibold text-(--success)">
                      <Check aria-hidden="true" className="h-3.5 w-3.5" />
                      {t("featuresHubYes")}
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 text-(--faint)">
                      <Lock aria-hidden="true" className="h-3.5 w-3.5" />
                      {t("featuresHubDisabledValue")}
                    </span>
                  )}
                </li>
                <li className="flex items-start justify-between gap-3">
                  <span className="min-w-0">{t("featuresHubRowDictation")}</span>
                  <span className="shrink-0 whitespace-nowrap text-right font-semibold text-(--text)">
                    {formatMinutes(r.dailyDictationMinutes, liveVoiceEnabled)}
                  </span>
                </li>
                <li className="flex items-start justify-between gap-3">
                  <span className="min-w-0">{t("featuresHubRowLive1")}</span>
                  <span className="shrink-0 whitespace-nowrap text-right font-semibold text-(--text)">
                    {formatMinutes(r.dailyLive1Minutes, liveVoiceEnabled)}
                  </span>
                </li>
                <li className="flex items-start justify-between gap-3">
                  <span className="min-w-0">{t("featuresHubRowLiveDuplex")}</span>
                  <span className="shrink-0 whitespace-nowrap text-right font-semibold text-(--text)">
                    {formatMinutes(r.dailyLiveDuplexMinutes, liveVoiceEnabled)}
                  </span>
                </li>
                <li className="flex items-start justify-between gap-3">
                  <span className="min-w-0">{t("featuresHubRowLiveVideo")}</span>
                  {liveVideoUnlocked ? (
                    <span className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 font-semibold text-(--success)">
                      <Check aria-hidden="true" className="h-3.5 w-3.5" />
                      {t("featuresHubYes")}
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 text-(--faint)">
                      <Lock aria-hidden="true" className="h-3.5 w-3.5" />
                      {liveVoiceEnabled
                        ? t("featuresHubLockedValue")
                        : t("featuresHubDisabledValue")}
                    </span>
                  )}
                </li>
                <li className="flex items-start justify-between gap-3">
                  <span className="min-w-0">{t("featuresHubRowWebSearch")}</span>
                  <span className="shrink-0 whitespace-nowrap text-right font-semibold text-(--text)">
                    {r.features.web_search ? t("featuresHubYes") : t("featuresHubNo")}
                  </span>
                </li>
                <li className="flex items-start justify-between gap-3">
                  <span className="min-w-0">{t("featuresHubRowUnlimitedGems")}</span>
                  <span className="shrink-0 whitespace-nowrap text-right font-semibold text-(--text)">
                    {r.features.unlimited_gems ? t("featuresHubYes") : t("featuresHubNo")}
                  </span>
                </li>
              </ul>

              <div className="rounded-xl border border-(--line) bg-(--bg)/70 p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between font-semibold text-(--text)">
                  <span>{t("featuresLimitsCardBatchLabel")}</span>
                  <span>≤ {r.imageBatchLimits.maxBatchSize}</span>
                </div>
                <div className="flex flex-wrap gap-1.5 text-(--muted)">
                  {Object.entries(r.imageBatchLimits.quotas).map(([size, quota]) => (
                    <span
                      key={size}
                      className="rounded-md border border-(--line) bg-(--surface) px-2 py-0.5"
                    >
                      {size}× ({quota})
                    </span>
                  ))}
                </div>
                <div className="text-xs text-(--faint)">{t("featuresHubImageBatchSystemNote")}</div>
              </div>

              <div className="space-y-2 pt-2 border-t border-(--line)">
                <div className="text-xs font-semibold text-(--accent)">
                  {t("featuresHubModelCount").replace("{count}", String(publicModels.length))}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {publicModels.map((model) => (
                    <span
                      key={model.id}
                      className="inline-flex items-center rounded-md border border-(--line) bg-(--raised) px-2 py-0.5 text-xs text-(--text)"
                    >
                      {model.name}
                    </span>
                  ))}
                </div>
              </div>
            </article>
          );
        })}
      </section>

      {/* Glowing Gemini BYOK Unlock Banner */}
      <section className="features-byok-banner flex flex-col sm:flex-row sm:items-center justify-between gap-5 rounded-3xl p-6">
        <div className="flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-(--warning)/40 bg-(--warning)/10 text-(--warning)">
            <KeyRound aria-hidden="true" className="h-6 w-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-(--text)">
              {t("featuresHubByokNoteTitle")}
            </h2>
            <p className="text-sm text-(--muted) leading-relaxed">{t("featuresHubByokNoteDesc")}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="features-cta-glow inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-(--accent) px-5 py-2.5 text-sm font-semibold text-(--on-accent) transition-[filter,scale] duration-150 ease-out hover:brightness-110 active:scale-[0.97] motion-reduce:active:scale-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
        >
          <KeyRound aria-hidden="true" className="h-4 w-4" />
          <span>{t("featuresHubOpenSettings")}</span>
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
