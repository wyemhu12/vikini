"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  BarChart3,
  Users,
  MessageSquare,
  MessagesSquare,
  AlertCircle,
  RotateCcw,
  Clock,
  ShieldCheck,
  ShieldOff,
  Mic,
  KeyRound,
} from "lucide-react";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";
import { Skeleton } from "@/components/ui/skeleton";
import { logger } from "@/lib/utils/logger";
import { TrendChartCard, type DailyTrendPoint } from "./TrendChartCard";

interface Stats {
  users: {
    total: number;
    active: number;
    blocked: number;
    byRank: {
      admin: number;
      pro: number;
      basic: number;
      not_whitelisted: number;
    };
  };
  conversations: { total: number; today: number };
  messages: { today: number };
  byokUsers?: number;
  liveUsageToday?: {
    dictationSeconds: number;
    live1Seconds: number;
    liveDuplexSeconds: number;
    totalSeconds: number;
    activeUsers: number;
  };
  dailySeries?: DailyTrendPoint[];
}

interface StatisticsOverviewProps {
  onPendingCountChange?: (count: number) => void;
  onSelectPendingUsers?: () => void;
}

const RANK_BAR_META = [
  {
    rank: "admin" as const,
    labelKey: "userAdmin" as const,
    fillClass: "fill-(--warning)",
    dotClass: "bg-(--warning)",
  },
  {
    rank: "pro" as const,
    labelKey: "userPro" as const,
    fillClass: "fill-(--accent)",
    dotClass: "bg-(--accent)",
  },
  {
    rank: "basic" as const,
    labelKey: "userBasic" as const,
    fillClass: "fill-(--success)",
    dotClass: "bg-(--success)",
  },
  {
    rank: "not_whitelisted" as const,
    labelKey: "userNotWhitelisted" as const,
    fillClass: "fill-(--muted)",
    dotClass: "bg-(--muted)",
  },
];

