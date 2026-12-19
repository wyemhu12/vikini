"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Shield,
  ArrowLeft,
  ExternalLink,
  Palette,
  BarChart3,
  Users,
  Settings,
  Gem,
  Sparkles,
  ScrollText,
} from "lucide-react";
import Link from "next/link";
import UserManager from "./UserManager";
import RankConfigManager from "./RankConfigManager";
import GemsManager from "./GemsManager";
import PersonasManager from "./PersonasManager";
import StatisticsOverview from "./StatisticsOverview";
import AuditLogViewer from "./AuditLogViewer";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";
import type { TranslationKey } from "@/lib/utils/translations";
import { confirm } from "@/lib/store/confirmStore";
import { logger } from "@/lib/utils/logger";
import { Skeleton } from "@/components/ui/skeleton";
import ThemeMenuItems from "@/app/features/layout/components/ThemeMenuItems";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface AdminDashboardProps {
  currentUserId: string;
}

type AdminTab = "stats" | "users" | "limits" | "gems" | "personas" | "audit";

const VALID_TABS: readonly AdminTab[] = ["stats", "users", "limits", "gems", "personas", "audit"];

function isValidTab(val: string | null): val is AdminTab {
  return val !== null && (VALID_TABS as readonly string[]).includes(val);
}

const LANG_OPTIONS = [
  { id: "vi" as const, labelKey: "langCodeVi" as const },
  { id: "en" as const, labelKey: "langCodeEn" as const },
];

const ADMIN_TABS: ReadonlyArray<{
  id: AdminTab;
  labelKey: TranslationKey;
  icon: typeof BarChart3;
}> = [
  { id: "stats", labelKey: "adminOverview", icon: BarChart3 },
  { id: "users", labelKey: "adminUsers", icon: Users },
  { id: "limits", labelKey: "adminLimits", icon: Settings },
  { id: "gems", labelKey: "adminGlobalGems", icon: Gem },
  { id: "personas", labelKey: "adminGlobalPersonas", icon: Sparkles },
  { id: "audit", labelKey: "adminAuditLog", icon: ScrollText },
];

