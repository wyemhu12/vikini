"use client";

import React, { useEffect, useState } from "react";
import type {
  NovelcrafterChapter,
  NovelcrafterDevelopmentalCriterion,
  NovelcrafterFeedbackMode,
  StoryBible,
} from "@/lib/features/novelcrafter/types";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { useChapterQuickCheck } from "../hooks/useChapterQuickCheck";
import ChapterQuickCheckDialog, { type QuickCheckDialogTab } from "./ChapterQuickCheckDialog";

export interface NovelcrafterQuickCheckHostProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTab?: QuickCheckDialogTab;
  selectedConversationId: string | null;
  ensureStoryConversation: () => Promise<string | null>;
  activeChapter: NovelcrafterChapter;
  chapters?: readonly NovelcrafterChapter[];
  storyBible: StoryBible;
  selectedModel?: string;
  allowedModelIds?: ReadonlySet<string>;
  getFreshChapterProse?: () => string;
  onSelectChapter?: (chapterId: string) => void;
  isFeedbackDisabled: boolean;
  onReturnToWrite: (opts?: { clearSelection?: boolean; openBeats?: boolean }) => void;
  onRunFeedback: (params: {
    mode: NovelcrafterFeedbackMode;
    criteria?: NovelcrafterDevelopmentalCriterion[];
    customInstruction?: string;
    subLabel: string;
    ignoreSelection?: boolean;
    chapterProseOverride?: string;
  }) => void;
}

/**
 * Always-mounted dialog host outside NovelcrafterViewPanel so Quick Check works reliably
 * from any view tab (write / outline / bible) on both Desktop and Mobile.
 * Does NOT auto-run on dialog open so users can confirm/switch model & scope first.
 */
export default function NovelcrafterQuickCheckHost({
  open,
  onOpenChange,
  initialTab = "results",
  selectedConversationId,
  ensureStoryConversation,
  activeChapter,
  chapters,
  storyBible,
  selectedModel,
  allowedModelIds,
  getFreshChapterProse,
  onSelectChapter,
  isFeedbackDisabled,
  onReturnToWrite,
  onRunFeedback,
}: NovelcrafterQuickCheckHostProps) {
  const { t } = useLanguage();
  const [pendingFeedbackChapterId, setPendingFeedbackChapterId] = useState<string | null>(null);

  const qc = useChapterQuickCheck({
    selectedConversationId,
    ensureStoryConversation,
    activeChapter,
    chapters,
    storyBible,
    selectedModel,
    allowedModelIds,
    getFreshChapterProse,
  });

  // Deferred detailed feedback: wait until the target chapter actually becomes activeChapter
  // (paired with useLayoutEffect in useNovelcrafterStream + chapterId guard in flushPendingChanges).
  useEffect(() => {
    if (!pendingFeedbackChapterId) return;
    if (activeChapter.id !== pendingFeedbackChapterId) return;
    setPendingFeedbackChapterId(null);
    onReturnToWrite({ clearSelection: true });
    onRunFeedback({
      mode: "developmental",
      subLabel: t("novelcrafterFeedbackDevelopmental"),
      ignoreSelection: true,
      chapterProseOverride: activeChapter.content,
    });
  }, [
    activeChapter.content,
    activeChapter.id,
    onReturnToWrite,
    onRunFeedback,
    pendingFeedbackChapterId,
    t,
  ]);

  const handleRunDetailedFeedback = (targetChapterId?: string) => {
    if (isFeedbackDisabled) return;
    onOpenChange(false);
    if (targetChapterId && targetChapterId !== activeChapter.id && onSelectChapter) {
      setPendingFeedbackChapterId(targetChapterId);
      onReturnToWrite({ clearSelection: true });
      onSelectChapter(targetChapterId);
      return;
    }
    onReturnToWrite({ clearSelection: true });
    onRunFeedback({
      mode: "developmental",
      subLabel: t("novelcrafterFeedbackDevelopmental"),
      ignoreSelection: true,
      chapterProseOverride: getFreshChapterProse?.() ?? activeChapter.content,
    });
  };

  const handleJumpToChapter = (chapterId: string) => {
    onOpenChange(false);
    onReturnToWrite({ clearSelection: true });
    onSelectChapter?.(chapterId);
  };

  const effectiveChapters = chapters && chapters.length > 0 ? chapters : [activeChapter];

  return (
    <ChapterQuickCheckDialog
      open={open}
      onOpenChange={onOpenChange}
      initialTab={initialTab}
      chapterTitle={activeChapter.title}
      canRun={qc.canRun}
      isLoading={qc.isLoading}
      result={qc.result}
      isRestoredFromHistory={qc.isRestoredFromHistory}
      error={qc.error}
      onRerun={() => void qc.runQuickCheck()}
      onRunDetailedFeedback={handleRunDetailedFeedback}
      isFeedbackDisabled={isFeedbackDisabled}
      totalChapters={effectiveChapters.length}
      masterSelectedModel={selectedModel ?? "gemini-4-hydrogen"}
      allowedModelIds={allowedModelIds}
      modelSelection={qc.modelSelection}
      onChangeModelSelection={qc.setModelSelection}
      resolvedModel={qc.resolvedModel}
      scope={qc.scope}
      onChangeScope={qc.setScope}
      rangeStart={qc.rangeStart}
      rangeEnd={qc.rangeEnd}
      onChangeRangeStart={qc.setRangeStart}
      onChangeRangeEnd={qc.setRangeEnd}
      scopePlan={qc.scopePlan}
      batchEntries={qc.batchEntries}
      inspectedChapterId={qc.inspectedChapterId}
      onInspectChapter={qc.setInspectedChapterId}
      progress={qc.progress}
      onStop={qc.stopQuickCheck}
      onJumpToChapter={handleJumpToChapter}
    />
  );
}
