"use client";

import React, { useEffect } from "react";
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
  storyBible: StoryBible;
  isFeedbackDisabled: boolean;
  onReturnToWrite: () => void;
  onRunFeedback: (params: {
    mode: NovelcrafterFeedbackMode;
    criteria?: NovelcrafterDevelopmentalCriterion[];
    customInstruction?: string;
    subLabel: string;
  }) => void;
}

/**
 * Always-mounted dialog host outside NovelcrafterViewPanel so Quick Check works reliably
 * from any view tab (write / outline / bible) on both Desktop and Mobile.
 */
export default function NovelcrafterQuickCheckHost({
  open,
  onOpenChange,
  initialTab = "results",
  selectedConversationId,
  ensureStoryConversation,
  activeChapter,
  storyBible,
  isFeedbackDisabled,
  onReturnToWrite,
  onRunFeedback,
}: NovelcrafterQuickCheckHostProps) {
  const { t } = useLanguage();
  const { canRun, isLoading, result, error, runQuickCheck } = useChapterQuickCheck({
    selectedConversationId,
    ensureStoryConversation,
    activeChapter,
    storyBible,
  });

  useEffect(() => {
    if (open && initialTab === "results" && canRun && !isLoading && !result && !error) {
      void runQuickCheck();
    }
  }, [canRun, error, initialTab, isLoading, open, result, runQuickCheck]);

  const handleRunDetailedFeedback = () => {
    if (isFeedbackDisabled) return;
    onOpenChange(false);
    onReturnToWrite();
    onRunFeedback({
      mode: "developmental",
      subLabel: t("novelcrafterFeedbackDevelopmental"),
    });
  };

  return (
    <ChapterQuickCheckDialog
      open={open}
      onOpenChange={onOpenChange}
      initialTab={initialTab}
      chapterTitle={activeChapter.title}
      canRun={canRun}
      isLoading={isLoading}
      result={result}
      error={error}
      onRerun={() => void runQuickCheck()}
      onRunDetailedFeedback={handleRunDetailedFeedback}
      isFeedbackDisabled={isFeedbackDisabled}
    />
  );
}
