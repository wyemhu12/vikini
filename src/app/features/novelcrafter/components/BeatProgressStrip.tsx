// /app/features/novelcrafter/components/BeatProgressStrip.tsx
"use client";

import React from "react";
import { Check, Loader2, Play, Sparkles, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { estimateBeatProgress } from "@/lib/features/novelcrafter/beatDrafter";
import { cn } from "@/lib/utils/cn";
import { useLanguage } from "../../chat/hooks/useLanguage";

export interface BeatProgressStripProps {
  beats: readonly string[];
  wordCount: number;
  targetChapterWords: number;
  completedCountOverride?: number;
  activeBeatIndex: number | null;
  isRunning: boolean;
  isAutoSummarizing: boolean;
  autoSummarize: boolean;
  onToggleAutoSummarize: () => void;
  onDraftBeat: (beatIndex: number) => void;
  onDraftAllRemaining: (startIndex: number) => void;
  onStop: () => void;
  onOpenBeats: () => void;
  disabled?: boolean;
  className?: string;
}

export default function BeatProgressStrip({
  beats,
  wordCount,
  targetChapterWords,
  completedCountOverride,
  activeBeatIndex,
  isRunning,
  isAutoSummarizing,
  autoSummarize,
  onToggleAutoSummarize,
  onDraftBeat,
  onDraftAllRemaining,
  onStop,
  onOpenBeats,
  disabled = false,
  className,
}: BeatProgressStripProps) {
  const { t } = useLanguage();
  const progress = estimateBeatProgress(
    beats,
    wordCount,
    targetChapterWords,
    completedCountOverride
  );
  const hasBeats = progress.totalBeats > 0;
  const activeDisplay =
    isRunning && activeBeatIndex !== null
      ? activeBeatIndex + 1
      : Math.min(progress.totalBeats, progress.nextBeatIndex + 1);

  return (
    <section
      data-testid="beat-progress-strip"
      aria-label={t("novelcrafterChapterBeatsLabel")}
      className={cn(
        "rounded-2xl border border-(--line) bg-(--surface)/80 px-3.5 py-2.5 space-y-2 shadow-xs",
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {hasBeats && (
            <span className="text-xs font-semibold text-(--text) whitespace-nowrap tabular-nums">
              {t("ncBeatStripProgress")
                .replace("{active}", String(activeDisplay))
                .replace("{total}", String(progress.totalBeats))}
            </span>
          )}
          <span className="text-xs text-(--muted) whitespace-nowrap tabular-nums">
            {t("ncBeatStripWords")
              .replace("{words}", wordCount.toLocaleString())
              .replace("{target}", targetChapterWords.toLocaleString())}
          </span>
          {(isRunning || isAutoSummarizing) && (
            <span
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-(--accent)"
            >
              <Loader2
                aria-hidden="true"
                className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none shrink-0"
              />
              <span>
                {isAutoSummarizing
                  ? t("ncBeatAutoSummarizingStatus")
                  : t("ncBeatRunningStatus")
                      .replace("{current}", String(activeDisplay))
                      .replace("{total}", String(progress.totalBeats))}
              </span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {isRunning ? (
            <Button type="button" variant="destructive" size="sm" onClick={onStop}>
              <Square aria-hidden="true" className="w-3 h-3 fill-current mr-1" />
              {t("ncBeatPauseBtn")}
            </Button>
          ) : hasBeats ? (
            <>
              <button
                type="button"
                aria-pressed={autoSummarize}
                onClick={onToggleAutoSummarize}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                  autoSummarize
                    ? "border-(--success)/40 bg-(--success)/10 text-(--success)"
                    : "border-(--line) bg-(--bg) text-(--muted) hover:text-(--text)"
                )}
              >
                {t("ncBeatAutoSummarizeToggle")}
              </button>
              <Button
                type="button"
                size="sm"
                disabled={disabled}
                onClick={() => onDraftBeat(progress.nextBeatIndex)}
              >
                <Sparkles aria-hidden="true" className="w-3.5 h-3.5 mr-1" />
                {t("ncBeatDraftNextBtn")}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled}
                onClick={() => onDraftAllRemaining(progress.nextBeatIndex)}
              >
                <Play aria-hidden="true" className="w-3 h-3 mr-1" />
                {t("ncBeatAutoDraftAllBtn")}
              </Button>
            </>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
              onClick={onOpenBeats}
            >
              <Sparkles aria-hidden="true" className="w-3.5 h-3.5 mr-1" />
              {t("ncBeatCreateFirstBtn")}
            </Button>
          )}
        </div>
      </div>

      {/* Thin progress bar */}
      <progress
        aria-label={t("novelcrafterGoalProgressLabel")}
        max={100}
        value={progress.progressPct}
        className="block w-full h-1 rounded-full overflow-hidden [&::-webkit-progress-bar]:bg-(--raised) [&::-webkit-progress-value]:bg-(--accent) [&::-moz-progress-bar]:bg-(--accent)"
      />

      {hasBeats && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 custom-scrollbar">
          {beats.map((beat, idx) => {
            const isActive = activeBeatIndex === idx;
            const isDone = idx < progress.completedCount && !isActive;
            const isNext = !isRunning && idx === progress.nextBeatIndex;
            return (
              <button
                key={`${idx}-${beat.slice(0, 12)}`}
                type="button"
                disabled={disabled || isRunning}
                onClick={() => onDraftBeat(idx)}
                title={beat}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium shrink-0 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                  isActive
                    ? "border-(--accent) bg-(--accent) text-(--on-accent)"
                    : isDone
                      ? "border-(--success)/35 bg-(--success)/10 text-(--success)"
                      : isNext
                        ? "border-(--accent)/50 bg-(--soft) text-(--accent)"
                        : "border-(--line) bg-(--bg) text-(--muted) hover:text-(--text)"
                )}
              >
                {isDone && <Check aria-hidden="true" className="w-3 h-3" />}
                <span className="tabular-nums">{idx + 1}</span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
