"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Gauge,
  HelpCircle,
  Info,
  MessageSquareQuote,
  RefreshCw,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { getSelectableModelDisplayName } from "@/lib/features/novelcrafter/aiInheritanceTable";
import type {
  QuickCheckScopePlan,
  ResolvedQuickCheckModel,
} from "@/lib/features/novelcrafter/quickCheckScope";
import {
  LOW_CONFIDENCE_THRESHOLD,
  NOUL_PASS_THRESHOLD,
  type ChapterQuickCheckResult,
  type QuickCheckNoulItem,
  type QuickCheckScopeMode,
  type QuickCheckScoreItem,
} from "@/lib/features/novelcrafter/quickCheckTypes";
import { cn } from "@/lib/utils/cn";
import type { TranslationKey } from "@/lib/utils/translations";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type { QuickCheckChapterRunEntry } from "../hooks/useChapterQuickCheck";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";
import { QuickCheckBatchScoreboard } from "./QuickCheckBatchScoreboard";
import { QuickCheckGuideSection } from "./QuickCheckGuideSection";
import { QuickCheckModelScopeBar } from "./QuickCheckModelScopeBar";

export type QuickCheckDialogTab = "results" | "guide";

export interface ChapterQuickCheckDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTab?: QuickCheckDialogTab;
  chapterTitle: string;
  canRun: boolean;
  isLoading: boolean;
  result: ChapterQuickCheckResult | null;
  isRestoredFromHistory?: boolean;
  error: string | null;
  onRerun: () => void;
  onRunDetailedFeedback: (targetChapterId?: string) => void;
  isFeedbackDisabled: boolean;
  // Optional multi-model / multi-chapter props (with safe defaults for isolated tests)
  totalChapters?: number;
  masterSelectedModel?: string;
  allowedModelIds?: ReadonlySet<string>;
  modelSelection?: string;
  onChangeModelSelection?: (next: string) => void;
  resolvedModel?: ResolvedQuickCheckModel;
  scope?: QuickCheckScopeMode;
  onChangeScope?: (next: QuickCheckScopeMode) => void;
  rangeStart?: number;
  rangeEnd?: number;
  onChangeRangeStart?: (val: number) => void;
  onChangeRangeEnd?: (val: number) => void;
  scopePlan?: QuickCheckScopePlan;
  batchEntries?: readonly QuickCheckChapterRunEntry[];
  inspectedChapterId?: string | null;
  onInspectChapter?: (chapterId: string) => void;
  progress?: { completed: number; total: number; currentTitle: string } | null;
  onStop?: () => void;
  onJumpToChapter?: (chapterId: string) => void;
}

