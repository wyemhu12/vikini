"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Compass, Gauge, Sparkles } from "lucide-react";
import { markFeaturesOnboardingSeen } from "@/lib/features/hub/onboardingStorage";
import { DURATION, EASE } from "@/lib/utils/motion";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";
import { FeaturesOverviewTab } from "./FeaturesOverviewTab";
import { FeatureLimitsTab } from "./FeatureLimitsTab";

type FeaturesHubTab = "overview" | "limits";

export function FeaturesHubPage() {
  const { t, language, setLanguage } = useLanguage();
  const router = useRouter();
  const searchParams = useSearchParams();
  const shouldReduce = useReducedMotion();
  const paramTab = searchParams.get("tab") === "limits" ? "limits" : "overview";
  const [activeTab, setActiveTab] = useState<FeaturesHubTab>(paramTab);
  const [showFloatingDock, setShowFloatingDock] = useState(false);

  useEffect(() => {
    markFeaturesOnboardingSeen();
  }, []);

  useEffect(() => {
    setActiveTab(paramTab);
  }, [paramTab]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onScroll = () => {
      const distanceFromBottom =
        document.documentElement.scrollHeight - (window.scrollY + window.innerHeight);
      setShowFloatingDock(window.scrollY > 420 && distanceFromBottom > 420);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const handleMarkSeen = useCallback(() => {
    markFeaturesOnboardingSeen();
  }, []);

  const handleTabChange = useCallback(
    (tab: FeaturesHubTab) => {
      setActiveTab(tab);
      const nextUrl = tab === "limits" ? "/features?tab=limits" : "/features";
      router.replace(nextUrl, { scroll: false });
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: shouldReduce ? "auto" : "smooth" });
      }
    },
    [router, shouldReduce]
  );

  return (
    <div className="relative z-10 min-h-dvh w-full text-(--text)">
      {/* Sticky dark-glass top navigation — Language switcher ONLY (no theme toggle) */}
      <header className="features-glass-nav sticky top-0 z-30 border-b border-(--line)/80">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap md:flex-nowrap items-center justify-between gap-2 px-4 sm:px-6 py-2.5 md:h-16 md:py-0">
          <Link
            href="/"
            onClick={handleMarkSeen}
            className="inline-flex shrink-0 items-center gap-2 rounded-lg text-sm font-bold tracking-tight text-(--text) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-(--accent)/40 bg-(--soft) text-(--accent)">
              <Sparkles aria-hidden="true" className="h-4 w-4" />
            </span>
            <span>{t("appName")}</span>
          </Link>

          <div
            role="tablist"
            aria-label={t("featuresHubTitle")}
            className="order-3 md:order-2 flex w-full md:w-auto justify-center rounded-full border border-(--line) bg-(--surface) p-1 gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "overview"}
              onClick={() => handleTabChange("overview")}
              className={`touch-target-44 inline-flex min-h-9 flex-1 md:flex-none justify-center items-center gap-1.5 rounded-full px-2.5 sm:px-4 py-1.5 text-xs font-semibold transition-[background-color,color,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) ${
                activeTab === "overview"
                  ? "bg-(--accent) text-(--on-accent)"
                  : "text-(--muted) hover:text-(--text) hover:bg-(--raised-hover)"
              }`}
            >
              <Compass aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              <span className="whitespace-nowrap">{t("featuresHubTabOverview")}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "limits"}
              onClick={() => handleTabChange("limits")}
              className={`touch-target-44 inline-flex min-h-9 flex-1 md:flex-none justify-center items-center gap-1.5 rounded-full px-2.5 sm:px-4 py-1.5 text-xs font-semibold transition-[background-color,color,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) ${
                activeTab === "limits"
                  ? "bg-(--accent) text-(--on-accent)"
                  : "text-(--muted) hover:text-(--text) hover:bg-(--raised-hover)"
              }`}
            >
              <Gauge aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              <span className="whitespace-nowrap">{t("featuresHubTabLimits")}</span>
            </button>
          </div>

          <div className="order-2 md:order-3 flex shrink-0 items-center gap-2">
            {/* Language Switcher ONLY */}
            <div
              role="group"
              aria-label={t("languageSwitcherLabel")}
              className="inline-flex gap-1 rounded-full border border-(--line) bg-(--surface) p-0.5"
            >
              {(["vi", "en"] as const).map((langId) => {
                const isActive = language === langId;
                return (
                  <button
                    key={langId}
                    type="button"
                    lang={langId}
                    aria-pressed={isActive}
                    onClick={() => setLanguage(langId)}
                    className={`touch-target-44 rounded-full px-3 py-1.5 text-xs font-semibold transition-[background-color,color,scale] duration-150 ease-out active:scale-[0.95] motion-reduce:active:scale-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) ${
                      isActive
                        ? "bg-(--text) text-(--bg)"
                        : "text-(--muted) hover:text-(--text) hover:bg-(--raised-hover)"
                    }`}
                  >
                    {langId === "vi" ? "VI" : "EN"}
                  </button>
                );
              })}
            </div>

            <Link
              href="/"
              onClick={handleMarkSeen}
              className="features-cta-glow hidden md:inline-flex items-center gap-1.5 rounded-full bg-(--accent) px-4 py-2 text-xs font-semibold text-(--on-accent) transition-[filter,scale] duration-150 ease-out hover:brightness-110 active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
            >
              <span>{t("featuresLandingEnterCta")}</span>
              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <div>
        {activeTab === "overview" ? (
          <FeaturesOverviewTab
            onEnterVikini={handleMarkSeen}
            onOpenLimits={() => handleTabChange("limits")}
          />
        ) : (
          <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-12 pb-28 space-y-8">
            <div className="text-center space-y-3">
              <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-(--text)">
                {t("featuresHubTabLimits")}
              </h1>
              <p className="mx-auto max-w-2xl text-sm sm:text-base text-(--muted)">
                {t("featuresHubSubtitle")}
              </p>
            </div>
            <FeatureLimitsTab />
          </div>
        )}
      </div>

      {/* Scroll-triggered floating bottom-center dock */}
      <AnimatePresence>
        {showFloatingDock && (
          <motion.div
            key="features-floating-dock"
            initial={shouldReduce ? { opacity: 0 } : { opacity: 0, transform: "translateY(16px)" }}
            animate={shouldReduce ? { opacity: 1 } : { opacity: 1, transform: "translateY(0px)" }}
            exit={shouldReduce ? { opacity: 0 } : { opacity: 0, transform: "translateY(12px)" }}
            transition={
              shouldReduce
                ? { duration: 0.12 }
                : { duration: DURATION.NORMAL, ease: EASE.OUT_STRONG }
            }
            className="features-glass-dock fixed bottom-5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 rounded-full p-1.5"
          >
            <Link
              href="/"
              onClick={handleMarkSeen}
              className="features-cta-glow inline-flex items-center gap-1.5 rounded-full bg-(--accent) px-4 py-2 text-xs font-semibold text-(--on-accent) whitespace-nowrap transition-[filter,scale] duration-150 ease-out hover:brightness-110 active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
            >
              <span>{t("featuresLandingEnterCta")}</span>
              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => handleTabChange(activeTab === "overview" ? "limits" : "overview")}
              className="inline-flex items-center gap-1.5 rounded-full border border-(--line) bg-(--raised) px-4 py-2 text-xs font-semibold text-(--text) whitespace-nowrap transition-[background-color,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 hover:bg-(--raised-hover) cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
            >
              {activeTab === "overview"
                ? t("featuresLandingExploreLimits")
                : t("featuresLandingExploreFeatures")}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
