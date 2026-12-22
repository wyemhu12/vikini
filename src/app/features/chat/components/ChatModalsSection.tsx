"use client";

// Chat modals section — extracted from ChatApp.tsx
// Contains Rename, Delete Message, Project Settings, and Image Edit modals

import React, { lazy, Suspense, useId } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ProjectSettingsModal } from "@/components/features/projects/ProjectSettingsModal";
import { useLanguage } from "../hooks/useLanguage";

const EditImagePromptModal = lazy(() => import("@/app/components/EditImagePromptModal"));

interface ChatModalsSectionProps {
  // Rename Modal
  showRenameModal: boolean;
  closeRenameModal: () => void;
  renameValue: string;
  setRenameValue: (v: string) => void;
  confirmRename: () => void;

  // Delete Message Modal
  showDeleteMessageModal: boolean;
  closeDeleteMessageModal: () => void;
  confirmDeleteMessage: () => void;

  // Image Edit Modal
  showEditImageModal: boolean;
  closeEditImageModal: () => void;
  editingImagePrompt: string;
  confirmImageEdit: (prompt: string) => void;

  // Project Settings Modal
  selectedProjectId: string | null;
  showProjectSettingsModal: boolean;
  closeProjectSettingsModal: () => void;
  onCreateProjectChat: (projectId: string) => Promise<void>;
  onSelectChat: (chatId: string) => void;
}

export default function ChatModalsSection({
  showRenameModal,
  closeRenameModal,
  renameValue,
  setRenameValue,
  confirmRename,
  showDeleteMessageModal,
  closeDeleteMessageModal,
  confirmDeleteMessage,
  showEditImageModal,
  closeEditImageModal,
  editingImagePrompt,
  confirmImageEdit,
  selectedProjectId,
  showProjectSettingsModal,
  closeProjectSettingsModal,
  onCreateProjectChat,
  onSelectChat,
}: ChatModalsSectionProps) {
  const { t } = useLanguage();
  const renameHintId = useId();
  const isRenameEmpty = !renameValue.trim();

  return (
    <>
      <Suspense fallback={null}>
        <EditImagePromptModal
          isOpen={showEditImageModal}
          onClose={closeEditImageModal}
          initialPrompt={editingImagePrompt}
          onConfirm={confirmImageEdit}
        />
      </Suspense>

      {/* Rename Modal */}
      <Dialog open={showRenameModal} onOpenChange={(open) => !open && closeRenameModal()}>
        <DialogContent className="max-w-md" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{t("renameChat")}</DialogTitle>
          </DialogHeader>
          <Input
            type="text"
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !isRenameEmpty) confirmRename();
            }}
            autoFocus
            className="h-11"
            placeholder={t("renameChat")}
          />
          {isRenameEmpty && (
            <p id={renameHintId} className="text-xs text-(--muted)">
              {t("renameChatHintRequired")}
            </p>
          )}
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" onClick={closeRenameModal}>
              {t("cancel")}
            </Button>
            <Button
              type="button"
              onClick={confirmRename}
              disabled={isRenameEmpty}
              aria-describedby={isRenameEmpty ? renameHintId : undefined}
            >
              {t("rename")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Message Modal */}
      <Dialog
        open={showDeleteMessageModal}
        onOpenChange={(open) => !open && closeDeleteMessageModal()}
      >
        <DialogContent className="max-w-md border-(--danger)/30 ring-(--danger)/20 shadow-[0_0_40px_-10px_color-mix(in_srgb,var(--danger)_25%,transparent)]">
          <DialogHeader>
            <DialogTitle>{t("modalDeleteTitle")}</DialogTitle>
            <DialogDescription className="pt-1">{t("modalDeleteConfirm")}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={closeDeleteMessageModal}>
              {t("cancel")}
            </Button>
            <Button variant="destructive" onClick={confirmDeleteMessage}>
              {t("modalDeleteButton")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Project Settings Modal */}
      {selectedProjectId && (
        <ProjectSettingsModal
          projectId={selectedProjectId}
          isOpen={showProjectSettingsModal}
          onClose={closeProjectSettingsModal}
          onNewChat={onCreateProjectChat}
          onSelectChat={onSelectChat}
        />
      )}
    </>
  );
}
