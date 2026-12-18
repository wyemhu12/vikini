// /app/features/novelcrafter/components/ChapterToolbarUtilityGroup.tsx
"use client";

import React from "react";
import { Clock, ListChecks, Maximize2, Minimize2, Search } from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { cn } from "@/lib/utils/cn";
import type { ChapterToolbarUtilityControls } from "./ChapterAiToolbar";
import ChapterFormatMenu from "./ChapterFormatMenu";
import ManuscriptTypographyMenu from "./ManuscriptTypographyMenu";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";
import WritingGoalSprintPopover from "./WritingGoalSprintPopover";
import { SmartDictationButton } from "../../live/components/SmartDictationButton";

interface ChapterToolbarUtilityGroupProps {
  utilityControls: ChapterToolbarUtilityControls;
  isStreaming: boolean;
  focusRingClass: string;
}

export default function ChapterToolbarUtilityGroup({
  utilityControls,
  isStreaming,
  focusRingClass,
}: ChapterToolbarUtilityGroupProps) {
  const { t } = useLanguage();

  return (
    <>
      <ChapterFormatMenu
        activeFormats={utilityControls.activeFormats}
        onApplyFormat={utilityControls.onApplyFormat}
        onInsertBeat={utilityControls.onInsertBeat}
        disabled={isStreaming}
        compact
      />
      <ManuscriptTypographyMenu
        typography={utilityControls.typography}
        onChangeTypography={utilityControls.onChangeTypography}
      />
      <NovelcrafterActionTooltip content={t("ncTipToggleBeats")} side="bottom">
        <button
          type="button"
          aria-pressed={utilityControls.beatsOpen}
          aria-label={t("novelcrafterChapterScenesLabel")}
          onClick={utilityControls.onToggleBeats}
          className={cn(
            "inline-flex items-center gap-1 p-1.5 rounded-lg border text-xs transition-colors",
            focusRingClass,
            utilityControls.beatsOpen
              ? "bg-(--accent)/15 border-(--accent) text-(--accent)"
              : "bg-(--surface) border-(--line) text-(--muted) hover:text-(--text)"
          )}
        >
          <ListChecks className="w-3.5 h-3.5" />
        </button>
      </NovelcrafterActionTooltip>
      <NovelcrafterActionTooltip content={t("ncTipSnapshots")} side="bottom">
        <button
          type="button"
          aria-label={t("novelcrafterSnapshotsBtn")}
          onClick={utilityControls.onOpenSnapshotsModal}
          className={cn(
            "inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-xs bg-(--surface) border-(--line) text-(--muted) hover:text-(--text) transition-colors",
            focusRingClass
          )}
        >
          <Clock className="w-3.5 h-3.5" />
          {utilityControls.snapshotsCount > 0 && (
            <span className="tabular-nums font-medium">{utilityControls.snapshotsCount}</span>
          )}
        </button>
      </NovelcrafterActionTooltip>
      <NovelcrafterActionTooltip content={`${t("ncTipFindReplace")} (Ctrl+F)`} side="bottom">
        <button
          type="button"
          aria-pressed={utilityControls.findReplaceOpen}
          aria-label={t("novelcrafterFindReplaceBtn")}
          onClick={utilityControls.onToggleFindReplace}
          data-testid="desktop-find-replace-trigger"
          className={cn(
            "inline-flex items-center gap-1 p-1.5 rounded-lg border text-xs transition-colors",
            focusRingClass,
            utilityControls.findReplaceOpen
              ? "bg-(--accent)/15 border-(--accent) text-(--accent)"
              : "bg-(--surface) border-(--line) text-(--muted) hover:text-(--text)"
          )}
        >
          <Search className="w-3.5 h-3.5" />
        </button>
      </NovelcrafterActionTooltip>
      <WritingGoalSprintPopover
        storyId={utilityControls.storyId}
        chapterId={utilityControls.chapterId}
        goals={utilityControls.goals}
        compact
      />
      <NovelcrafterActionTooltip content={`${t("ncTipFocusMode")} (Ctrl+Shift+F)`} side="bottom">
        <button
          type="button"
          aria-pressed={utilityControls.focusMode}
          aria-label={t("novelcrafterFocusModeToggle")}
          onClick={utilityControls.onToggleFocusMode}
          data-testid="desktop-focus-mode-trigger"
          className={cn(
            "inline-flex items-center gap-1 p-1.5 rounded-lg border text-xs transition-colors",
            focusRingClass,
            utilityControls.focusMode
              ? "bg-(--accent)/15 border-(--accent) text-(--accent)"
              : "bg-(--surface) border-(--line) text-(--muted) hover:text-(--text)"
          )}
        >
          {utilityControls.focusMode ? (
            <Minimize2 className="w-3.5 h-3.5" />
          ) : (
            <Maximize2 className="w-3.5 h-3.5" />
          )}
        </button>
      </NovelcrafterActionTooltip>
      {utilityControls.dictationControls && (
        <SmartDictationButton
          testId="nc-desktop-dictation-trigger"
          disabled={isStreaming || utilityControls.dictationControls.disabled}
          onStart={utilityControls.dictationControls.onStart}
          onInterimTranscript={utilityControls.dictationControls.onInterim}
          onFinalTranscript={utilityControls.dictationControls.onFinal}
        />
      )}
    </>
  );
}
