// /app/features/novelcrafter/components/FocusModeStatusBar.tsx
"use client";

import React from "react";
import { Minimize2, Timer } from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type { GoalProgressResult } from "@/lib/features/novelcrafter/writingGoals";
import { formatCountdown } from "./WritingGoalSprintPopover";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";

export interface FocusModeStatusBarProps {
  chapterTitle: string;
  wordCount: number;
  goalProgress: GoalProgressResult;
  sprintActive: boolean;
  sprintRemainingSeconds: number;
  onExitFocusMode: () => void;
}

export default function FocusModeStatusBar({
  chapterTitle,
  wordCount,
  goalProgress,
  sprintActive,
  sprintRemainingSeconds,
  onExitFocusMode,
}: FocusModeStatusBarProps) {
  const { t } = useLanguage();

  return (
    <div
      data-testid="focus-mode-status-bar"
      className="shrink-0 h-10 px-4 md:px-8 border-b border-(--line)/70 bg-(--bg)/90 backdrop-blur-sm flex items-center justify-between gap-3 text-xs text-(--muted)"
    >
      <div className="flex items-center gap-3 min-w-0">
        <span className="font-medium text-(--text) truncate max-w-48 sm:max-w-xs">
          {chapterTitle}
        </span>
        <span aria-hidden="true">·</span>
        <span className="tabular-nums shrink-0">
          {t("novelcrafterChapterWordsCount").replace("{count}", wordCount.toLocaleString())}
        </span>
        {goalProgress.target > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums text-(--accent) shrink-0">
              {goalProgress.current}/{goalProgress.target} ({Math.round(goalProgress.ratio * 100)}%)
            </span>
          </>
        )}
        {sprintActive && (
          <span className="inline-flex items-center gap-1 font-mono text-(--accent) tabular-nums shrink-0">
            <Timer className="w-3.5 h-3.5" />
            <span>{formatCountdown(sprintRemainingSeconds)}</span>
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <span className="hidden sm:inline text-(--muted)">{t("novelcrafterFocusEscHint")}</span>
        <NovelcrafterHelpButton topicId="focus_mode" side="bottom" align="end" />
        <button
          type="button"
          onClick={onExitFocusMode}
          data-testid="focus-mode-exit-btn"
          className="inline-flex items-center gap-1.5 rounded-lg border border-(--line) bg-(--raised) hover:bg-(--raised-hover) px-2.5 py-1 text-xs font-semibold text-(--text) transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
        >
          <Minimize2 className="w-3.5 h-3.5 text-(--accent)" />
          <span>{t("novelcrafterExitFocusModeBtn")}</span>
        </button>
      </div>
    </div>
  );
}