export default function AdminDashboard({ currentUserId }: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>("stats");
  const [tabHydrated, setTabHydrated] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [hasUnsavedLimits, setHasUnsavedLimits] = useState(false);
  const [usersInitialRank, setUsersInitialRank] = useState<"all" | "not_whitelisted">("all");

  const { t, language, setLanguage } = useLanguage();

  const fetchPendingCount = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/users?rank=not_whitelisted&limit=1", {
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = (await res.json()) as {
        data?: { pagination?: { total?: number } };
        pagination?: { total?: number };
      };
      const total = json.data?.pagination?.total ?? json.pagination?.total;
      if (typeof total === "number") {
        setPendingCount(total);
      }
    } catch (err: unknown) {
      logger.warn("[AdminDashboard] Failed to refresh pending count:", err);
    }
  }, []);

  // Hydrate initial tab from ?tab= before mounting panel so opening ?tab=users never triggers a 1-frame stats fetch
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paramTab = params.get("tab");
    const resolved: AdminTab = isValidTab(paramTab) ? paramTab : "stats";
    setActiveTab(resolved);
    setTabHydrated(true);
    if (resolved !== "stats") {
      void fetchPendingCount();
    }
  }, [fetchPendingCount]);

  const updateUrlTab = (tab: AdminTab) => {
    const url = new URL(window.location.href);
    url.searchParams.set("tab", tab);
    window.history.replaceState(null, "", url.toString());
  };

  const switchTab = async (nextTab: AdminTab, rankPreset?: "all" | "not_whitelisted") => {
    if (nextTab === activeTab && !rankPreset) return;

    if (activeTab === "limits" && nextTab !== "limits" && hasUnsavedLimits) {
      const ok = await confirm({
        title: t("adminUnsavedLeaveTitle"),
        description: t("adminUnsavedLeaveDesc"),
        variant: "danger",
        confirmLabel: t("adminUnsavedLeaveConfirm"),
        cancelLabel: t("cancel"),
      });
      if (!ok) return;
      setHasUnsavedLimits(false);
    }

    if (nextTab === "users") {
      setUsersInitialRank(rankPreset ?? "all");
    }
    setActiveTab(nextTab);
    updateUrlTab(nextTab);
  };

  return (
    <div className="min-h-dvh bg-(--bg) text-(--text)">
      <div className="container mx-auto px-4 py-5 sm:py-7 max-w-7xl">
        {/* Top Header */}
        <header className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between pb-4 border-b border-(--line)">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-(--surface) border border-(--line) shrink-0">
              <Shield aria-hidden="true" className="w-6 h-6 sm:w-7 sm:h-7 text-(--accent)" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold text-(--text) truncate">
                {t("adminDashboard")}
              </h1>
              <p className="text-(--muted) text-xs sm:text-sm">{t("adminDescription")}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2 px-3 py-2 min-h-10 rounded-lg bg-(--raised) border border-(--line) text-(--muted) hover:text-(--text) hover:bg-(--raised-hover) transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
            >
              <ArrowLeft aria-hidden="true" className="w-4 h-4" />
              <span className="text-sm font-medium">{t("adminBackToHome")}</span>
            </Link>

            <div className="flex items-center gap-1">
              <a
                href="https://vercel.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-2 min-h-10 rounded-lg text-(--muted) hover:text-(--text) hover:bg-(--raised-hover) transition-colors text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                title={t("adminQuickLinkVercel")}
              >
                <ExternalLink aria-hidden="true" className="w-3.5 h-3.5" />
                Vercel
              </a>
              <a
                href="https://supabase.com/dashboard"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-2 min-h-10 rounded-lg text-(--muted) hover:text-(--text) hover:bg-(--raised-hover) transition-colors text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                title={t("adminQuickLinkSupabase")}
              >
                <ExternalLink aria-hidden="true" className="w-3.5 h-3.5" />
                Supabase
              </a>
            </div>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={t("adminTheme")}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-10 rounded-lg bg-(--raised) border border-(--line) text-(--muted) hover:text-(--text) hover:bg-(--raised-hover) transition-colors text-sm font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                >
                  <Palette aria-hidden="true" className="w-4 h-4" />
                  <span className="hidden sm:inline">{t("adminTheme")}</span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <ThemeMenuItems />
              </DropdownMenuContent>
            </DropdownMenu>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-(--surface) border border-(--line)">
              {LANG_OPTIONS.map((opt) => {
                const isActive = language === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setLanguage(opt.id)}
                    className={`px-3 py-1.5 min-h-8 rounded-md text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) ${
                      isActive
                        ? "bg-(--soft) text-(--accent) border border-(--accent)/30"
                        : "text-(--muted) hover:text-(--text) hover:bg-(--raised-hover)"
                    }`}
                  >
                    {t(opt.labelKey)}
                  </button>
                );
              })}
            </div>
          </div>
        </header>

        {/* 2-Column Console Shell: SINGLE responsive role="tablist" */}
        <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-6 lg:items-start">
          <aside className="rounded-xl bg-(--surface) border border-(--line) p-2 lg:sticky lg:top-5">
            <div
              role="tablist"
              aria-label={t("adminDashboard")}
              className="flex flex-row gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0 max-w-full"
            >
              {ADMIN_TABS.map((tab) => {
                const isActive = activeTab === tab.id;
                const Icon = tab.icon;
                const showPendingBadge = tab.id === "users" && pendingCount > 0;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => void switchTab(tab.id)}
                    className={`shrink-0 whitespace-nowrap flex items-center justify-between gap-2.5 px-3.5 py-2.5 min-h-10 rounded-lg text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) ${
                      isActive
                        ? "bg-(--soft) text-(--accent) border border-(--accent)/30"
                        : "text-(--muted) hover:text-(--text) hover:bg-(--raised-hover) border border-transparent"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon aria-hidden="true" className="w-4 h-4 shrink-0" />
                      <span>{t(tab.labelKey)}</span>
                    </span>
                    {showPendingBadge && (
                      <span
                        aria-label={t("adminPendingBadge").replace("{count}", String(pendingCount))}
                        className="px-2 py-0.5 rounded-full text-xs font-semibold bg-(--warning)/20 text-(--warning) border border-(--warning)/30"
                      >
                        {pendingCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Active Tab Content */}
          <main
            role="tabpanel"
            className="min-w-0 rounded-xl bg-(--surface) border border-(--line) p-4 sm:p-6"
          >
            {!tabHydrated ? (
              <div role="status" className="space-y-4 py-2">
                <span className="sr-only">{t("loading")}</span>
                <Skeleton className="h-6 w-48" />
                <Skeleton className="h-40 w-full rounded-xl" />
              </div>
            ) : (
              <>
                {activeTab === "stats" && (
                  <StatisticsOverview
                    onPendingCountChange={setPendingCount}
                    onSelectPendingUsers={() => void switchTab("users", "not_whitelisted")}
                  />
                )}
                {activeTab === "users" && (
                  <UserManager
                    currentUserId={currentUserId}
                    initialRankFilter={usersInitialRank}
                    pendingCount={pendingCount}
                    onUsersMutated={() => void fetchPendingCount()}
                  />
                )}
                {activeTab === "limits" && (
                  <RankConfigManager onDirtyChange={setHasUnsavedLimits} />
                )}
                {activeTab === "gems" && <GemsManager />}
                {activeTab === "personas" && <PersonasManager />}
                {activeTab === "audit" && <AuditLogViewer />}
              </>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