function NoulMetricCard({
  title,
  description,
  item,
  t,
}: {
  title: string;
  description: string;
  item: QuickCheckNoulItem;
  t: (key: TranslationKey) => string;
}) {
  const pct = Math.round(item.probability * 100);
  const confPct = Math.round(item.confidence * 100);
  const isPass = item.probability >= NOUL_PASS_THRESHOLD;
  const isLowConf = !item.skipped && item.confidence < LOW_CONFIDENCE_THRESHOLD;

  return (
    <div className="rounded-xl border border-(--line) bg-(--raised) p-3 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-(--text)">{title}</div>
          <p className="text-xs text-(--muted) leading-snug mt-0.5">{description}</p>
        </div>
        {item.skipped ? (
          <span className="shrink-0 rounded-full border border-(--line) bg-(--surface) px-2 py-0.5 text-xs font-medium text-(--muted)">
            {t("novelcrafterQuickCheckSkippedLabel")}
          </span>
        ) : (
          <span
            className={cn(
              "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold",
              isPass ? "bg-(--success)/15 text-(--success)" : "bg-(--warning)/15 text-(--warning)"
            )}
          >
            {isPass ? (
              <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />
            ) : (
              <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />
            )}
            <span>
              {t(isPass ? "novelcrafterQuickCheckPass" : "novelcrafterQuickCheckWarn").replace(
                "{pct}",
                String(pct)
              )}
            </span>
          </span>
        )}
      </div>

      {!item.skipped && (
        <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-(--muted)">
          <span>{t("novelcrafterQuickCheckConfidence").replace("{pct}", String(confPct))}</span>
          {isLowConf && (
            <span className="text-(--warning) font-medium">
              {t("novelcrafterQuickCheckLowConfidenceHint")}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function ScoreMetricCard({
  title,
  description,
  item,
  t,
}: {
  title: string;
  description: string;
  item: QuickCheckScoreItem;
  t: (key: TranslationKey) => string;
}) {
  const confPct = Math.round(item.confidence * 100);
  const isLowConf = item.confidence < LOW_CONFIDENCE_THRESHOLD;
  const barTone =
    item.score >= 2.1 ? "bg-(--accent)" : item.score >= 1.2 ? "bg-(--warning)" : "bg-(--danger)";
  const filledSegments = Math.min(item.maxScore, Math.max(0, Math.round(item.score)));

  return (
    <div className="rounded-xl border border-(--line) bg-(--raised) p-3 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-(--text)">{title}</div>
          <p className="text-xs text-(--muted) leading-snug mt-0.5">{description}</p>
        </div>
        <span className="shrink-0 rounded-full border border-(--line) bg-(--surface) px-2 py-0.5 text-xs font-semibold text-(--text)">
          {t("novelcrafterQuickCheckScoreValue")
            .replace("{score}", item.score.toFixed(1))
            .replace("{max}", String(item.maxScore))}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-1.5" aria-hidden="true">
        {[1, 2, 3].map((step) => (
          <div
            key={step}
            className={cn(
              "h-2 rounded-full transition-colors",
              step <= filledSegments ? barTone : "bg-(--line)"
            )}
          />
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-(--muted)">
        <span>{t("novelcrafterQuickCheckConfidence").replace("{pct}", String(confPct))}</span>
        {isLowConf && (
          <span className="text-(--warning) font-medium">
            {t("novelcrafterQuickCheckLowConfidenceHint")}
          </span>
        )}
      </div>
    </div>
  );
}

function ResultMetricsView({
  result,
  chapterLabel,
  t,
}: {
  result: ChapterQuickCheckResult;
  chapterLabel?: string;
  t: (key: TranslationKey) => string;
}) {
  const readinessConfig =
    result.overallReadiness === "ready"
      ? {
          label: t("novelcrafterQuickCheckReadinessReady"),
          cls: "border-(--success)/30 bg-(--success)/10 text-(--success)",
          Icon: CheckCircle2,
        }
      : result.overallReadiness === "needs_polish"
        ? {
            label: t("novelcrafterQuickCheckReadinessPolish"),
            cls: "border-(--warning)/30 bg-(--warning)/10 text-(--warning)",
            Icon: AlertTriangle,
          }
        : {
            label: t("novelcrafterQuickCheckReadinessRevision"),
            cls: "border-(--danger)/30 bg-(--danger)/10 text-(--danger)",
            Icon: AlertCircle,
          };

  const modelName = getSelectableModelDisplayName(result.model);
  const modeBadge =
    result.evaluationMode === "decisions"
      ? t("novelcrafterQuickCheckModeDecisionsBadge")
      : t("novelcrafterQuickCheckModeLlmBadge");

  return (
    <div className="space-y-3.5">
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5",
          readinessConfig.cls
        )}
      >
        <div className="flex items-center gap-2 text-sm font-semibold min-w-0">
          <readinessConfig.Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span className="truncate">
            {chapterLabel ? `${chapterLabel} · ` : ""}
            {readinessConfig.label}
          </span>
        </div>
        <span className="text-xs font-medium opacity-90 shrink-0">
          {t("novelcrafterQuickCheckLatency").replace("{ms}", String(result.latencyMs))}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="rounded-full border border-(--line) bg-(--raised) px-2.5 py-0.5 font-medium text-(--text)">
          {modelName}
        </span>
        <span
          className={cn(
            "rounded-full border px-2.5 py-0.5 font-medium",
            result.evaluationMode === "decisions"
              ? "border-(--accent)/40 bg-(--soft) text-(--accent)"
              : "border-(--line) bg-(--surface) text-(--muted)"
          )}
        >
          {modeBadge}
        </span>
      </div>

      {!result.hasStoryBible && (
        <div className="flex items-start gap-2 rounded-xl border border-(--warning)/30 bg-(--warning)/10 px-3.5 py-2.5 text-xs text-(--text)">
          <Info aria-hidden="true" className="h-4 w-4 shrink-0 text-(--warning) mt-0.5" />
          <span>{t("novelcrafterQuickCheckNoBibleNotice")}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <NoulMetricCard
          title={t("novelcrafterQuickCheckMetricCodex")}
          description={t("novelcrafterQuickCheckMetricCodexDesc")}
          item={result.checks.codexConsistency}
          t={t}
        />
        <NoulMetricCard
          title={t("novelcrafterQuickCheckMetricPov")}
          description={t("novelcrafterQuickCheckMetricPovDesc")}
          item={result.checks.povConsistency}
          t={t}
        />
        <NoulMetricCard
          title={t("novelcrafterQuickCheckMetricSetting")}
          description={t("novelcrafterQuickCheckMetricSettingDesc")}
          item={result.checks.settingContinuity}
          t={t}
        />
        <ScoreMetricCard
          title={t("novelcrafterQuickCheckMetricPacing")}
          description={t("novelcrafterQuickCheckMetricPacingDesc")}
          item={result.checks.pacingTension}
          t={t}
        />
        <ScoreMetricCard
          title={t("novelcrafterQuickCheckMetricDialogue")}
          description={t("novelcrafterQuickCheckMetricDialogueDesc")}
          item={result.checks.dialogueClarity}
          t={t}
        />
        <ScoreMetricCard
          title={t("novelcrafterQuickCheckMetricReadiness")}
          description={t("novelcrafterQuickCheckMetricReadinessDesc")}
          item={result.checks.editReadiness}
          t={t}
        />
      </div>
    </div>
  );
}

export default function ChapterQuickCheckDialog({
  open,
  onOpenChange,
  initialTab = "results",
  chapterTitle,
  canRun,
  isLoading,
  result,
  isRestoredFromHistory = false,
  error,
  onRerun,
  onRunDetailedFeedback,
  isFeedbackDisabled,
  totalChapters = 1,
  masterSelectedModel,
  allowedModelIds,
  modelSelection,
  onChangeModelSelection,
  resolvedModel,
  scope = "current",
  onChangeScope,
  rangeStart = 1,
  rangeEnd = 1,
  onChangeRangeStart,
  onChangeRangeEnd,
  scopePlan,
  batchEntries = [],
  inspectedChapterId = null,
  onInspectChapter,
  progress = null,
  onStop,
  onJumpToChapter,
}: ChapterQuickCheckDialogProps) {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<QuickCheckDialogTab>(initialTab);
  const baseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const tabOrder: readonly QuickCheckDialogTab[] = ["results", "guide"];

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabOrder.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabOrder.length) % tabOrder.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = tabOrder.length - 1;
    if (nextIdx === null) return;
    e.preventDefault();
    setActiveTab(tabOrder[nextIdx]);
    tabRefs.current[nextIdx]?.focus();
  };

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
    }
  }, [open, initialTab]);

  const showConfigBar = Boolean(
    masterSelectedModel &&
    modelSelection &&
    onChangeModelSelection &&
    resolvedModel &&
    onChangeScope &&
    onChangeRangeStart &&
    onChangeRangeEnd &&
    scopePlan &&
    onStop
  );

  const hasBatch = batchEntries.length > 0;
  const inspectedEntry = hasBatch
    ? (batchEntries.find((e) => e.chapterId === inspectedChapterId && e.result) ??
      batchEntries.find((e) => e.result) ??
      null)
    : null;

  const activeResult = hasBatch ? (inspectedEntry?.result ?? null) : result;
  const activeFeedbackChapterId = inspectedEntry?.chapterId;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-full max-w-2xl max-h-[88dvh] flex flex-col gap-0 p-0 overflow-hidden bg-(--surface) border-(--line)">
        <DialogHeader className="shrink-0 border-b border-(--line) pl-5 pr-12 pt-5 pb-3 space-y-1 text-left">
          <div className="flex items-center gap-2 min-w-0">
            <DialogTitle className="flex items-center gap-2 min-w-0 text-base font-semibold text-(--text)">
              <Gauge aria-hidden="true" className="h-4 w-4 text-(--accent) shrink-0" />
              <span className="truncate">
                {t("novelcrafterQuickCheckTitle")}
                {chapterTitle && scope === "current" ? ` · ${chapterTitle}` : ""}
              </span>
            </DialogTitle>
            <NovelcrafterHelpButton topicId="quick_check" side="bottom" align="start" />
          </div>
          <DialogDescription className="text-xs text-(--muted)">
            {t("novelcrafterQuickCheckSubtitle")}
          </DialogDescription>

          <div
            role="tablist"
            aria-label={t("novelcrafterQuickCheckTitle")}
            className="flex gap-1.5 pt-2"
          >
            <button
              ref={(el) => {
                tabRefs.current[0] = el;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-results`}
              aria-selected={activeTab === "results"}
              aria-controls={`${baseId}-panel-results`}
              tabIndex={activeTab === "results" ? 0 : -1}
              onClick={() => setActiveTab("results")}
              onKeyDown={(e) => handleTabKeyDown(e, 0)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                activeTab === "results"
                  ? "bg-(--soft) text-(--accent)"
                  : "text-(--muted) hover:bg-(--raised) hover:text-(--text)"
              )}
            >
              <Gauge aria-hidden="true" className="h-3.5 w-3.5" />
              <span>{t("novelcrafterQuickCheckTabResults")}</span>
            </button>
            <button
              ref={(el) => {
                tabRefs.current[1] = el;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-guide`}
              aria-selected={activeTab === "guide"}
              aria-controls={`${baseId}-panel-guide`}
              tabIndex={activeTab === "guide" ? 0 : -1}
              onClick={() => setActiveTab("guide")}
              onKeyDown={(e) => handleTabKeyDown(e, 1)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                activeTab === "guide"
                  ? "bg-(--soft) text-(--accent)"
                  : "text-(--muted) hover:bg-(--raised) hover:text-(--text)"
              )}
            >
              <HelpCircle aria-hidden="true" className="h-3.5 w-3.5" />
              <span>{t("novelcrafterQuickCheckTabGuide")}</span>
            </button>
          </div>
        </DialogHeader>

        {activeTab === "results" && showConfigBar && (
          <QuickCheckModelScopeBar
            totalChapters={totalChapters}
            masterSelectedModel={masterSelectedModel!}
            allowedModelIds={allowedModelIds}
            modelSelection={modelSelection!}
            onChangeModelSelection={onChangeModelSelection!}
            resolvedModel={resolvedModel!}
            scope={scope}
            onChangeScope={onChangeScope!}
            rangeStart={rangeStart}
            rangeEnd={rangeEnd}
            onChangeRangeStart={onChangeRangeStart!}
            onChangeRangeEnd={onChangeRangeEnd!}
            scopePlan={scopePlan!}
            isLoading={isLoading}
            canRun={canRun}
            onRun={onRerun}
            onStop={onStop!}
          />
        )}

        <div
          role="tabpanel"
          id={`${baseId}-panel-${activeTab}`}
          aria-labelledby={`${baseId}-tab-${activeTab}`}
          tabIndex={0}
          className="flex-1 min-h-0 overflow-y-auto px-5 py-4 custom-scrollbar space-y-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--ring)"
        >
          {activeTab === "guide" ? (
            <QuickCheckGuideSection />
          ) : hasBatch ? (
            <>
              <QuickCheckBatchScoreboard
                entries={batchEntries}
                inspectedChapterId={inspectedEntry?.chapterId ?? inspectedChapterId}
                progress={progress}
                onInspectChapter={(id) => onInspectChapter?.(id)}
                onJumpToChapter={(id) => onJumpToChapter?.(id)}
                onRunDetailedFeedbackForChapter={(id) => onRunDetailedFeedback(id)}
                isFeedbackDisabled={isFeedbackDisabled}
              />
              {activeResult && (
                <div className="pt-3 border-t border-(--line)">
                  <ResultMetricsView
                    result={activeResult}
                    chapterLabel={
                      inspectedEntry
                        ? `#${inspectedEntry.chapterIndex} ${inspectedEntry.chapterTitle}`
                        : undefined
                    }
                    t={t}
                  />
                </div>
              )}
            </>
          ) : !canRun && scope === "current" ? (
            <EmptyState
              icon={<BookOpen aria-hidden="true" className="h-5 w-5" />}
              title={t("novelcrafterQuickCheckEmptyTitle")}
              description={t("novelcrafterQuickCheckEmptyDesc")}
            />
          ) : isLoading ? (
            <div className="space-y-3" aria-busy="true" aria-live="polite">
              <p className="text-xs font-medium text-(--muted)">
                {t("novelcrafterQuickCheckRunning")}
              </p>
              <Skeleton className="h-12 w-full rounded-xl" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <Skeleton key={idx} className="h-24 w-full rounded-xl" />
                ))}
              </div>
            </div>
          ) : error ? (
            <div
              role="alert"
              className="rounded-xl border border-(--danger)/30 bg-(--danger)/10 p-4 space-y-3"
            >
              <div className="flex items-start gap-2 text-sm text-(--danger)">
                <AlertCircle aria-hidden="true" className="h-4 w-4 mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={onRerun}>
                <RefreshCw aria-hidden="true" className="h-3.5 w-3.5 mr-1.5" />
                {t("novelcrafterQuickCheckRerun")}
              </Button>
            </div>
          ) : activeResult ? (
            <div className="space-y-2.5">
              {isRestoredFromHistory && (
                <div className="inline-flex items-center gap-1.5 rounded-full border border-(--line) bg-(--raised) px-2.5 py-0.5 text-xs font-medium text-(--muted)">
                  <span>{t("ncQuickCheckCachedBadge")}</span>
                </div>
              )}
              <ResultMetricsView result={activeResult} t={t} />
            </div>
          ) : (
            <EmptyState
              icon={<Gauge aria-hidden="true" className="h-5 w-5" />}
              title={t("novelcrafterQuickCheckReadyTitle")}
              description={t("novelcrafterQuickCheckReadyDesc")}
            />
          )}
        </div>

        <DialogFooter className="shrink-0 border-t border-(--line) px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onRerun}
            disabled={!canRun || isLoading}
          >
            <RefreshCw
              aria-hidden="true"
              className={cn("h-3.5 w-3.5 mr-1.5", isLoading && "animate-spin")}
            />
            {t("novelcrafterQuickCheckRerun")}
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => onRunDetailedFeedback(activeFeedbackChapterId)}
            disabled={isFeedbackDisabled || (!canRun && !activeFeedbackChapterId)}
          >
            <MessageSquareQuote aria-hidden="true" className="h-3.5 w-3.5 mr-1.5" />
            {t("novelcrafterQuickCheckRunDetailedFeedback")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
