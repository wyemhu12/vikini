"use client";

import React from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  Sparkles,
  Square,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type {
  CrossChapterScopeMode,
  CrossChapterSelectionResult,
} from "@/lib/features/novelcrafter/crossChapterFeedback";
import { cn } from "@/lib/utils/cn";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type { BatchSummarizeProgress } from "../hooks/useBatchChapterSummarizer";

export interface CrossChapterFeedbackPanelProps {
  totalChapters: number;
  scope: CrossChapterScopeMode;
  onChangeScope: (next: CrossChapterScopeMode) => void;
  rangeStart: number;
  rangeEnd: number;
  onChangeRangeStart: (val: number) => void;
  onChangeRangeEnd: (val: number) => void;
  selectionResult: CrossChapterSelectionResult;
  customFocus: string;
  onChangeCustomFocus: (val: string) => void;
  onJumpToChapter?: (chapterId: string) => void;
  onBatchSummarizeMissing?: (chapterIds: readonly string[]) => void;
  isBatchSummarizing?: boolean;
  batchSummarizeProgress?: BatchSummarizeProgress | null;
  onStopBatchSummarize?: () => void;
}

const FOCUS_RING = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)";
const INPUT_CLS =
  "h-8 rounded-lg border border-(--line) bg-(--raised) px-3 text-xs text-(--text) placeholder:text-(--muted) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none";

