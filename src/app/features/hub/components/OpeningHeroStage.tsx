"use client";

import React from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  AudioLines,
  BookOpen,
  Cpu,
  Gauge,
  Image as ImageIcon,
  Lock,
  MessageSquare,
  Mic,
  ShieldCheck,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { FEATURES_CATALOG, type FeatureIconId } from "@/lib/features/hub/featuresCatalog";
import { PUBLIC_MODEL_COUNT } from "@/lib/core/modelAccess";
import { DURATION, EASE } from "@/lib/utils/motion";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";

const ANCHOR_ICON_MAP: Record<FeatureIconId, LucideIcon> = {
  "message-square": MessageSquare,
  "audio-lines": AudioLines,
  mic: Mic,
  sparkles: Sparkles,
  image: ImageIcon,
  "book-open": BookOpen,
  "shield-check": ShieldCheck,
};

interface OpeningHeroStageProps {
  onEnterVikini: () => void;
  onOpenLimits: () => void;
}

const WAVE_HEIGHTS = [22, 36, 54, 40, 68, 48, 34];

export function OpeningHeroStage({ onEnterVikini, onOpenLimits }: OpeningHeroStageProps) {
  const { t } = useLanguage();
  const shouldReduce = useReducedMotion();

  const reveal = shouldReduce
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.15 } }
    : {
        initial: { opacity: 0, transform: "translateY(16px)" },
        animate: { opacity: 1, transform: "translateY(0px)" },
        transition: { duration: DURATION.SLOW, ease: EASE.OUT_STRONG },
      };

  const modelsMetricLabel = t("featuresLandingMetricModels").replace(
    "{count}",
    String(PUBLIC_MODEL_COUNT)
  );

  const metrics = [
    { icon: Cpu, label: modelsMetricLabel },
    { icon: AudioLines, label: t("featuresLandingMetricLive") },
    { icon: ImageIcon, label: t("featuresLandingMetricStudio") },
    { icon: Lock, label: t("featuresLandingMetricSecurity") },
  ];

  const routedProviders = [
    { name: "Gemini 4 Neon", active: false },
    { name: "Claude 5.5 Sonnet", active: true },
    { name: "GPT-OSS 120B", active: false },
  ];

  return (
    <section className="relative overflow-hidden pt-16 pb-20 sm:pt-24 sm:pb-28">
      <div
        aria-hidden="true"
        className="features-aurora-cobalt pointer-events-none absolute inset-x-0 top-0 h-full"
      />

      <div className="relative mx-auto w-full max-w-6xl px-4 sm:px-6 text-center">
        <motion.div {...reveal} className="space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-(--accent)/30 bg-(--soft) px-4 py-1.5 text-xs font-semibold text-(--accent)">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-(--accent)" />
            <span>{t("featuresLandingOpeningBadge")}</span>
          </div>

          <h1 className="mx-auto max-w-4xl text-4xl sm:text-6xl font-bold tracking-tight text-(--text) leading-tight text-balance">
            {t("featuresLandingOpeningTitle")}
          </h1>

          <p className="mx-auto max-w-2xl text-base sm:text-lg text-(--muted) leading-relaxed">
            {t("featuresLandingOpeningSubtitle")}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <Link
              href="/"
              onClick={onEnterVikini}
              className="features-cta-glow inline-flex items-center gap-2 rounded-xl bg-(--accent) px-6 py-3 text-sm font-semibold text-(--on-accent) transition-[filter,scale] duration-150 ease-out hover:brightness-110 active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
            >
              <span>{t("featuresLandingEnterCta")}</span>
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>

            <button
              type="button"
              onClick={onOpenLimits}
              className="inline-flex items-center gap-2 rounded-xl border border-(--line) bg-(--surface) px-6 py-3 text-sm font-semibold text-(--text) transition-[background-color,border-color,scale] duration-150 ease-out hover:bg-(--raised-hover) hover:border-(--accent)/40 active:scale-[0.97] motion-reduce:active:scale-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
            >
              <Gauge aria-hidden="true" className="h-4 w-4 text-(--accent)" />
              <span>{t("featuresLandingExploreLimits")}</span>
            </button>
          </div>
        </motion.div>

        {/* Unified product showcase stage (static depth — no infinite card bobbing) */}
        <motion.div
          initial={shouldReduce ? { opacity: 0 } : { opacity: 0, transform: "translateY(22px)" }}
          animate={shouldReduce ? { opacity: 1 } : { opacity: 1, transform: "translateY(0px)" }}
          transition={
            shouldReduce
              ? { duration: 0.15 }
              : { duration: DURATION.SLOW, delay: 0.08, ease: EASE.OUT_STRONG }
          }
          className="relative mx-auto mt-14 max-w-5xl"
        >
          <div className="features-glass-stage relative rounded-3xl p-4 sm:p-8 overflow-hidden">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
              {/* Left widget: Vikini Live 1 */}
              <div className="features-glass-card lg:col-span-3 rounded-2xl p-4 text-left space-y-3">
                <div className="flex flex-col items-start gap-1.5">
                  <span className="text-xs font-semibold text-(--text) whitespace-nowrap">
                    {t("featuresLandingStageLiveTitle")}
                  </span>
                  <span className="rounded-full border border-(--accent)/30 bg-(--soft) px-2 py-0.5 text-xs text-(--accent) whitespace-nowrap">
                    {t("featuresLandingStageLiveBadge")}
                  </span>
                </div>
                <div className="flex items-center justify-center py-3">
                  <div className="features-live-orb flex h-16 w-16 items-center justify-center rounded-full">
                    <div className="flex items-center gap-0.5 h-8">
                      {WAVE_HEIGHTS.map((height, idx) => (
                        <span
                          key={idx}
                          className="features-wave-bar w-1 rounded-full bg-(--on-accent)"
                          style={{
                            height: `${Math.max(24, height)}%`,
                            animationDelay: `${idx * 0.12}s`,
                          }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
                <div className="text-xs text-(--muted)">{t("featuresLandingStageEchoFree")}</div>
              </div>

              {/* Center widget: Single prompt routed cleanly to matching Model */}
              <div className="features-glass-card-active lg:col-span-6 rounded-2xl p-5 text-left space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5" aria-hidden="true">
                    <span className="h-2.5 w-2.5 rounded-full bg-(--line)" />
                    <span className="h-2.5 w-2.5 rounded-full bg-(--line)" />
                    <span className="h-2.5 w-2.5 rounded-full bg-(--line)" />
                  </div>
                  <span className="rounded-full border border-(--accent)/40 bg-(--soft) px-3 py-1 text-xs font-semibold text-(--accent)">
                    {t("featuresLandingStageAutoRouter")}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center py-1">
                  <div className="sm:col-span-5 rounded-xl border border-(--accent)/35 bg-(--raised) px-3 py-3 space-y-1">
                    <div className="text-xs font-semibold text-(--accent)">
                      {t("featuresRouterScenarioCodeLabel")}
                    </div>
                    <p className="text-xs text-(--text) leading-snug">
                      {t("featuresRouterScenarioCodePrompt")}
                    </p>
                  </div>

                  <div className="hidden sm:flex sm:col-span-2 items-center justify-center">
                    <svg viewBox="0 0 64 96" className="w-full h-24" aria-hidden="true">
                      <path
                        d="M2 48 C24 48, 32 16, 62 16"
                        fill="none"
                        stroke="var(--line)"
                        strokeWidth="1.5"
                      />
                      <path
                        d="M2 48 H62"
                        fill="none"
                        stroke="var(--accent)"
                        strokeWidth="2.2"
                        className="features-flow-dash"
                      />
                      <path
                        d="M2 48 C24 48, 32 80, 62 80"
                        fill="none"
                        stroke="var(--line)"
                        strokeWidth="1.5"
                      />
                    </svg>
                  </div>

                  <div className="sm:col-span-5 space-y-2">
                    {routedProviders.map((provider) => (
                      <div
                        key={provider.name}
                        className={`flex items-center justify-between rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                          provider.active
                            ? "border-(--accent)/55 bg-(--soft) text-(--text)"
                            : "border-(--line) bg-(--surface) text-(--muted)"
                        }`}
                      >
                        <span className="truncate">{provider.name}</span>
                        <span
                          className={`h-2 w-2 rounded-full shrink-0 ${
                            provider.active ? "bg-(--accent)" : "bg-(--line)"
                          }`}
                          aria-hidden="true"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-(--line) bg-(--bg)/70 px-3 py-2 text-xs text-(--muted)">
                  <span className="truncate">{modelsMetricLabel}</span>
                  <Sparkles aria-hidden="true" className="h-3.5 w-3.5 text-(--accent) shrink-0" />
                </div>
              </div>

              {/* Right widget: Real lightweight Image Studio preview & Novelcrafter */}
              <div className="features-glass-card lg:col-span-3 rounded-2xl p-4 text-left space-y-3">
                <div className="relative h-24 overflow-hidden rounded-xl border border-(--line)">
                  <img
                    src="/features/compare-8k-after.png"
                    alt={t("featuresLandingStageStudioTitle")}
                    className="h-full w-full object-cover"
                    draggable={false}
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-(--bg)/90 via-(--bg)/25 to-transparent"
                  />
                  <span className="absolute top-2 left-2 rounded-md border border-(--line) bg-(--bg)/80 px-2 py-0.5 text-xs font-semibold text-(--text)">
                    8K
                  </span>
                  <span className="absolute bottom-2 left-2 right-2 text-xs font-semibold text-(--text) truncate">
                    {t("featuresLandingStageStudioTitle")}
                  </span>
                </div>
                <div className="rounded-xl border border-(--line) bg-(--raised) p-3 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-(--text)">
                    <BookOpen aria-hidden="true" className="h-3.5 w-3.5 text-(--accent)" />
                    <span>{t("featuresLandingStageNovelTitle")}</span>
                  </div>
                  <div className="text-xs text-(--muted)">
                    {t("featuresLandingStagePromptNodes")}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </motion.div>

        {/* 4 Metric Pills */}
        <div className="mx-auto mt-8 grid max-w-4xl grid-cols-2 lg:grid-cols-4 gap-3">
          {metrics.map((metric) => {
            const Icon = metric.icon;
            return (
              <div
                key={metric.label}
                className="features-glass-card inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-(--text)"
              >
                <Icon aria-hidden="true" className="h-4 w-4 text-(--accent) shrink-0" />
                <span className="truncate">{metric.label}</span>
              </div>
            );
          })}
        </div>

        {/* Quick-jump feature anchor strip */}
        <nav
          aria-label={t("featuresLandingQuickJumpLabel")}
          className="mx-auto mt-10 flex max-w-5xl flex-wrap items-center justify-center gap-2"
        >
          {FEATURES_CATALOG.map((feature) => {
            const Icon = ANCHOR_ICON_MAP[feature.icon];
            return (
              <a
                key={feature.id}
                href={`#hero-${feature.id}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-(--line) bg-(--surface) px-3.5 py-1.5 text-xs font-medium text-(--muted) transition-colors hover:border-(--accent)/40 hover:bg-(--raised-hover) hover:text-(--text) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
              >
                <Icon aria-hidden="true" className="h-3.5 w-3.5 text-(--accent)" />
                <span>{t(feature.titleKey)}</span>
              </a>
            );
          })}
        </nav>
      </div>
    </section>
  );
}
