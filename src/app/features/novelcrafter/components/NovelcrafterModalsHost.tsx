// /app/features/novelcrafter/components/NovelcrafterModalsHost.tsx
"use client";

import React from "react";
import type { ImportedManuscriptChapter } from "@/lib/features/novelcrafter/manuscriptImporter";
import type { TrashItemSummary } from "@/lib/features/novelcrafter/trashSchemas";
import type { NovelcrafterChapter, StoryBible } from "@/lib/features/novelcrafter/types";
import type { ConflictResolutionPromptState } from "../utils/storyConflictActions";
import type { DestructiveSavePromptState } from "../utils/storyRecoveryHelpers";
import ConflictResolutionModal from "./ConflictResolutionModal";
import DestructiveSaveConfirmModal from "./DestructiveSaveConfirmModal";
import ManuscriptExportModal from "./ManuscriptExportModal";
import ManuscriptImportModal, { type ManuscriptImportMode } from "./ManuscriptImportModal";
import type { ManuscriptExportOptions } from "./NovelcrafterTopBarMenu";
import NovelcrafterQuickCheckHost, {
  type NovelcrafterQuickCheckHostProps,
} from "./NovelcrafterQuickCheckHost";
import NovelcrafterTrashModal from "./NovelcrafterTrashModal";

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
  chapters?: readonly NovelcrafterChapter[];
  storyBible: StoryBible;
  selectedModel?: string;
  allowedModelIds?: ReadonlySet<string>;
  getFreshChapterProse?: () => string;
  onSelectChapter?: (chapterId: string) => void;
  isFeedbackDisabled: boolean;
  onReturnToWrite: (opts?: { clearSelection?: boolean; openBeats?: boolean }) => void;
  onRunFeedback: NovelcrafterQuickCheckHostProps["onRunFeedback"];
  exportModalOpen?: boolean;
  onCloseExportModal?: () => void;
  storyTitle?: string;
  onExportManuscript?: (options: ManuscriptExportOptions) => Promise<void> | void;
  importModalOpen?: boolean;
  onCloseImportModal?: () => void;
  onConfirmImportManuscript?: (payload: {
    mode: ManuscriptImportMode;
    storyTitle: string;
    chapters: ImportedManuscriptChapter[];
  }) => Promise<void> | void;
  trashModalOpen?: boolean;
  onTrashModalOpenChange?: (open: boolean) => void;
  trashItems?: readonly TrashItemSummary[];
  trashLoading?: boolean;
  trashError?: string | null;
  trashBusyItemId?: string | null;
  trashIsEmptying?: boolean;
  onRetryTrash?: () => void;
  onRestoreTrashItem?: (trashItemId: string) => void;
  onDeleteTrashItem?: (trashItemId: string) => void;
  onEmptyTrash?: () => void;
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
  chapters,
  storyBible,
  selectedModel,
  allowedModelIds,
  getFreshChapterProse,
  onSelectChapter,
  isFeedbackDisabled,
  onReturnToWrite,
  onRunFeedback,
  exportModalOpen = false,
  onCloseExportModal,
  storyTitle = "",
  onExportManuscript,
  importModalOpen = false,
  onCloseImportModal,
  onConfirmImportManuscript,
  trashModalOpen = false,
  onTrashModalOpenChange,
  trashItems = [],
  trashLoading = false,
  trashError = null,
  trashBusyItemId = null,
  trashIsEmptying = false,
  onRetryTrash,
  onRestoreTrashItem,
  onDeleteTrashItem,
  onEmptyTrash,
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
        chapters={chapters}
        storyBible={storyBible}
        selectedModel={selectedModel}
        allowedModelIds={allowedModelIds}
        getFreshChapterProse={getFreshChapterProse}
        onSelectChapter={onSelectChapter}
        isFeedbackDisabled={isFeedbackDisabled}
        onReturnToWrite={onReturnToWrite}
        onRunFeedback={onRunFeedback}
      />

      {onCloseExportModal && onExportManuscript && (
        <ManuscriptExportModal
          isOpen={exportModalOpen}
          onClose={onCloseExportModal}
          storyTitle={storyTitle}
          chapters={chapters ?? [activeChapter]}
          onExport={onExportManuscript}
        />
      )}

      {onCloseImportModal && onConfirmImportManuscript && (
        <ManuscriptImportModal
          isOpen={importModalOpen}
          onClose={onCloseImportModal}
          onConfirmImport={onConfirmImportManuscript}
        />
      )}

      {onTrashModalOpenChange &&
        onRetryTrash &&
        onRestoreTrashItem &&
        onDeleteTrashItem &&
        onEmptyTrash && (
          <NovelcrafterTrashModal
            open={trashModalOpen}
            onOpenChange={onTrashModalOpenChange}
            items={trashItems}
            loading={trashLoading}
            error={trashError}
            busyItemId={trashBusyItemId}
            isEmptying={trashIsEmptying}
            onRetry={onRetryTrash}
            onRestore={onRestoreTrashItem}
            onPermanentDelete={onDeleteTrashItem}
            onEmptyTrash={onEmptyTrash}
          />
        )}
    </>
  );
}
