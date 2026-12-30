// /app/features/novelcrafter/components/NovelcrafterMobileUtilityBar.tsx
"use client";

import React from "react";
import { Clock, ListChecks, Maximize2, Search } from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type { ManuscriptTypography } from "@/lib/features/novelcrafter/manuscriptTypography";
import type { ManuscriptFormat } from "@/lib/features/novelcrafter/tiptapMarkdown";
import { cn } from "@/lib/utils/cn";
import type { ActiveManuscriptFormats } from "../hooks/useTiptapManuscriptEditor";
import type { useWritingGoalsAndSprint } from "../hooks/useWritingGoalsAndSprint";
import ChapterFormatMenu from "./ChapterFormatMenu";
import ManuscriptTypographyMenu from "./ManuscriptTypographyMenu";
import WritingGoalSprintPopover from "./WritingGoalSprintPopover";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";
import { SmartDictationButton } from "../../live/components/SmartDictationButton";

export interface NovelcrafterMobileUtilityBarProps {
  storyId: string;
  chapterId: string;
  activeFormats: ActiveManuscriptFormats;
  onApplyFormat: (fmt: ManuscriptFormat) => void;
  onInsertBeat: () => void;
  typography: ManuscriptTypography;
  onChangeTypography: (patch: Partial<ManuscriptTypography>) => void;
  beatsOpen: boolean;
  onToggleBeats: () => void;
  snapshotsCount: number;
  onOpenSnapshotsModal: () => void;
  findReplaceOpen: boolean;
  onToggleFindReplace: () => void;
  goals: ReturnType<typeof useWritingGoalsAndSprint>;
  focusMode: boolean;
  onToggleFocusMode: () => void;
  disabled?: boolean;
  dictationControls?: {
    disabled?: boolean;
    onStart: () => void;
    onInterim: (text: string) => void;
    onFinal: (text: string) => void;
  };
}

export default function NovelcrafterMobileUtilityBar({
  storyId,
  chapterId,
  activeFormats,
  onApplyFormat,
  onInsertBeat,
  typography,
  onChangeTypography,
  beatsOpen,
  onToggleBeats,
  snapshotsCount,
  onOpenSnapshotsModal,
  findReplaceOpen,
  onToggleFindReplace,
  goals,
  focusMode,
  onToggleFocusMode,
  disabled = false,
  dictationControls,
}: NovelcrafterMobileUtilityBarProps) {
  const { t } = useLanguage();

  const btnCls = (active = false) =>
    cn(
      "touch-target-44 inline-flex min-h-9 items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium shrink-0 transition-[background-color,color,border-color,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
      active
        ? "border-(--accent) bg-(--accent)/15 text-(--accent)"
        : "border-(--line) bg-(--raised) text-(--muted) hover:text-(--text)"
    );

  return (
    <div
      role="toolbar"
      aria-label={t("novelcrafterMobileUtilityBarAria")}
      data-testid="novelcrafter-mobile-utility-bar"
      className="md:hidden shrink-0 min-h-12 px-2.5 py-1.5 pr-6 flex items-center gap-2 bg-(--surface) border-b border-(--line) overflow-x-auto [scrollbar-width:none] [mask-image:linear-gradient(to_right,black_calc(100%-24px),transparent)]"
    >
      <ChapterFormatMenu
        activeFormats={activeFormats}
        onApplyFormat={onApplyFormat}
        onInsertBeat={onInsertBeat}
        disabled={disabled}
        compact
      />

      <ManuscriptTypographyMenu typography={typography} onChangeTypography={onChangeTypography} />

      <NovelcrafterActionTooltip content={t("ncTipToggleBeats")} side="bottom">
        <button
          type="button"
          aria-pressed={beatsOpen}
          aria-label={t("novelcrafterChapterScenesLabel")}
          onClick={onToggleBeats}
          className={btnCls(beatsOpen)}
        >
          <ListChecks className="w-3.5 h-3.5" />
        </button>
      </NovelcrafterActionTooltip>

      <NovelcrafterActionTooltip content={t("ncTipSnapshots")} side="bottom">
        <button
          type="button"
          aria-label={t("novelcrafterSnapshotsBtn")}
          onClick={onOpenSnapshotsModal}
          className={btnCls(false)}
        >
          <Clock className="w-3.5 h-3.5" />
          {snapshotsCount > 0 && <span className="tabular-nums">{snapshotsCount}</span>}
        </button>
      </NovelcrafterActionTooltip>

      <NovelcrafterActionTooltip content={t("ncTipFindReplace")} side="bottom">
        <button
          type="button"
          aria-pressed={findReplaceOpen}
          aria-label={t("novelcrafterFindReplaceBtn")}
          onClick={onToggleFindReplace}
          className={btnCls(findReplaceOpen)}
        >
          <Search className="w-3.5 h-3.5" />
        </button>
      </NovelcrafterActionTooltip>

      <WritingGoalSprintPopover storyId={storyId} chapterId={chapterId} goals={goals} compact />

      <NovelcrafterActionTooltip content={t("ncTipFocusMode")} side="bottom">
        <button
          type="button"
          aria-pressed={focusMode}
          aria-label={t("novelcrafterFocusModeToggle")}
          onClick={onToggleFocusMode}
          className={btnCls(focusMode)}
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </NovelcrafterActionTooltip>
      {dictationControls && (
        <SmartDictationButton
          testId="nc-mobile-dictation-trigger"
          disabled={disabled || dictationControls.disabled}
          onStart={dictationControls.onStart}
          onInterimTranscript={dictationControls.onInterim}
          onFinalTranscript={dictationControls.onFinal}
        />
      )}
      <NovelcrafterHelpButton topicId="focus_mode" side="bottom" align="end" />
    </div>
  );
}
