"use client";

import React, { useCallback, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, CheckCircle2, ChevronLeft, ChevronRight } from "lucide-react";
import type { FeatureAccentVariant, FeatureHeroEntry } from "@/lib/features/hub/featuresCatalog";
import { DURATION, EASE } from "@/lib/utils/motion";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";
import { FeatureHeroVisual } from "./FeatureHeroVisualsSecondary";

const AURORA_CLASS: Record<FeatureAccentVariant, string> = {
  indigo: "features-aurora-indigo",
  violet: "features-aurora-violet",
  cyan: "features-aurora-cyan",
  emerald: "features-aurora-emerald",
  amber: "features-aurora-amber",
};

interface FeatureHeroSectionProps {
  feature: FeatureHeroEntry;
  onNavigate?: () => void;
}

export function FeatureHeroSection({ feature, onNavigate }: FeatureHeroSectionProps) {
  const { t } = useLanguage();
  const shouldReduce = useReducedMotion();
  const [slideIndex, setSlideIndex] = useState(0);
  const [direction, setDirection] = useState(1);

  const total = feature.slides.length;
  const activeSlide = feature.slides[slideIndex] ?? feature.slides[0];

  const goToSlide = useCallback(
    (nextIndex: number) => {
      const wrapped = (nextIndex + total) % total;
      setDirection(nextIndex >= slideIndex ? 1 : -1);
      setSlideIndex(wrapped);
    },
    [slideIndex, total]
  );

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      goToSlide(slideIndex - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      goToSlide(slideIndex + 1);
    }
  };

  const slideLabel = t("featuresLandingSlideAriaLabel")
    .replace("{current}", String(slideIndex + 1))
    .replace("{total}", String(total));

  const carouselLabel = t("featuresLandingCarouselLabel").replace("{feature}", t(feature.titleKey));

  const formattedCounter = `${String(slideIndex + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`;

  return (
    <section
      id={`hero-${feature.id}`}
      className="relative scroll-mt-20 border-t border-(--line)/70 py-20 sm:py-28 overflow-x-clip"
    >
      <div
        aria-hidden="true"
        className={`${AURORA_CLASS[feature.accentVariant]} pointer-events-none absolute inset-0 opacity-75`}
      />

      <div className="relative mx-auto w-full max-w-6xl px-4 sm:px-6 space-y-10">
        {/* Centered Hero Header */}
        <motion.div
          initial={shouldReduce ? { opacity: 0 } : { opacity: 0, transform: "translateY(22px)" }}
          whileInView={shouldReduce ? { opacity: 1 } : { opacity: 1, transform: "translateY(0px)" }}
          viewport={{ once: true, amount: 0.25 }}
          transition={
            shouldReduce ? { duration: 0.15 } : { duration: DURATION.SLOW, ease: EASE.OUT_STRONG }
          }
          className="text-center space-y-4"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-(--accent)/30 bg-(--soft) px-3.5 py-1 text-xs font-semibold text-(--accent)">
            <span>{t(feature.badgeKey)}</span>
          </div>

          <h2 className="mx-auto max-w-3xl text-3xl sm:text-5xl font-bold tracking-tight text-(--text) leading-tight text-balance">
            {t(feature.headlineKey)}
          </h2>

          <p className="mx-auto max-w-2xl text-sm sm:text-base text-(--muted) leading-relaxed">
            {t(feature.summaryKey)}
          </p>

          <div className="pt-2">
            <Link
              href={feature.href}
              onClick={onNavigate}
              className="features-cta-glow inline-flex items-center gap-2 rounded-xl bg-(--accent) px-5 py-2.5 text-sm font-semibold text-(--on-accent) transition-[filter,transform] duration-150 hover:brightness-110 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
            >
              <span>{t(feature.ctaKey)}</span>
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
          </div>
        </motion.div>

        {/* Horizontal Sub-Feature Carousel Stage */}
        <div
          role="region"
          aria-roledescription="carousel"
          aria-label={carouselLabel}
          tabIndex={0}
          onKeyDown={handleKeyDown}
          className="relative rounded-3xl features-glass-stage p-3 sm:p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
        >
          <div className="flex items-center justify-between gap-2 px-2 pb-3 border-b border-(--line)/70">
            <span className="text-xs font-semibold text-(--accent)">{t(activeSlide.tagKey)}</span>
            <div className="flex items-center gap-2">
              <span
                className="text-xs font-mono text-(--muted)"
                aria-label={slideLabel}
                aria-live="polite"
              >
                {formattedCounter}
              </span>
              <button
                type="button"
                aria-label={`${t("featuresLandingPrevSlide")} — ${t(feature.titleKey)}`}
                onClick={() => goToSlide(slideIndex - 1)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-(--line) bg-(--raised) text-(--text) transition-[background-color,border-color,scale,transform] duration-150 hover:bg-(--raised-hover) hover:border-(--accent)/50 active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
              >
                <ChevronLeft aria-hidden="true" className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label={`${t("featuresLandingNextSlide")} — ${t(feature.titleKey)}`}
                onClick={() => goToSlide(slideIndex + 1)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-(--line) bg-(--raised) text-(--text) transition-[background-color,border-color,scale,transform] duration-150 hover:bg-(--raised-hover) hover:border-(--accent)/50 active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
              >
                <ChevronRight aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="relative overflow-hidden min-h-72 sm:min-h-80">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={activeSlide.id}
                initial={
                  shouldReduce
                    ? { opacity: 0 }
                    : { opacity: 0, transform: `translateX(${direction * 28}px)` }
                }
                animate={
                  shouldReduce ? { opacity: 1 } : { opacity: 1, transform: "translateX(0px)" }
                }
                exit={
                  shouldReduce
                    ? { opacity: 0 }
                    : { opacity: 0, transform: `translateX(${direction * -28}px)` }
                }
                transition={
                  shouldReduce
                    ? { duration: 0.12 }
                    : { duration: DURATION.NORMAL, ease: EASE.OUT_STRONG }
                }
                className="space-y-4"
              >
                <div className="min-h-52 sm:min-h-60 flex flex-col justify-center">
                  <FeatureHeroVisual visualId={activeSlide.visualId} />
                </div>

                {/* Sub-feature explanation footer */}
                <div className="rounded-2xl border border-(--line) bg-(--bg)/70 p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                  <div className="lg:col-span-5 space-y-1.5">
                    <h3 className="text-base sm:text-lg font-semibold text-(--text) leading-snug">
                      {t(activeSlide.titleKey)}
                    </h3>
                    <p className="text-xs sm:text-sm text-(--muted) leading-relaxed">
                      {t(activeSlide.descKey)}
                    </p>
                  </div>
                  <ul className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {activeSlide.highlightKeys.map((hlKey) => (
                      <li
                        key={hlKey}
                        className="flex items-start gap-2 rounded-xl border border-(--line) bg-(--surface) p-3 text-xs text-(--muted) leading-relaxed"
                      >
                        <CheckCircle2
                          aria-hidden="true"
                          className="h-4 w-4 text-(--accent) shrink-0 mt-0.5"
                        />
                        <span>{t(hlKey)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Horizontal Pagination Pills */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-4 pb-1">
            {feature.slides.map((slide, idx) => {
              const isActive = idx === slideIndex;
              return (
                <button
                  key={slide.id}
                  type="button"
                  aria-current={isActive ? "step" : undefined}
                  onClick={() => goToSlide(idx)}
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-[background-color,border-color,color] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) ${
                    isActive
                      ? "border-(--accent)/55 bg-(--soft) text-(--text)"
                      : "border-(--line) bg-(--surface) text-(--muted) hover:bg-(--raised-hover) hover:text-(--text)"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full ${
                      isActive ? "bg-(--accent)" : "bg-(--faint)"
                    }`}
                  />
                  <span>{t(slide.tagKey)}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
