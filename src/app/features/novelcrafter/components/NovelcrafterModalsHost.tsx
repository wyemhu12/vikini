// /app/features/novelcrafter/components/NovelcrafterModalsHost.tsx
"use client";

import React, { useState } from "react";
import dynamic from "next/dynamic";
import type { ImportedManuscriptChapter } from "@/lib/features/novelcrafter/manuscriptImporter";
import type { TrashItemSummary } from "@/lib/features/novelcrafter/trashSchemas";
import type { NovelcrafterChapter, StoryBible } from "@/lib/features/novelcrafter/types";
import type { ConflictResolutionPromptState } from "../utils/storyConflictActions";
import type { DestructiveSavePromptState } from "../utils/storyRecoveryHelpers";
import ConflictResolutionModal from "./ConflictResolutionModal";
import DestructiveSaveConfirmModal from "./DestructiveSaveConfirmModal";
import type { ManuscriptImportMode } from "./ManuscriptImportModal";
import type { ManuscriptExportOptions } from "./NovelcrafterTopBarMenu";
import type { NovelcrafterQuickCheckHostProps } from "./NovelcrafterQuickCheckHost";

const NovelcrafterQuickCheckHost = dynamic(() => import("./NovelcrafterQuickCheckHost"), {
  ssr: false,
});
const ManuscriptExportModal = dynamic(() => import("./ManuscriptExportModal"), {
  ssr: false,
});
const ManuscriptImportModal = dynamic(() => import("./ManuscriptImportModal"), {
  ssr: false,
});
const NovelcrafterTrashModal = dynamic(() => import("./NovelcrafterTrashModal"), {
  ssr: false,
});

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
  // Sticky hasOpened latches avoid eager modal chunk downloads while preserving close animations
  // and post-close state such as NovelcrafterQuickCheckHost's pendingFeedbackChapterId (D4-F03).
  const [quickCheckMounted, setQuickCheckMounted] = useState(quickCheckOpen);
  const [exportMounted, setExportMounted] = useState(exportModalOpen);
  const [importMounted, setImportMounted] = useState(importModalOpen);
  const [trashMounted, setTrashMounted] = useState(trashModalOpen);

  if (quickCheckOpen && !quickCheckMounted) setQuickCheckMounted(true);
  if (exportModalOpen && !exportMounted) setExportMounted(true);
  if (importModalOpen && !importMounted) setImportMounted(true);
  if (trashModalOpen && !trashMounted) setTrashMounted(true);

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

      {quickCheckMounted && (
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
      )}

      {exportMounted && onCloseExportModal && onExportManuscript && (
        <ManuscriptExportModal
          isOpen={exportModalOpen}
          onClose={onCloseExportModal}
          storyTitle={storyTitle}
          chapters={chapters ?? [activeChapter]}
          onExport={onExportManuscript}
        />
      )}

      {importMounted && onCloseImportModal && onConfirmImportManuscript && (
        <ManuscriptImportModal
          isOpen={importModalOpen}
          onClose={onCloseImportModal}
          onConfirmImport={onConfirmImportManuscript}
        />
      )}

      {trashMounted &&
        onTrashModalOpenChange &&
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
