"use client";

import React from "react";
import { BookOpen, CheckCircle2, Gauge, Info, ListChecks, Sparkles } from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";

/**
 * Built-in bilingual guide explaining how Novelcrafter Quick Check (Gemini Decisions API) works,
 * how it differs from Detailed Feedback, how to read metrics, and how Story Bible visibility applies.
 */
export function QuickCheckGuideSection() {
  const { t } = useLanguage();

  return (
    <div className="space-y-4 text-sm text-(--text)" data-testid="quick-check-guide">
      {/* 1. What is Quick Check? */}
      <section className="rounded-xl border border-(--line) bg-(--raised) p-3.5 space-y-1.5">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-(--text)">
          <Gauge aria-hidden="true" className="h-4 w-4 shrink-0 text-(--accent)" />
          <span>{t("novelcrafterQuickCheckGuideIntroTitle")}</span>
        </h3>
        <p className="text-xs leading-relaxed text-(--muted)">
          {t("novelcrafterQuickCheckGuideIntroBody")}
        </p>
      </section>

      {/* 2. Quick Check vs Detailed AI Feedback */}
      <section className="space-y-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-(--text)">
          <Sparkles aria-hidden="true" className="h-4 w-4 shrink-0 text-(--accent)" />
          <span>{t("novelcrafterQuickCheckGuideCompareTitle")}</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-(--accent)/30 bg-(--soft) p-3 space-y-1">
            <div className="text-xs font-semibold text-(--accent)">
              {t("novelcrafterQuickCheckGuideCompareQuickLabel")}
            </div>
            <p className="text-xs leading-relaxed text-(--text)">
              {t("novelcrafterQuickCheckGuideCompareQuickDesc")}
            </p>
          </div>
          <div className="rounded-xl border border-(--line) bg-(--raised) p-3 space-y-1">
            <div className="text-xs font-semibold text-(--text)">
              {t("novelcrafterQuickCheckGuideCompareFeedbackLabel")}
            </div>
            <p className="text-xs leading-relaxed text-(--muted)">
              {t("novelcrafterQuickCheckGuideCompareFeedbackDesc")}
            </p>
          </div>
        </div>
      </section>

      {/* 3. Reading the 3 metrics */}
      <section className="rounded-xl border border-(--line) bg-(--surface) p-3.5 space-y-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-(--text)">
          <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-(--accent)" />
          <span>{t("novelcrafterQuickCheckGuideMetricsTitle")}</span>
        </h3>
        <ul className="space-y-2 text-xs leading-relaxed text-(--muted)">
          <li className="flex items-start gap-2">
            <span
              aria-hidden="true"
              className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-(--success)"
            />
            <span>{t("novelcrafterQuickCheckGuideMetricNoul")}</span>
          </li>
          <li className="flex items-start gap-2">
            <span
              aria-hidden="true"
              className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-(--accent)"
            />
            <span>{t("novelcrafterQuickCheckGuideMetricScore")}</span>
          </li>
          <li className="flex items-start gap-2">
            <span
              aria-hidden="true"
              className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-(--warning)"
            />
            <span>{t("novelcrafterQuickCheckGuideMetricConf")}</span>
          </li>
        </ul>
      </section>

      {/* 4. Recommended 2-step workflow */}
      <section className="rounded-xl border border-(--line) bg-(--surface) p-3.5 space-y-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-(--text)">
          <ListChecks aria-hidden="true" className="h-4 w-4 shrink-0 text-(--accent)" />
          <span>{t("novelcrafterQuickCheckGuideWorkflowTitle")}</span>
        </h3>
        <ol className="space-y-1.5 text-xs leading-relaxed text-(--muted)">
          <li>{t("novelcrafterQuickCheckGuideWorkflowStep1")}</li>
          <li>{t("novelcrafterQuickCheckGuideWorkflowStep2")}</li>
        </ol>
      </section>

      {/* 5. Story Bible visibility notes */}
      <section className="rounded-xl border border-(--warning)/30 bg-(--warning)/10 p-3.5 space-y-1.5">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-(--text)">
          <BookOpen aria-hidden="true" className="h-4 w-4 shrink-0 text-(--warning)" />
          <span>{t("novelcrafterQuickCheckGuideBibleTitle")}</span>
        </h3>
        <p className="flex items-start gap-1.5 text-xs leading-relaxed text-(--muted)">
          <Info aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-(--warning)" />
          <span>{t("novelcrafterQuickCheckGuideBibleBody")}</span>
        </p>
      </section>

      {/* 6. Model Selection & Multi-Chapter Limits */}
      <section className="rounded-xl border border-(--line) bg-(--raised) p-3.5 space-y-1.5">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-(--text)">
          <Sparkles aria-hidden="true" className="h-4 w-4 shrink-0 text-(--accent)" />
          <span>{t("novelcrafterQuickCheckGuideModelsTitle")}</span>
        </h3>
        <p className="text-xs leading-relaxed text-(--muted)">
          {t("novelcrafterQuickCheckGuideModelsBody")}
        </p>
      </section>
    </div>
  );
}
