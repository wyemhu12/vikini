"use client";

import React from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  MessageSquareQuote,
  MinusCircle,
} from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type { QuickCheckChapterRunEntry } from "../hooks/useChapterQuickCheck";

export interface QuickCheckBatchScoreboardProps {
  entries: readonly QuickCheckChapterRunEntry[];
  inspectedChapterId: string | null;
  progress: { completed: number; total: number; currentTitle: string } | null;
  onInspectChapter: (chapterId: string) => void;
  onJumpToChapter: (chapterId: string) => void;
  onRunDetailedFeedbackForChapter: (chapterId: string) => void;
  isFeedbackDisabled: boolean;
}

export function QuickCheckBatchScoreboard({
  entries,
  inspectedChapterId,
  progress,
  onInspectChapter,
  onJumpToChapter,
  onRunDetailedFeedbackForChapter,
  isFeedbackDisabled,
}: QuickCheckBatchScoreboardProps) {
  const { t } = useLanguage();

  const readyCount = entries.filter((e) => e.result?.overallReadiness === "ready").length;
  const polishCount = entries.filter((e) => e.result?.overallReadiness === "needs_polish").length;
  const revisionCount = entries.filter(
    (e) => e.result?.overallReadiness === "needs_revision"
  ).length;
  const skippedCount = entries.filter((e) => e.status === "skipped_short").length;
  const errorCount = entries.filter((e) => e.status === "error").length;

  const pct =
    progress && progress.total > 0 ? Math.round((progress.completed / progress.total) * 100) : 0;

  return (
    <div className="space-y-3" data-testid="quick-check-batch-scoreboard">
      {progress && (
        <div className="space-y-1.5" aria-live="polite">
          <div className="flex items-center justify-between gap-2 text-xs text-(--muted)">
            <span className="inline-flex items-center gap-1.5 truncate">
              <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin text-(--accent)" />
              <span className="truncate">
                {t("novelcrafterQuickCheckBatchProgress")
                  .replace("{done}", String(progress.completed))
                  .replace("{total}", String(progress.total))}
              </span>
            </span>
            <span className="font-semibold text-(--text) shrink-0">{pct}%</span>
          </div>
          <progress
            max={100}
            value={pct}
            aria-label={t("novelcrafterQuickCheckTitle")}
            className="block w-full h-1.5 rounded-full overflow-hidden [&::-webkit-progress-bar]:bg-(--line) [&::-webkit-progress-value]:bg-(--accent) [&::-moz-progress-bar]:bg-(--accent)"
          />
        </div>
      )}

      {/* Summary pills */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="inline-flex items-center gap-1 rounded-full bg-(--success)/15 px-2.5 py-0.5 font-semibold text-(--success)">
          {t("novelcrafterQuickCheckReadinessReady")}: {readyCount}
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-(--warning)/15 px-2.5 py-0.5 font-semibold text-(--warning)">
          {t("novelcrafterQuickCheckReadinessPolish")}: {polishCount}
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-(--danger)/15 px-2.5 py-0.5 font-semibold text-(--danger)">
          {t("novelcrafterQuickCheckReadinessRevision")}: {revisionCount}
        </span>
        {skippedCount > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full border border-(--line) bg-(--raised) px-2.5 py-0.5 font-medium text-(--muted)">
            {t("novelcrafterQuickCheckSkippedLabel")}: {skippedCount}
          </span>
        )}
        {errorCount > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-(--danger)/10 px-2.5 py-0.5 font-medium text-(--danger)">
            {errorCount}
          </span>
        )}
      </div>

      {/* Chapter rows */}
      <div className="space-y-1.5 max-h-56 overflow-y-auto custom-scrollbar pr-0.5">
        {entries.map((entry) => {
          const isSelected = inspectedChapterId === entry.chapterId;
          const readiness = entry.result?.overallReadiness;

          return (
            <div
              key={entry.chapterId}
              className={cn(
                "flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition-colors",
                isSelected
                  ? "border-(--accent) bg-(--soft)"
                  : "border-(--line) bg-(--raised)/60 hover:border-(--accent)/40"
              )}
            >
              <button
                type="button"
                disabled={!entry.result}
                onClick={() => entry.result && onInspectChapter(entry.chapterId)}
                className="flex flex-1 min-w-0 items-center gap-2 text-left disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) rounded"
              >
                {entry.status === "running" ? (
                  <Loader2
                    aria-hidden="true"
                    className="h-3.5 w-3.5 shrink-0 animate-spin text-(--accent)"
                  />
                ) : entry.status === "done" && readiness === "ready" ? (
                  <CheckCircle2
                    aria-hidden="true"
                    className="h-3.5 w-3.5 shrink-0 text-(--success)"
                  />
                ) : entry.status === "done" && readiness === "needs_polish" ? (
                  <AlertTriangle
                    aria-hidden="true"
                    className="h-3.5 w-3.5 shrink-0 text-(--warning)"
                  />
                ) : entry.status === "done" && readiness === "needs_revision" ? (
                  <AlertCircle
                    aria-hidden="true"
                    className="h-3.5 w-3.5 shrink-0 text-(--danger)"
                  />
                ) : entry.status === "error" ? (
                  <AlertCircle
                    aria-hidden="true"
                    className="h-3.5 w-3.5 shrink-0 text-(--danger)"
                  />
                ) : (
                  <MinusCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-(--muted)" />
                )}

                <span className="font-semibold text-(--text) shrink-0">#{entry.chapterIndex}</span>
                <span className="truncate text-(--text)">{entry.chapterTitle}</span>

                {entry.status === "skipped_short" && (
                  <span className="text-(--muted) shrink-0">
                    ({t("novelcrafterQuickCheckStatusSkippedShort")})
                  </span>
                )}
                {entry.status === "stopped" && (
                  <span className="text-(--muted) shrink-0">
                    ({t("novelcrafterQuickCheckStatusStopped")})
                  </span>
                )}
                {entry.status === "error" && (
                  <span className="text-(--danger) truncate">{entry.error}</span>
                )}
                {entry.result && (
                  <span className="text-(--muted) shrink-0 ml-auto">
                    {entry.result.checks.editReadiness.score.toFixed(1)}/3
                  </span>
                )}
              </button>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onJumpToChapter(entry.chapterId)}
                  aria-label={t("novelcrafterQuickCheckJumpChapterBtn")}
                  className="inline-flex items-center gap-1 rounded-md border border-(--line) bg-(--surface) px-2 py-1 text-xs font-medium text-(--text) hover:bg-(--raised) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                >
                  <ArrowRight aria-hidden="true" className="h-3 w-3" />
                  <span>{t("novelcrafterQuickCheckJumpChapterBtn")}</span>
                </button>
                {entry.status === "done" && (
                  <button
                    type="button"
                    disabled={isFeedbackDisabled}
                    onClick={() => onRunDetailedFeedbackForChapter(entry.chapterId)}
                    aria-label={t("novelcrafterQuickCheckRunDetailedFeedback")}
                    className="rounded-md border border-(--line) bg-(--surface) p-1 text-(--accent) hover:bg-(--raised) disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                  >
                    <MessageSquareQuote aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
