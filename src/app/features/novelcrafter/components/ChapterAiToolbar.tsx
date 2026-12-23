// /app/features/novelcrafter/components/ChapterAiToolbar.tsx
"use client";

import React from "react";
import {
  ChevronDown,
  Gauge,
  Lightbulb,
  Loader2,
  MessageSquareQuote,
  PenTool,
  Sparkles,
  Square,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { useNovelcrafterStreamStore } from "@/lib/features/novelcrafter/novelcrafterStreamStore";
import { cn } from "@/lib/utils/cn";
import type { CrossChapterSummaryItem } from "@/lib/features/novelcrafter/streamSchemas";
import {
  NOVELCRAFTER_WRITE_LENGTH_OPTIONS,
  type NovelcrafterBrainstormCategory,
  type NovelcrafterChapter,
  type NovelcrafterDevelopmentalCriterion,
  type NovelcrafterFeedbackMode,
  type NovelcrafterToneShift,
  type NovelcrafterWriteMode,
} from "@/lib/features/novelcrafter/types";
import type { TranslationKey } from "@/lib/utils/translations";
import type { ManuscriptTypography } from "@/lib/features/novelcrafter/manuscriptTypography";
import type { ManuscriptFormat } from "@/lib/features/novelcrafter/tiptapMarkdown";
import type { ActiveManuscriptFormats } from "../hooks/useTiptapManuscriptEditor";
import type { useWritingGoalsAndSprint } from "../hooks/useWritingGoalsAndSprint";
import ChapterAiToolMenus, { type ActiveChapterToolMenu } from "./ChapterAiToolMenus";
import type { BatchSummarizeProgress } from "../hooks/useBatchChapterSummarizer";
import ChapterToolbarUtilityGroup from "./ChapterToolbarUtilityGroup";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";
import PromptSourceTooltip from "./PromptSourceTooltip";

export const TONE_LABELS: Record<NovelcrafterToneShift, TranslationKey> = {
  ominous: "novelcrafterToneOminous",
  whimsical: "novelcrafterToneWhimsical",
  fast_paced: "novelcrafterToneFastPaced",
  intimate: "novelcrafterToneIntimate",
  melancholic: "novelcrafterToneMelancholic",
  suspenseful: "novelcrafterToneSuspenseful",
  humorous: "novelcrafterToneHumorous",
  epic: "novelcrafterToneEpic",
};

export const FEEDBACK_MODE_LABELS: Record<
  NovelcrafterFeedbackMode,
  { title: TranslationKey; desc: TranslationKey }
> = {
  developmental: {
    title: "novelcrafterFeedbackDevelopmental",
    desc: "novelcrafterFeedbackDevelopmentalDesc",
  },
  line_editing: {
    title: "novelcrafterFeedbackLine",
    desc: "novelcrafterFeedbackLineDesc",
  },
  dialogue: {
    title: "novelcrafterFeedbackDialogue",
    desc: "novelcrafterFeedbackDialogueDesc",
  },
  copy_editing: {
    title: "novelcrafterFeedbackCopy",
    desc: "novelcrafterFeedbackCopyDesc",
  },
  beta_read: {
    title: "novelcrafterFeedbackBetaRead",
    desc: "novelcrafterFeedbackBetaReadDesc",
  },
  cross_chapter: {
    title: "novelcrafterFeedbackCrossChapter",
    desc: "novelcrafterFeedbackCrossChapterDesc",
  },
  custom: {
    title: "novelcrafterFeedbackCustom",
    desc: "novelcrafterFeedbackCustomPlaceholder",
  },
};

export const DEV_CRITERIA_LABELS: Record<NovelcrafterDevelopmentalCriterion, TranslationKey> = {
  pacing: "novelcrafterFeedbackCritPacing",
  consistency: "novelcrafterFeedbackCritConsistency",
  believability: "novelcrafterFeedbackCritBelievability",
  clarity: "novelcrafterFeedbackCritClarity",
  originality: "novelcrafterFeedbackCritOriginality",
};

export const BRAINSTORM_LABELS: Record<NovelcrafterBrainstormCategory, TranslationKey> = {
  plot_twists: "novelcrafterBrainstormTwists",
  character_names: "novelcrafterBrainstormNames",
  world_objects: "novelcrafterBrainstormWorld",
  dialogue: "novelcrafterBrainstormDialogue",
  scene_ideas: "novelcrafterBrainstormScenes",
  characters: "novelcrafterBrainstormCharacters",
  settings: "novelcrafterBrainstormSettings",
  magic_systems: "novelcrafterBrainstormMagic",
  conflicts: "novelcrafterBrainstormConflicts",
  titles: "novelcrafterBrainstormTitles",
};

export const LENGTH_PRESETS = NOVELCRAFTER_WRITE_LENGTH_OPTIONS;

export interface ChapterToolbarUtilityControls {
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
  dictationControls?: {
    disabled?: boolean;
    onStart: () => void;
    onInterim: (text: string) => void;
    onFinal: (text: string) => void;
  };
}

export interface ChapterAiToolbarProps {
  activeMenu: ActiveChapterToolMenu;
  onSelectMenu: (menu: ActiveChapterToolMenu) => void;
  isStreaming: boolean;
  onStopStream: () => void;
  selectedCharCount: number;
  openFeedbackCount: number;
  showFeedbackGutter: boolean;
  onToggleFeedbackGutter: () => void;
  onRunFirstDraft: () => void;
  onRunWrite: (params: {
    mode: NovelcrafterWriteMode;
    toneShift?: NovelcrafterToneShift;
    writeLengthWords?: number;
    keyDetails?: string;
    customInstruction?: string;
    subLabel: string;
  }) => void;
  onRunFeedback: (params: {
    mode: NovelcrafterFeedbackMode;
    criteria?: NovelcrafterDevelopmentalCriterion[];
    crossChapterSummaries?: CrossChapterSummaryItem[];
    customInstruction?: string;
    subLabel: string;
    ignoreSelection?: boolean;
    chapterProseOverride?: string;
  }) => void;
  onRunBrainstorm: (
    category: NovelcrafterBrainstormCategory,
    label: string,
    topic?: string
  ) => void;
  chapters?: readonly NovelcrafterChapter[];
  onSelectChapter?: (chapterId: string) => void;
  onBatchSummarizeMissing?: (chapterIds: readonly string[]) => void;
  isBatchSummarizing?: boolean;
  batchSummarizeProgress?: BatchSummarizeProgress | null;
  onStopBatchSummarize?: () => void;
  onOpenQuickCheck?: () => void;
  utilityControls?: ChapterToolbarUtilityControls;
}

type ToolbarMenuKey = "write" | "feedback" | "brainstorm";

const FOCUS_RING = "focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none";

/** Chapter-level AI actions only; selection actions live in the selection bubble (UX cleanup G3). */
export default function ChapterAiToolbar({
  activeMenu,
  onSelectMenu,
  isStreaming,
  onStopStream,
  selectedCharCount,
  openFeedbackCount,
  showFeedbackGutter,
  onToggleFeedbackGutter,
  onRunFirstDraft,
  onRunWrite,
  onRunFeedback,
  onRunBrainstorm,
  chapters,
  onSelectChapter,
  onBatchSummarizeMissing,
  isBatchSummarizing,
  batchSummarizeProgress,
  onStopBatchSummarize,
  onOpenQuickCheck,
  utilityControls,
}: ChapterAiToolbarProps) {
  const { t } = useLanguage();
  const isAnyFeedbackStreaming = useNovelcrafterStreamStore(
    (s) => s.isStreaming && s.streamingMeta?.feature === "feedback"
  );
  const isGutterFeedbackStreaming = useNovelcrafterStreamStore(
    (s) =>
      s.isStreaming &&
      s.streamingMeta?.feature === "feedback" &&
      s.streamingMeta?.feedbackMode !== "cross_chapter"
  );

  const menuButtonCls = (key: ToolbarMenuKey, extra?: string) =>
    cn(
      "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs md:text-13 font-semibold transition-colors disabled:opacity-50 shrink-0 whitespace-nowrap",
      FOCUS_RING,
      activeMenu === key
        ? "bg-(--surface) border-(--accent) text-(--accent)"
        : "bg-(--surface) hover:bg-(--raised) border-(--line) text-(--text)",
      extra
    );

  // One Popover per menu button: Radix toggles on re-click and returns focus to the trigger.
  const withMenu = (
    key: ToolbarMenuKey,
    trigger: React.ReactElement,
    promptCfg?: {
      actionKey: "feedback:developmental" | "brainstorm:plot_twists";
      fallbackTooltip: string;
    }
  ) => {
    const triggerNode = <PopoverTrigger asChild>{trigger}</PopoverTrigger>;
    return (
      <Popover open={activeMenu === key} onOpenChange={(open) => onSelectMenu(open ? key : null)}>
        {promptCfg ? (
          <PromptSourceTooltip
            actionKey={promptCfg.actionKey}
            fallbackTooltip={promptCfg.fallbackTooltip}
            disabled={isStreaming || activeMenu === key}
            side="bottom"
          >
            {triggerNode}
          </PromptSourceTooltip>
        ) : (
          <NovelcrafterActionTooltip
            content={t("ncTipWriteOptions")}
            disabled={isStreaming || activeMenu === key}
            side="bottom"
          >
            {triggerNode}
          </NovelcrafterActionTooltip>
        )}
        <PopoverContent
          align="start"
          sideOffset={8}
          aria-label={t(
            key === "write"
              ? "novelcrafterSlotWrite"
              : key === "feedback"
                ? "novelcrafterSlotFeedback"
                : "novelcrafterSlotBrainstorm"
          )}
          // Keep focus on the trigger: inner items have focus tooltips that would capture Escape.
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="w-[min(720px,calc(100vw-2rem))] max-w-none max-h-[80dvh] overflow-y-auto p-3"
        >
          <ChapterAiToolMenus
            activeMenu={key}
            isStreaming={isStreaming}
            chapters={chapters}
            onSelectChapter={
              onSelectChapter
                ? (chapterId) => {
                    onSelectMenu(null);
                    onSelectChapter(chapterId);
                  }
                : undefined
            }
            onBatchSummarizeMissing={onBatchSummarizeMissing}
            isBatchSummarizing={isBatchSummarizing}
            batchSummarizeProgress={batchSummarizeProgress}
            onStopBatchSummarize={onStopBatchSummarize}
            onRunWrite={onRunWrite}
            onRunFeedback={onRunFeedback}
            onRunBrainstorm={onRunBrainstorm}
          />
        </PopoverContent>
      </Popover>
    );
  };

  const goalRatioPct = utilityControls?.goals.primaryGoalProgress.target
    ? Math.round(utilityControls.goals.primaryGoalProgress.ratio * 100)
    : 0;

  return (
    <div className="shrink-0 border-b border-(--line) bg-(--raised)/60 backdrop-blur-md">
      <div
        data-testid="chapter-ai-toolbar-row"
        className="px-3 md:px-5 py-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5"
      >
        <div
          data-testid="chapter-ai-toolbar-actions"
          className="flex flex-wrap items-center gap-1.5 min-w-0"
        >
          <PromptSourceTooltip
            actionKey="bible:draft"
            actionMode="generate"
            fallbackTooltip={t("ncTipDraftChapter")}
            disabled={isStreaming}
            side="bottom"
          >
            <button
              type="button"
              disabled={isStreaming}
              onClick={onRunFirstDraft}
              className={cn(
                "inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-(--accent) text-(--on-accent) hover:brightness-110 shadow-sm text-xs md:text-13 font-semibold transition-[filter,opacity] disabled:opacity-50 shrink-0 whitespace-nowrap",
                FOCUS_RING
              )}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>{t("novelcrafterDraftChapterBtn")}</span>
            </button>
          </PromptSourceTooltip>
          <NovelcrafterHelpButton topicId="draft_chapter" side="bottom" align="start" />

          <span className="h-4 w-px bg-(--line) mx-0.5 hidden sm:inline-block shrink-0" />

          <div className="inline-flex items-center rounded-full border border-(--line) bg-(--surface) overflow-hidden shrink-0">
            <PromptSourceTooltip
              actionKey="write:auto"
              fallbackTooltip={t("ncTipWriteContinue")}
              disabled={isStreaming}
              side="bottom"
            >
              <button
                type="button"
                disabled={isStreaming}
                onClick={() => onRunWrite({ mode: "auto", subLabel: t("novelcrafterWriteAuto") })}
                className={cn(
                  "inline-flex items-center gap-1.5 pl-3.5 pr-2.5 py-1.5 text-xs md:text-13 font-semibold text-(--text) hover:bg-(--raised) transition-colors disabled:opacity-50 whitespace-nowrap",
                  FOCUS_RING
                )}
              >
                <PenTool className="w-3.5 h-3.5 text-(--accent) shrink-0" />
                <span>{t("novelcrafterSlotWrite")}</span>
              </button>
            </PromptSourceTooltip>
            {withMenu(
              "write",
              <button
                type="button"
                disabled={isStreaming}
                aria-label={t("novelcrafterWriteMenuAria")}
                className={cn(
                  "px-2 py-1.5 border-l transition-colors disabled:opacity-50",
                  FOCUS_RING,
                  activeMenu === "write"
                    ? "border-(--accent) text-(--accent)"
                    : "border-(--line) text-(--muted) hover:text-(--text) hover:bg-(--raised)"
                )}
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {withMenu(
            "feedback",
            <button
              type="button"
              disabled={isStreaming}
              aria-busy={isAnyFeedbackStreaming || undefined}
              className={menuButtonCls("feedback")}
            >
              {isAnyFeedbackStreaming ? (
                <Loader2
                  aria-hidden="true"
                  className="w-3.5 h-3.5 shrink-0 text-(--accent) animate-spin motion-reduce:animate-none"
                />
              ) : (
                <MessageSquareQuote className="w-3.5 h-3.5 shrink-0 text-(--accent)" />
              )}
              <span>{t("novelcrafterSlotFeedback")}</span>
            </button>,
            { actionKey: "feedback:developmental", fallbackTooltip: t("ncTipFeedbackMenu") }
          )}

          {onOpenQuickCheck && (
            <NovelcrafterActionTooltip content={t("ncTipQuickCheck")} side="bottom">
              <button
                type="button"
                onClick={onOpenQuickCheck}
                className={cn(
                  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs md:text-13 font-semibold transition-colors shrink-0 whitespace-nowrap bg-(--surface) hover:bg-(--raised) border-(--line) text-(--text)",
                  FOCUS_RING
                )}
              >
                <Gauge aria-hidden="true" className="w-3.5 h-3.5 shrink-0 text-(--accent)" />
                <span>{t("novelcrafterQuickCheckBtn")}</span>
              </button>
            </NovelcrafterActionTooltip>
          )}

          {withMenu(
            "brainstorm",
            <button type="button" disabled={isStreaming} className={menuButtonCls("brainstorm")}>
              <Lightbulb className="w-3.5 h-3.5 shrink-0 text-(--accent)" />
              <span>{t("novelcrafterSlotBrainstorm")}</span>
            </button>,
            { actionKey: "brainstorm:plot_twists", fallbackTooltip: t("ncTipBrainstormMenu") }
          )}
        </div>

        <div
          data-testid="chapter-ai-toolbar-utilities"
          className="flex flex-wrap items-center gap-1.5 max-w-full"
        >
          {utilityControls && (
            <ChapterToolbarUtilityGroup
              utilityControls={utilityControls}
              isStreaming={isStreaming}
              focusRingClass={FOCUS_RING}
            />
          )}

          {selectedCharCount > 0 && (
            <span className="hidden 2xl:inline-block text-xs px-2 py-1 rounded-full border border-(--accent)/30 text-(--accent) font-medium whitespace-nowrap">
              {t("novelcrafterSelectedChars").replace("{count}", String(selectedCharCount))}
            </span>
          )}

          <NovelcrafterActionTooltip content={t("ncTipToggleFeedbackGutter")} side="bottom">
            <button
              type="button"
              aria-pressed={showFeedbackGutter}
              aria-busy={isGutterFeedbackStreaming || undefined}
              onClick={onToggleFeedbackGutter}
              className={cn(
                "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-xs font-semibold transition-colors whitespace-nowrap",
                FOCUS_RING,
                isGutterFeedbackStreaming
                  ? "bg-(--surface) border-(--accent) text-(--accent)"
                  : showFeedbackGutter || openFeedbackCount > 0
                    ? "bg-(--surface) border-(--accent)/60 text-(--accent)"
                    : "bg-(--raised) border-(--line) text-(--muted) hover:text-(--text)"
              )}
            >
              {isGutterFeedbackStreaming ? (
                <Loader2
                  aria-hidden="true"
                  className="w-3.5 h-3.5 shrink-0 animate-spin motion-reduce:animate-none"
                />
              ) : (
                <MessageSquareQuote className="w-3.5 h-3.5" />
              )}
              <span>
                {t(
                  isGutterFeedbackStreaming
                    ? "novelcrafterFeedbackRunningBtn"
                    : "novelcrafterFeedbackPanelBtn"
                ).replace("{count}", String(openFeedbackCount))}
              </span>
            </button>
          </NovelcrafterActionTooltip>

          {isStreaming && (
            <NovelcrafterActionTooltip content={t("ncTipStopStream")} side="bottom">
              <button
                type="button"
                onClick={onStopStream}
                className={cn(
                  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-(--danger) text-(--danger-foreground) hover:bg-(--danger-hover) text-xs font-semibold transition-colors whitespace-nowrap",
                  FOCUS_RING
                )}
              >
                <Square className="w-3.5 h-3.5" />
                <span>{t("stopBtn")}</span>
              </button>
            </NovelcrafterActionTooltip>
          )}
        </div>
      </div>
      {utilityControls && utilityControls.goals.primaryGoalProgress.target > 0 && (
        <progress
          aria-label={t("novelcrafterGoalProgressLabel")}
          max={100}
          value={goalRatioPct}
          className="block w-full h-0.5 [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:bg-(--accent) [&::-moz-progress-bar]:bg-(--accent)"
        />
      )}
    </div>
  );
}
