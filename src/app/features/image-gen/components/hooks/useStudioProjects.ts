"use client";

import { useCallback, useMemo, useState } from "react";
import { confirm } from "@/lib/store/confirmStore";
import type { TranslationKey } from "@/lib/utils/translations";
import type {
  CreateConversationOptions,
  FrontendConversation,
} from "@/lib/features/chat/conversationListHelpers";

interface UseStudioProjectsParams {
  conversations: FrontendConversation[];
  createConversation: (options?: CreateConversationOptions) => Promise<FrontendConversation | null>;
  renameConversation: (id: string, title: string) => Promise<unknown>;
  deleteConversation: (id: string) => Promise<unknown>;
  setSelectedConversationId: (id: string | null) => void;
  t: (key: TranslationKey) => string;
}

export function useStudioProjects({
  conversations,
  createConversation,
  renameConversation,
  deleteConversation,
  setSelectedConversationId,
  t,
}: UseStudioProjectsParams) {
  const studioProjects = useMemo(
    () =>
      (conversations || []).filter((c: FrontendConversation) => c.model === "vikini-image-studio"),
    [conversations]
  );

  const [showRenameModal, setShowRenameModal] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");

  const handleCreateProject = useCallback(async () => {
    const newProj = await createConversation({
      title: t("studioNewProject"),
      model: "vikini-image-studio",
    });
    if (newProj) setSelectedConversationId(newProj.id);
    return newProj;
  }, [createConversation, t, setSelectedConversationId]);

  const handleRename = useCallback(
    (id: string) => {
      const current = studioProjects.find((p: FrontendConversation) => p.id === id);
      setRenameValue(current?.title || "");
      setShowRenameModal(id);
    },
    [studioProjects]
  );

  const confirmRename = useCallback(async () => {
    if (!showRenameModal || !renameValue.trim()) return;
    void renameConversation(showRenameModal, renameValue.trim());
    setShowRenameModal(null);
    setRenameValue("");
  }, [showRenameModal, renameValue, renameConversation]);

  const handleDeleteProject = useCallback(
    async (id: string) => {
      await confirm({
        title: t("studioDeleteProjectTitle") || "Delete this project?",
        description:
          t("studioDeleteProjectDesc") ||
          "All generated images in this project will be permanently deleted.",
        variant: "danger",
        confirmLabel: t("modalDeleteButton") || "Delete",
        cancelLabel: t("cancel") || "Cancel",
        loadingLabel: t("deletingConversation"),
        onConfirm: async () => {
          await deleteConversation(id);
        },
      });
    },
    [t, deleteConversation]
  );

  return {
    studioProjects,
    showRenameModal,
    setShowRenameModal,
    renameValue,
    setRenameValue,
    handleCreateProject,
    handleRename,
    confirmRename,
    handleDeleteProject,
  };
}
