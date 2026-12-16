// /app/features/novelcrafter/components/NovelcrafterModalsHost.tsx
"use client";

import React from "react";
import type { NovelcrafterChapter, StoryBible } from "@/lib/features/novelcrafter/types";
import type { ConflictResolutionPromptState } from "../utils/storyConflictActions";
import type { DestructiveSavePromptState } from "../utils/storyRecoveryHelpers";
import ConflictResolutionModal from "./ConflictResolutionModal";
import DestructiveSaveConfirmModal from "./DestructiveSaveConfirmModal";
import NovelcrafterQuickCheckHost, {
  type NovelcrafterQuickCheckHostProps,
} from "./NovelcrafterQuickCheckHost";

interface NovelcrafterModalsHostProps {
  destructivePrompt: DestructiveSavePromptState | null;
  onConfirmDestructiveSave: () => void;
  onReloadAfterDestructiveRejection: () => void;
  conflictPrompt: ConflictResolutionPromptState | null;
  isResolvingConflict: boolean;
  onConflictKeepLocal: () => void;
  onConflictSnapshotThenLoadServer: () => void;
  onConflictLoadServer: () => void;
  quickCheckOpen: boolean;
  onQuickCheckOpenChange: (open: boolean) => void;
  selectedConversationId: string | null;
  ensureStoryConversation: () => Promise<string | null>;
  activeChapter: NovelcrafterChapter;
  storyBible: StoryBible;
  isFeedbackDisabled: boolean;
  onReturnToWrite: () => void;
  onRunFeedback: NovelcrafterQuickCheckHostProps["onRunFeedback"];
}

export default function NovelcrafterModalsHost({
  destructivePrompt,
  onConfirmDestructiveSave,
  onReloadAfterDestructiveRejection,
  conflictPrompt,
  isResolvingConflict,
  onConflictKeepLocal,
  onConflictSnapshotThenLoadServer,
  onConflictLoadServer,
  quickCheckOpen,
  onQuickCheckOpenChange,
  selectedConversationId,
  ensureStoryConversation,
  activeChapter,
  storyBible,
  isFeedbackDisabled,
  onReturnToWrite,
  onRunFeedback,
}: NovelcrafterModalsHostProps) {
  return (
    <>
      <DestructiveSaveConfirmModal
        prompt={destructivePrompt}
        onConfirmOverwrite={onConfirmDestructiveSave}
        onReloadSafe={onReloadAfterDestructiveRejection}
      />

      <ConflictResolutionModal
        prompt={conflictPrompt}
        isResolving={isResolvingConflict}
        onKeepLocal={onConflictKeepLocal}
        onSnapshotThenLoadServer={onConflictSnapshotThenLoadServer}
        onLoadServer={onConflictLoadServer}
      />

      <NovelcrafterQuickCheckHost
        open={quickCheckOpen}
        onOpenChange={onQuickCheckOpenChange}
        selectedConversationId={selectedConversationId}
        ensureStoryConversation={ensureStoryConversation}
        activeChapter={activeChapter}
        storyBible={storyBible}
        isFeedbackDisabled={isFeedbackDisabled}
        onReturnToWrite={onReturnToWrite}
        onRunFeedback={onRunFeedback}
      />
    </>
  );
}