export default function StatisticsOverview({
  onPendingCountChange,
  onSelectPendingUsers,
}: StatisticsOverviewProps) {
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const { t } = useLanguage();
  const tRef = useRef(t);
  const onPendingRef = useRef(onPendingCountChange);

  useEffect(() => {
    tRef.current = t;
  }, [t]);

  useEffect(() => {
    onPendingRef.current = onPendingCountChange;
  }, [onPendingCountChange]);

  const fetchStats = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const res = await fetch("/api/admin/stats", { cache: "no-store" });
      if (!res.ok) throw new Error(tRef.current("adminStatsLoadFailed"));
      const json = (await res.json()) as { data?: Stats } & Partial<Stats>;
      const resolved = (json.data ?? json) as Stats;
      setStats(resolved);
      if (typeof resolved.users?.byRank?.not_whitelisted === "number") {
        onPendingRef.current?.(resolved.users.byRank.not_whitelisted);
      }
    } catch (err: unknown) {
      logger.error("[StatisticsOverview] Failed to load statistics:", err);
      setError(err instanceof Error ? err.message : tRef.current("adminStatsLoadFailed"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchStats();
  }, [fetchStats]);

  if (loading) {
    return (
      <div role="status" className="space-y-6 py-2">
        <span className="sr-only">{t("loading")}</span>
        <div className="flex items-center justify-between">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-9 w-24 rounded-lg" />
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <Skeleton key={idx} className="h-24 w-full rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-44 w-full rounded-xl" />
        <Skeleton className="h-56 w-full rounded-xl" />
      </div>
    );
  }

  if (error || !stats) {
    return (
      <div
        role="alert"
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg bg-(--danger)/10 border border-(--danger)/30 text-(--danger)"
      >
        <div className="flex items-center gap-2">
          <AlertCircle aria-hidden="true" className="w-5 h-5 shrink-0" />
          <span className="text-sm font-medium">{error || t("adminStatsLoadFailed")}</span>
        </div>
        <button
          type="button"
          onClick={() => void fetchStats()}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium bg-(--raised) hover:bg-(--raised-hover) text-(--text) border border-(--line) transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
        >
          <RotateCcw aria-hidden="true" className="w-4 h-4" />
          {t("tryAgain")}
        </button>
      </div>
    );
  }

  const pendingCount = stats.users.byRank.not_whitelisted;
  const liveMinutes = Math.round(((stats.liveUsageToday?.totalSeconds ?? 0) / 60) * 10) / 10;
  const liveActiveUsers = stats.liveUsageToday?.activeUsers ?? 0;

  const cards = [
    {
      id: "total",
      icon: Users,
      label: t("adminStatsTotal"),
      value: String(stats.users.total),
      color: "text-(--accent)",
      surfaceClass: "bg-(--soft) border-(--accent)/25",
    },
    {
      id: "pending",
      icon: Clock,
      label: t("adminStatsPending"),
      value: String(pendingCount),
      color: pendingCount > 0 ? "text-(--warning)" : "text-(--muted)",
      surfaceClass:
        pendingCount > 0
          ? "bg-(--warning)/10 border-(--warning)/30"
          : "bg-(--raised) border-(--line)",
      sub: pendingCount > 0 ? t("adminPendingViewAction") : undefined,
      onClick: onSelectPendingUsers,
    },
    {
      id: "active",
      icon: ShieldCheck,
      label: t("adminStatsActive"),
      value: String(stats.users.active),
      color: "text-(--success)",
      surfaceClass: "bg-(--success)/10 border-(--success)/25",
    },
    {
      id: "blocked",
      icon: ShieldOff,
      label: t("adminStatsBlocked"),
      value: String(stats.users.blocked),
      color: "text-(--danger)",
      surfaceClass: "bg-(--danger)/10 border-(--danger)/25",
    },
    {
      id: "convs",
      icon: MessagesSquare,
      label: t("adminStatsConversations"),
      value: String(stats.conversations.total),
      color: "text-(--accent)",
      surfaceClass: "bg-(--raised) border-(--line)",
      sub: `${stats.conversations.today} ${t("adminStatsToday")}`,
    },
    {
      id: "msgs",
      icon: MessageSquare,
      label: t("adminStatsMessagesToday"),
      value: String(stats.messages.today),
      color: "text-(--warning)",
      surfaceClass: "bg-(--raised) border-(--line)",
    },
    {
      id: "live",
      icon: Mic,
      label: t("adminStatsLiveToday"),
      value: t("adminStatsLiveMinutes").replace("{minutes}", String(liveMinutes)),
      color: "text-(--success)",
      surfaceClass: "bg-(--raised) border-(--line)",
      sub: t("adminStatsLiveActiveUsers").replace("{count}", String(liveActiveUsers)),
    },
    {
      id: "byok",
      icon: KeyRound,
      label: t("adminStatsByokUsers"),
      value: String(stats.byokUsers ?? 0),
      color: "text-(--accent)",
      surfaceClass: "bg-(--raised) border-(--line)",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BarChart3 aria-hidden="true" className="w-5 h-5 text-(--accent)" />
          <h2 className="text-xl font-semibold text-(--text)">{t("adminOverview")}</h2>
        </div>
        <button
          type="button"
          onClick={() => void fetchStats()}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-(--raised) border border-(--line) text-(--muted) hover:text-(--text) hover:bg-(--raised-hover) transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
        >
          <RotateCcw aria-hidden="true" className="w-4 h-4" />
          {t("adminRefresh")}
        </button>
      </div>

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          if (card.onClick) {
            return (
              <button
                key={card.id}
                type="button"
                onClick={card.onClick}
                className={`text-left p-4 rounded-xl border ${card.surfaceClass} hover:brightness-105 transition-[filter,border-color] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)`}
              >
                <div className="flex items-center gap-2 mb-2">
                  <Icon aria-hidden="true" className={`w-4 h-4 shrink-0 ${card.color}`} />
                  <span className="text-xs font-medium text-(--muted) leading-tight">
                    {card.label}
                  </span>
                </div>
                <div className={`text-2xl font-bold ${card.color}`}>{card.value}</div>
                {card.sub && (
                  <div className="text-xs text-(--muted) mt-1 underline">{card.sub}</div>
                )}
              </button>
            );
          }

          return (
            <div key={card.id} className={`p-4 rounded-xl border ${card.surfaceClass}`}>
              <div className="flex items-center gap-2 mb-2">
                <Icon aria-hidden="true" className={`w-4 h-4 shrink-0 ${card.color}`} />
                <span className="text-xs font-medium text-(--muted) leading-tight">
                  {card.label}
                </span>
              </div>
              <div className={`text-2xl font-bold ${card.color}`}>{card.value}</div>
              {card.sub && <div className="text-xs text-(--muted) mt-1">{card.sub}</div>}
            </div>
          );
        })}
      </div>

      {/* Rank Distribution (pure SVG bars) */}
      <section className="p-5 rounded-xl bg-(--raised) border border-(--line)">
        <h3 className="text-sm font-semibold text-(--text) mb-4">{t("adminStatsRankDist")}</h3>
        <div className="space-y-3">
          {RANK_BAR_META.map(({ rank, labelKey, fillClass, dotClass }) => {
            const count = stats.users.byRank[rank];
            const pct =
              stats.users.total > 0 ? Math.round((count / stats.users.total) * 1000) / 10 : 0;
            return (
              <div
                key={rank}
                className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3"
              >
                <div className="flex items-center justify-between sm:justify-start gap-2 sm:w-36 shrink-0">
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      aria-hidden="true"
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${dotClass}`}
                    />
                    <span className="text-sm text-(--text) truncate">{t(labelKey)}</span>
                  </span>
                  <span className="text-xs text-(--muted) sm:hidden shrink-0">
                    <span className="font-medium text-(--text)">{count}</span> ({pct}%)
                  </span>
                </div>
                <div className="w-full sm:flex-1 h-2.5 rounded-full overflow-hidden bg-(--surface) border border-(--line)">
                  <svg
                    viewBox="0 0 100 8"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                    className="w-full h-full block"
                  >
                    <rect
                      x="0"
                      y="0"
                      width={Math.max(0, Math.min(100, pct))}
                      height="8"
                      rx="4"
                      className={fillClass}
                    />
                  </svg>
                </div>
                <span className="hidden sm:inline text-sm font-medium text-(--text) w-10 text-right">
                  {count}
                </span>
                <span className="hidden sm:inline text-xs text-(--muted) w-12 text-right">
                  {pct}%
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* 7-day UTC Trend Chart */}
      {stats.dailySeries && stats.dailySeries.length > 0 && (
        <TrendChartCard series={stats.dailySeries} />
      )}
    </div>
  );
}
