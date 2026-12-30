"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  AudioLines,
  BookOpen,
  ChevronDown,
  Gauge,
  Image as ImageIcon,
  MessageSquare,
  Mic,
  ShieldCheck,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import {
  FEATURES_FAQS,
  PRACTICAL_WORKFLOWS,
  type FeatureIconId,
} from "@/lib/features/hub/featuresCatalog";
import { getDisclosureMotionProps } from "@/lib/utils/motion";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";

const WORKFLOW_ICONS: Record<FeatureIconId, LucideIcon> = {
  "message-square": MessageSquare,
  "audio-lines": AudioLines,
  mic: Mic,
  sparkles: Sparkles,
  image: ImageIcon,
  "book-open": BookOpen,
  "shield-check": ShieldCheck,
};

interface FeaturesBottomSectionsProps {
  onEnterVikini: () => void;
  onOpenLimits: () => void;
}

export function FeaturesBottomSections({
  onEnterVikini,
  onOpenLimits,
}: FeaturesBottomSectionsProps) {
  const { t } = useLanguage();
  const shouldReduce = useReducedMotion();
  const [openFaqId, setOpenFaqId] = useState<string | null>(FEATURES_FAQS[0]?.id ?? null);
  const disclosure = getDisclosureMotionProps(shouldReduce);

  return (
    <div className="border-t border-(--line)/70 pb-28">
      {/* Practical Workflows */}
      <section className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-20 space-y-10">
        <div className="text-center space-y-3">
          <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-(--text)">
            {t("featuresWorkflowsTitle")}
          </h2>
          <p className="mx-auto max-w-2xl text-sm sm:text-base text-(--muted)">
            {t("featuresWorkflowsSubtitle")}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {PRACTICAL_WORKFLOWS.map((wf) => {
            const Icon = WORKFLOW_ICONS[wf.icon];
            return (
              <article key={wf.id} className="features-glass-card rounded-2xl p-6 space-y-4">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-(--accent)/35 bg-(--soft) text-(--accent)">
                  <Icon aria-hidden="true" className="h-5 w-5" />
                </div>
                <div className="space-y-2">
                  <h3 className="text-lg font-semibold text-(--text)">{t(wf.titleKey)}</h3>
                  <div className="inline-flex rounded-lg border border-(--line) bg-(--raised) px-2.5 py-1 text-xs font-medium text-(--accent)">
                    {t(wf.chainKey)}
                  </div>
                  <p className="text-sm text-(--muted) leading-relaxed">{t(wf.descKey)}</p>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* FAQ Accordion */}
      <section className="mx-auto w-full max-w-4xl px-4 sm:px-6 py-12 space-y-8">
        <h2 className="text-center text-2xl sm:text-4xl font-bold tracking-tight text-(--text)">
          {t("featuresFaqTitle")}
        </h2>

        <div className="divide-y divide-(--line) rounded-2xl border border-(--line) bg-(--surface) overflow-hidden">
          {FEATURES_FAQS.map((faq) => {
            const isOpen = openFaqId === faq.id;
            const panelId = `faq-panel-${faq.id}`;
            return (
              <div key={faq.id}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={isOpen ? panelId : undefined}
                  onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm sm:text-base font-semibold text-(--text) transition-colors hover:bg-(--raised-hover) cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--ring)"
                >
                  <span>{t(faq.questionKey)}</span>
                  <ChevronDown
                    aria-hidden="true"
                    className={`h-4 w-4 shrink-0 text-(--muted) transition-transform duration-200 ${
                      isOpen ? "rotate-180 text-(--accent)" : "rotate-0"
                    }`}
                  />
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      key={panelId}
                      id={panelId}
                      className="overflow-hidden"
                      {...disclosure.container}
                    >
                      <motion.div
                        className="px-5 pb-5 text-sm text-(--muted) leading-relaxed"
                        {...disclosure.content}
                      >
                        {t(faq.answerKey)}
                      </motion.div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </section>

      {/* Final CTA Banner */}
      <section className="mx-auto w-full max-w-5xl px-4 sm:px-6 pt-12">
        <div className="features-glass-card-active rounded-3xl p-8 sm:p-12 text-center space-y-5">
          <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-(--text)">
            {t("featuresFinalCtaTitle")}
          </h2>
          <p className="mx-auto max-w-xl text-sm sm:text-base text-(--muted)">
            {t("featuresFinalCtaSubtitle")}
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
              className="inline-flex items-center gap-2 rounded-xl border border-(--line) bg-(--raised) px-6 py-3 text-sm font-semibold text-(--text) transition-[background-color,border-color,scale] duration-150 ease-out hover:bg-(--raised-hover) hover:border-(--accent)/40 active:scale-[0.97] motion-reduce:active:scale-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
            >
              <Gauge aria-hidden="true" className="h-4 w-4 text-(--accent)" />
              <span>{t("featuresLandingExploreLimits")}</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
