// /app/features/novelcrafter/components/WritingGoalSprintPopover.tsx
"use client";

import React from "react";
import { Pause, Play, RotateCcw, Target, Timer } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type { SprintDurationMinutes } from "@/lib/features/novelcrafter/writingGoals";
import { cn } from "@/lib/utils/cn";
import type { useWritingGoalsAndSprint } from "../hooks/useWritingGoalsAndSprint";
import { NovelcrafterInlineHelpRow } from "./NovelcrafterHelpButton";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";

export interface WritingGoalSprintPopoverProps {
  storyId: string;
  chapterId: string;
  goals: ReturnType<typeof useWritingGoalsAndSprint>;
  compact?: boolean;
}

const SPRINT_DURATIONS: readonly SprintDurationMinutes[] = [15, 25, 45];

export function formatCountdown(totalSeconds: number): string {
  const m = Math.floor(Math.max(0, totalSeconds) / 60);
  const s = Math.max(0, totalSeconds) % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function WritingGoalSprintPopover({
  storyId,
  chapterId,
  goals,
  compact: _compact = false,
}: WritingGoalSprintPopoverProps) {
  const { t } = useLanguage();
  const isSprintActive = goals.sprintStatus === "running" || goals.sprintStatus === "paused";

  return (
    <Popover>
      <NovelcrafterActionTooltip content={t("ncTipGoalsSprint")} side="bottom">
        <PopoverTrigger asChild>
          <button
            type="button"
            data-testid="writing-goals-trigger"
            aria-label={t("novelcrafterGoalsSprintBtn")}
            className={cn(
              "touch-target-44 inline-flex items-center gap-1.5 rounded-lg border border-(--line) bg-(--raised) hover:bg-(--raised-hover) px-2.5 py-1.5 text-xs font-medium text-(--text) transition-[background-color,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) shrink-0"
            )}
          >
            {isSprintActive ? (
              <Timer className="w-3.5 h-3.5 text-(--accent)" />
            ) : (
              <Target className="w-3.5 h-3.5 text-(--accent)" />
            )}
            <span className="tabular-nums">
              {isSprintActive
                ? formatCountdown(goals.remainingSeconds)
                : goals.primaryGoalProgress.target > 0
                  ? `${goals.primaryGoalProgress.current}/${goals.primaryGoalProgress.target}`
                  : t("novelcrafterGoalsSprintShort")}
            </span>
          </button>
        </PopoverTrigger>
      </NovelcrafterActionTooltip>

      <PopoverContent
        align="end"
        className="w-[min(320px,calc(100vw-2rem))] p-3.5 space-y-3.5 bg-(--surface) border border-(--line) shadow-xl"
      >
        <div className="space-y-2">
          <NovelcrafterInlineHelpRow
            topicId="goals_sprint"
            label={
              <span className="flex items-center gap-1.5 text-xs font-semibold text-(--text)">
                <Target className="w-3.5 h-3.5 text-(--accent)" />
                <span>{t("novelcrafterGoalsTitle")}</span>
              </span>
            }
          />

          <label className="flex items-center justify-between gap-2 text-xs text-(--muted)">
            <span>{t("novelcrafterGoalDailyLabel")}</span>
            <input
              type="number"
              min={0}
              max={500000}
              value={goals.settings.dailyGoalWords || ""}
              placeholder="0"
              aria-label={t("novelcrafterGoalDailyLabel")}
              onChange={(e) => goals.setDailyGoal(Number(e.target.value) || 0)}
              className="w-24 h-7 rounded-md border border-(--line) bg-(--surface) px-2 text-right text-xs text-(--text) tabular-nums focus:outline-none focus:border-(--accent)"
            />
          </label>

          <label className="flex items-center justify-between gap-2 text-xs text-(--muted)">
            <span>{t("novelcrafterGoalChapterLabel")}</span>
            <input
              type="number"
              min={0}
              max={500000}
              value={goals.chapterProgress.target || ""}
              placeholder="0"
              aria-label={t("novelcrafterGoalChapterLabel")}
              onChange={(e) => goals.setChapterGoal(chapterId, Number(e.target.value) || 0)}
              className="w-24 h-7 rounded-md border border-(--line) bg-(--surface) px-2 text-right text-xs text-(--text) tabular-nums focus:outline-none focus:border-(--accent)"
            />
          </label>

          <label className="flex items-center justify-between gap-2 text-xs text-(--muted)">
            <span>{t("novelcrafterGoalStoryLabel")}</span>
            <input
              type="number"
              min={0}
              max={500000}
              value={goals.storyProgress.target || ""}
              placeholder="0"
              aria-label={t("novelcrafterGoalStoryLabel")}
              onChange={(e) => goals.setStoryGoal(storyId, Number(e.target.value) || 0)}
              className="w-24 h-7 rounded-md border border-(--line) bg-(--surface) px-2 text-right text-xs text-(--text) tabular-nums focus:outline-none focus:border-(--accent)"
            />
          </label>

          {goals.primaryGoalProgress.target > 0 && (
            <div className="pt-1 space-y-1">
              <div className="flex justify-between text-xs text-(--muted) tabular-nums">
                <span>{t("novelcrafterGoalProgressLabel")}</span>
                <span>
                  {goals.primaryGoalProgress.current} / {goals.primaryGoalProgress.target} (
                  {Math.round(goals.primaryGoalProgress.ratio * 100)}%)
                </span>
              </div>
              <progress
                max={100}
                value={Math.round(goals.primaryGoalProgress.ratio * 100)}
                className="w-full h-1.5 overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-(--line) [&::-webkit-progress-value]:bg-(--accent) [&::-moz-progress-bar]:bg-(--accent)"
              />
            </div>
          )}
        </div>

        <div className="pt-2.5 border-t border-(--line) space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-(--text)">
              <Timer className="w-3.5 h-3.5 text-(--accent)" />
              <span>{t("novelcrafterSprintTitle")}</span>
            </span>
            <span
              data-testid="sprint-countdown"
              className="text-sm font-mono font-semibold text-(--accent) tabular-nums"
            >
              {formatCountdown(goals.remainingSeconds)}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {SPRINT_DURATIONS.map((mins) => (
              <button
                key={mins}
                type="button"
                disabled={isSprintActive}
                onClick={() => goals.resetSprint(mins)}
                className={cn(
                  "flex-1 py-1 rounded-md border text-xs font-medium transition-colors disabled:opacity-50",
                  goals.sprintDurationMinutes === mins
                    ? "border-(--accent) bg-(--accent)/15 text-(--accent)"
                    : "border-(--line) bg-(--surface) text-(--muted) hover:text-(--text)"
                )}
              >
                {mins}m
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {goals.sprintStatus === "running" ? (
              <button
                type="button"
                onClick={goals.pauseSprint}
                className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-(--line) bg-(--raised) py-1.5 text-xs font-semibold text-(--text)"
              >
                <Pause className="w-3.5 h-3.5" />
                <span>{t("novelcrafterSprintPause")}</span>
              </button>
            ) : goals.sprintStatus === "paused" ? (
              <button
                type="button"
                onClick={goals.resumeSprint}
                className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-(--accent) py-1.5 text-xs font-semibold text-(--on-accent)"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{t("novelcrafterSprintResume")}</span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="sprint-start-btn"
                onClick={() => goals.startSprint()}
                className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-(--accent) py-1.5 text-xs font-semibold text-(--on-accent)"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{t("novelcrafterSprintStart")}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => goals.resetSprint()}
              aria-label={t("novelcrafterSprintReset")}
              className="p-1.5 rounded-lg border border-(--line) bg-(--surface) text-(--muted) hover:text-(--text)"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          {(goals.sprintStatus === "completed" || goals.sprintSummary.wordsAdded > 0) && (
            <div
              data-testid="sprint-summary"
              className="rounded-lg bg-(--raised) px-2.5 py-1.5 text-xs text-(--muted) flex items-center justify-between tabular-nums"
            >
              <span>
                +{goals.sprintSummary.wordsAdded} {t("novelcrafterWordsUnit")}
              </span>
              <span>{goals.sprintSummary.wpm} WPM</span>
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
