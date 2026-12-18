"use client";

import React, { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Compass, Gauge } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";
import { FeaturesOverviewTab } from "./FeaturesOverviewTab";
import { FeatureLimitsTab } from "./FeatureLimitsTab";

type FeaturesHubTab = "overview" | "limits";

export function FeaturesHubPage() {
  const { t } = useLanguage();
  const router = useRouter();
  const searchParams = useSearchParams();
  const paramTab = searchParams.get("tab") === "limits" ? "limits" : "overview";
  const [activeTab, setActiveTab] = useState<FeaturesHubTab>(paramTab);

  useEffect(() => {
    setActiveTab(paramTab);
  }, [paramTab]);

  const handleTabChange = (tab: FeaturesHubTab) => {
    setActiveTab(tab);
    const nextUrl = tab === "limits" ? "/features?tab=limits" : "/features";
    router.replace(nextUrl, { scroll: false });
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-6 space-y-6">
      <PageHeader
        title={t("featuresHubTitle")}
        description={t("featuresHubSubtitle")}
        backHref="/"
        backLabel={t("chat")}
      />

      <div
        role="tablist"
        aria-label={t("featuresHubTitle")}
        className="inline-flex rounded-xl border border-(--line) bg-(--surface) p-1 gap-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "overview"}
          onClick={() => handleTabChange("overview")}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) ${
            activeTab === "overview"
              ? "bg-(--accent) text-(--on-accent)"
              : "text-(--muted) hover:text-(--text) hover:bg-(--raised)"
          }`}
        >
          <Compass aria-hidden="true" className="h-4 w-4" />
          <span>{t("featuresHubTabOverview")}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "limits"}
          onClick={() => handleTabChange("limits")}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) ${
            activeTab === "limits"
              ? "bg-(--accent) text-(--on-accent)"
              : "text-(--muted) hover:text-(--text) hover:bg-(--raised)"
          }`}
        >
          <Gauge aria-hidden="true" className="h-4 w-4" />
          <span>{t("featuresHubTabLimits")}</span>
        </button>
      </div>

      {activeTab === "overview" ? <FeaturesOverviewTab /> : <FeatureLimitsTab />}
    </div>
  );
}