export function CrossChapterFeedbackPanel({
  totalChapters,
  scope,
  onChangeScope,
  rangeStart,
  rangeEnd,
  onChangeRangeStart,
  onChangeRangeEnd,
  selectionResult,
  customFocus,
  onChangeCustomFocus,
  onJumpToChapter,
  onBatchSummarizeMissing,
  isBatchSummarizing = false,
  batchSummarizeProgress = null,
  onStopBatchSummarize,
}: CrossChapterFeedbackPanelProps) {
  const { t } = useLanguage();

  return (
    <div className="space-y-2.5" data-testid="cross-chapter-feedback-panel">
      {/* Scope selector */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          aria-pressed={scope === "all"}
          onClick={() => onChangeScope("all")}
          className={cn(
            "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
            FOCUS_RING,
            scope === "all"
              ? "border-(--accent) bg-(--soft) text-(--accent) font-semibold"
              : "border-(--line) bg-(--raised) text-(--muted) hover:text-(--text)"
          )}
        >
          {t("novelcrafterCrossChapterScopeAll")}
        </button>
        <button
          type="button"
          aria-pressed={scope === "range"}
          onClick={() => onChangeScope("range")}
          className={cn(
            "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
            FOCUS_RING,
            scope === "range"
              ? "border-(--accent) bg-(--soft) text-(--accent) font-semibold"
              : "border-(--line) bg-(--raised) text-(--muted) hover:text-(--text)"
          )}
        >
          {t("novelcrafterCrossChapterScopeRange")}
        </button>

        {scope === "range" && totalChapters > 1 && (
          <div className="inline-flex items-center gap-1.5 ml-1 text-xs text-(--muted)">
            <input
              type="number"
              min={1}
              max={totalChapters}
              value={rangeStart}
              onChange={(e) => onChangeRangeStart(Number(e.target.value) || 1)}
              aria-label={t("novelcrafterQuickCheckRangeFrom")}
              className={cn(
                "h-7 w-14 rounded-md border border-(--line) bg-(--raised) px-1.5 text-center text-xs font-medium text-(--text)",
                FOCUS_RING
              )}
            />
            <span>→</span>
            <input
              type="number"
              min={1}
              max={totalChapters}
              value={rangeEnd}
              onChange={(e) => onChangeRangeEnd(Number(e.target.value) || 1)}
              aria-label={t("novelcrafterQuickCheckRangeTo")}
              className={cn(
                "h-7 w-14 rounded-md border border-(--line) bg-(--raised) px-1.5 text-center text-xs font-medium text-(--text)",
                FOCUS_RING
              )}
            />
          </div>
        )}
      </div>

      {/* Summary coverage status */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-(--line) bg-(--raised)/60 px-3 py-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-medium text-(--text)">
          <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5 text-(--accent) shrink-0" />
          <span>
            {t("novelcrafterCrossChapterSummaryCount")
              .replace("{ready}", String(selectionResult.summarizedItems.length))
              .replace("{total}", String(selectionResult.totalInScope))}
          </span>
        </span>
        <span className="inline-flex items-center gap-1 text-(--muted)">
          <Info aria-hidden="true" className="h-3 w-3 shrink-0" />
          <span>{t("novelcrafterCrossChapterQuotaNote")}</span>
        </span>
      </div>

      {/* Warnings: >50 cap or <2 summaries */}
      {selectionResult.exceedsCap ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-(--danger)/35 bg-(--danger)/10 px-3 py-2 text-xs text-(--danger)"
        >
          <AlertCircle aria-hidden="true" className="h-3.5 w-3.5 mt-0.5 shrink-0" />
          <span>
            {t("novelcrafterCrossChapterCapWarning").replace(
              "{max}",
              String(selectionResult.capLimit)
            )}
          </span>
        </div>
      ) : selectionResult.summarizedItems.length < 2 ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-(--warning)/35 bg-(--warning)/10 px-3 py-2 text-xs text-(--text)"
        >
          <AlertTriangle
            aria-hidden="true"
            className="h-3.5 w-3.5 mt-0.5 text-(--warning) shrink-0"
          />
          <span>{t("novelcrafterCrossChapterMinSummaryWarning")}</span>
        </div>
      ) : null}

      {/* Missing summary chapters list with bounded scroll height */}
      {selectionResult.missingSummaryChapters.length > 0 && (
        <div className="space-y-1.5 rounded-lg border border-(--warning)/30 bg-(--warning)/10 px-3 py-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-(--text)">
              {t("novelcrafterCrossChapterMissingTitle").replace(
                "{count}",
                String(selectionResult.missingSummaryChapters.length)
              )}
            </p>
            {onBatchSummarizeMissing &&
              (isBatchSummarizing ? (
                <div className="inline-flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-(--accent)">
                    <Loader2
                      aria-hidden="true"
                      className="w-3 h-3 animate-spin motion-reduce:animate-none"
                    />
                    {batchSummarizeProgress
                      ? t("ncBatchSummarizeProgress")
                          .replace("{done}", String(batchSummarizeProgress.done))
                          .replace("{total}", String(batchSummarizeProgress.total))
                          .replace("{title}", batchSummarizeProgress.currentTitle)
                      : t("ncBeatAutoSummarizingStatus")}
                  </span>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={onStopBatchSummarize}
                  >
                    <Square aria-hidden="true" className="w-3 h-3 fill-current mr-1" />
                    {t("stopBtn")}
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    onBatchSummarizeMissing(
                      selectionResult.missingSummaryChapters.map((c) => c.chapterId)
                    )
                  }
                >
                  <Sparkles aria-hidden="true" className="w-3.5 h-3.5 mr-1 text-(--accent)" />
                  {t("ncBatchSummarizeBtn").replace(
                    "{count}",
                    String(selectionResult.missingSummaryChapters.length)
                  )}
                </Button>
              ))}
          </div>
          <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto custom-scrollbar pr-0.5">
            {selectionResult.missingSummaryChapters.map((ch) => (
              <button
                key={ch.chapterId}
                type="button"
                onClick={() => onJumpToChapter?.(ch.chapterId)}
                className={cn(
                  "rounded-md border border-(--line) bg-(--surface) px-2 py-0.5 text-xs font-medium text-(--text) hover:border-(--accent) hover:text-(--accent) transition-colors",
                  FOCUS_RING
                )}
              >
                #{ch.chapterIndex} {ch.title}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Optional custom editorial focus */}
      <input
        type="text"
        value={customFocus}
        onChange={(e) => onChangeCustomFocus(e.target.value)}
        placeholder={t("novelcrafterCrossChapterFocusPlaceholder")}
        aria-label={t("novelcrafterCrossChapterFocusPlaceholder")}
        className={`w-full ${INPUT_CLS}`}
      />
    </div>
  );
}
