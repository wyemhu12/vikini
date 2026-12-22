// /app/features/novelcrafter/components/NovelcrafterMobileAiSheet.tsx
"use client";

import React, { useState } from "react";
import { Gauge, Lightbulb, MessageSquareQuote, PenTool, Sparkles } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type { CatalogItemSummary } from "@/lib/features/novelcrafter/aiInheritanceTable";
import type { CrossChapterSummaryItem } from "@/lib/features/novelcrafter/streamSchemas";
import type { EditorSelectionRange } from "@/lib/features/novelcrafter/tiptapPosMap";
import type {
  NovelcrafterBrainstormCategory,
  NovelcrafterChapter,
  NovelcrafterDevelopmentalCriterion,
  NovelcrafterFeedbackMode,
  NovelcrafterRoutingConfig,
  NovelcrafterToneShift,
  NovelcrafterWriteMode,
} from "@/lib/features/novelcrafter/types";
import { cn } from "@/lib/utils/cn";
import type { TriggerNovelcrafterStreamParams } from "../utils/novelcrafterStreamTypes";
import ChapterAiToolMenus, { type ActiveChapterToolMenu } from "./ChapterAiToolMenus";
import NovelcrafterAiComposer from "./NovelcrafterAiComposer";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";

export interface NovelcrafterMobileAiSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isStreaming: boolean;
  selection: EditorSelectionRange | null;
  selectedModel: string;
  allowedModelIds?: ReadonlySet<string>;
  routing: NovelcrafterRoutingConfig;
  gems: readonly CatalogItemSummary[];
  personas: readonly CatalogItemSummary[];
  openFeedbackCount: number;
  chapters?: readonly NovelcrafterChapter[];
  onSelectChapter?: (chapterId: string) => void;
  onTriggerStream: (params: TriggerNovelcrafterStreamParams) => Promise<void>;
  onStopStream: () => void;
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
  onToggleFeedbackGutter: () => void;
  onOpenQuickCheck?: () => void;
  onOpenAiSettings?: () => void;
}

export default function NovelcrafterMobileAiSheet({
  open,
  onOpenChange,
  isStreaming,
  selection,
  selectedModel,
  allowedModelIds,
  routing,
  gems,
  personas,
  openFeedbackCount,
  chapters,
  onSelectChapter,
  onTriggerStream,
  onStopStream,
  onRunFirstDraft,
  onRunWrite,
  onRunFeedback,
  onRunBrainstorm,
  onToggleFeedbackGutter,
  onOpenQuickCheck,
  onOpenAiSettings,
}: NovelcrafterMobileAiSheetProps) {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<Exclude<ActiveChapterToolMenu, null>>("write");

  const closeAfter = (fn: () => void) => {
    fn();
    onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        size="full"
        className="p-0 flex flex-col bg-(--surface) overflow-hidden"
      >
        <SheetHeader className="pl-4 pr-12 pt-2 pb-2 border-b border-(--line) text-left shrink-0">
          <SheetTitle className="text-sm font-semibold">
            {t("novelcrafterMobileAiSheetTitle")}
          </SheetTitle>
          <SheetDescription className="text-xs text-(--muted)">
            {t("novelcrafterMobileAiSheetDesc")}
          </SheetDescription>

          <div className="flex flex-wrap items-center gap-1.5 pt-2">
            <button
              type="button"
              disabled={isStreaming}
              onClick={() => closeAfter(onRunFirstDraft)}
              className="inline-flex items-center gap-1.5 rounded-full bg-(--accent) px-3 py-1 text-xs font-semibold text-(--on-accent) disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t("novelcrafterDraftChapterBtn")}</span>
            </button>
            <NovelcrafterHelpButton topicId="draft_chapter" side="bottom" align="start" />

            <button
              type="button"
              onClick={() => closeAfter(onToggleFeedbackGutter)}
              className="inline-flex items-center gap-1 rounded-full border border-(--line) bg-(--raised) px-2.5 py-1 text-xs font-medium text-(--text)"
            >
              <MessageSquareQuote className="w-3.5 h-3.5 text-(--accent)" />
              <span>
                {t("novelcrafterFeedbackPanelBtn").replace("{count}", String(openFeedbackCount))}
              </span>
            </button>

            {onOpenQuickCheck && (
              <button
                type="button"
                onClick={() => closeAfter(onOpenQuickCheck)}
                className="inline-flex items-center gap-1 rounded-full border border-(--line) bg-(--raised) px-2.5 py-1 text-xs font-medium text-(--text)"
              >
                <Gauge className="w-3.5 h-3.5 text-(--accent)" />
                <span>{t("novelcrafterQuickCheckBtn")}</span>
              </button>
            )}
          </div>

          <div
            role="tablist"
            aria-label={t("novelcrafterMobileAiSheetTitle")}
            className="flex gap-1 pt-2"
          >
            {(
              [
                { id: "write", label: t("novelcrafterSlotWrite"), Icon: PenTool },
                { id: "feedback", label: t("novelcrafterSlotFeedback"), Icon: MessageSquareQuote },
                { id: "brainstorm", label: t("novelcrafterSlotBrainstorm"), Icon: Lightbulb },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={activeTab === id}
                onClick={() => setActiveTab(id)}
                className={cn(
                  "flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors",
                  activeTab === id
                    ? "border-(--accent) bg-(--accent)/15 text-(--accent)"
                    : "border-(--line) bg-(--raised) text-(--muted)"
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </SheetHeader>

        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4">
          <ChapterAiToolMenus
            activeMenu={activeTab}
            isStreaming={isStreaming}
            chapters={chapters}
            onSelectChapter={
              onSelectChapter
                ? (chapterId) => closeAfter(() => onSelectChapter(chapterId))
                : undefined
            }
            onRunWrite={(p) => closeAfter(() => onRunWrite(p))}
            onRunFeedback={(p) => closeAfter(() => onRunFeedback(p))}
            onRunBrainstorm={(c, l, topic) => closeAfter(() => onRunBrainstorm(c, l, topic))}
          />
        </div>

        <div className="shrink-0 border-t border-(--line) bg-(--bg) p-3 pb-[calc(0.75rem+var(--sab,0px))]">
          <NovelcrafterAiComposer
            isStreaming={isStreaming}
            hasActiveSelection={Boolean(selection?.text.trim())}
            selectedText={selection?.text}
            selectionRange={
              selection
                ? { from: selection.pmFrom, to: selection.pmTo, text: selection.text }
                : null
            }
            selectedModel={selectedModel}
            allowedModelIds={allowedModelIds}
            routing={routing}
            gems={gems}
            personas={personas}
            onTriggerStream={(params) => {
              onOpenChange(false);
              return onTriggerStream(params);
            }}
            onStopStream={onStopStream}
            onOpenAiSettings={onOpenAiSettings ? () => closeAfter(onOpenAiSettings) : undefined}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}
