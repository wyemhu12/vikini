// /app/features/chat/components/hooks/useChatModals.ts
"use client";

import { useState, useCallback, useRef, type Dispatch, type SetStateAction } from "react";
import { toast } from "@/lib/store/toastStore";
import { confirm } from "@/lib/store/confirmStore";
import { logger } from "@/lib/utils/logger";
import { useLanguage } from "../../hooks/useLanguage";
import type { FrontendConversation, FrontendMessage } from "../../hooks/useConversation";

// ============================================
// Type Definitions
// ============================================

export interface UseChatModalsReturn {
  // Upgrade Modal
  showUpgradeModal: boolean;
  restrictedModel: string | null;
  openUpgradeModal: (modelName: string) => void;
  closeUpgradeModal: () => void;

  // Delete Conversation (imperative confirm)
  openDeleteModal: (id: string) => void;

  // Rename Modal
  showRenameModal: boolean;
  renameConversationId: string | null;
  renameValue: string;
  setRenameValue: (value: string) => void;
  openRenameModal: (id: string, currentTitle: string) => void;
  closeRenameModal: () => void;
  confirmRename: () => Promise<void>;

  // Delete Message Modal
  showDeleteMessageModal: boolean;
  messageToDelete: string | null;
  openDeleteMessageModal: (messageId: string) => void;
  closeDeleteMessageModal: () => void;
  confirmDeleteMessage: () => Promise<void>;
}

interface UseChatModalsOptions {
  conversations: FrontendConversation[];
  selectedConversationId: string | null;
  setSelectedConversationIdAndUrl?: (id: string | null) => void;
  deleteConversation: (id: string) => Promise<boolean>;
  renameConversation: (id: string, title: string) => Promise<boolean>;
  renameConversationOptimistic: (id: string, title: string) => void;
  refreshConversations: () => Promise<void>;
  resetChatUI: () => void;
  messages?: FrontendMessage[];
  setMessages: Dispatch<SetStateAction<FrontendMessage[]>>;
}

// ============================================
// Hook Implementation
// ============================================

export function useChatModals({
  conversations,
  selectedConversationId,
  setSelectedConversationIdAndUrl,
  deleteConversation,
  renameConversation,
  renameConversationOptimistic,
  refreshConversations,
  resetChatUI,
  messages = [],
  setMessages,
}: UseChatModalsOptions): UseChatModalsReturn {
  const { t } = useLanguage();
  const messagesRef = useRef(messages);
  const selectedConversationIdRef = useRef(selectedConversationId);
  messagesRef.current = messages;
  selectedConversationIdRef.current = selectedConversationId;
  // ============================================
  // Upgrade Modal State
  // ============================================
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [restrictedModel, setRestrictedModel] = useState<string | null>(null);

  const openUpgradeModal = useCallback((modelName: string) => {
    setRestrictedModel(modelName);
    setShowUpgradeModal(true);
  }, []);

  const closeUpgradeModal = useCallback(() => {
    setShowUpgradeModal(false);
  }, []);

  // ============================================
  // Delete Conversation (imperative confirm)
  // ============================================
  const openDeleteModal = useCallback(
    async (id: string) => {
      await confirm({
        title: t("modalDeleteTitle"),
        description: t("modalDeleteConfirm"),
        variant: "danger",
        confirmLabel: t("modalDeleteButton"),
        cancelLabel: t("cancel"),
        loadingLabel: t("deletingConversation"),
        onConfirm: async () => {
          try {
            const deleted = await deleteConversation(id);
            if (deleted) {
              if (id === selectedConversationId) {
                resetChatUI();
                setSelectedConversationIdAndUrl?.(null);
              }
              void Promise.resolve(refreshConversations()).catch((err: unknown) => {
                logger.warn("Failed to refresh conversations after delete:", err);
              });
            }
          } catch (error) {
            logger.error("Failed to delete conversation:", error);
            toast.error(t("error"));
            throw error;
          }
        },
      });
    },
    [
      deleteConversation,
      refreshConversations,
      resetChatUI,
      selectedConversationId,
      setSelectedConversationIdAndUrl,
      t,
    ]
  );

  // ============================================
  // Rename Modal State
  // ============================================
  const [showRenameModal, setShowRenameModal] = useState(false);
  const [renameConversationId, setRenameConversationId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");

  const openRenameModal = useCallback(
    (id: string, currentTitle: string) => {
      const current = (conversations || []).find((c) => c?.id === id);
      setRenameConversationId(id);
      setRenameValue(current?.title || currentTitle || "");
      setShowRenameModal(true);
    },
    [conversations]
  );

  const closeRenameModal = useCallback(() => {
    setShowRenameModal(false);
    setRenameConversationId(null);
    setRenameValue("");
  }, []);

  const confirmRename = useCallback(async () => {
    const nextTitle = renameValue.trim();
    if (!renameConversationId || !nextTitle) return;
    const prevTitle = (conversations || []).find((c) => c?.id === renameConversationId)?.title;
    try {
      renameConversationOptimistic(renameConversationId, nextTitle);
      const ok = await renameConversation(renameConversationId, nextTitle);
      if (!ok && prevTitle !== undefined) {
        renameConversationOptimistic(renameConversationId, prevTitle);
      }
    } catch (error) {
      if (prevTitle !== undefined) {
        renameConversationOptimistic(renameConversationId, prevTitle);
      }
      logger.error("Failed to rename:", error);
      toast.error(t("error"));
    } finally {
      setShowRenameModal(false);
      setRenameConversationId(null);
      setRenameValue("");
    }
  }, [
    conversations,
    renameConversationId,
    renameValue,
    renameConversation,
    renameConversationOptimistic,
    t,
  ]);

  // ============================================
  // Delete Message Modal State
  // ============================================
  const [showDeleteMessageModal, setShowDeleteMessageModal] = useState(false);
  const [messageToDelete, setMessageToDelete] = useState<string | null>(null);

  const openDeleteMessageModal = useCallback((messageId: string) => {
    setMessageToDelete(messageId);
    setShowDeleteMessageModal(true);
  }, []);

  const closeDeleteMessageModal = useCallback(() => {
    setShowDeleteMessageModal(false);
    setMessageToDelete(null);
  }, []);

  const confirmDeleteMessage = useCallback(async () => {
    if (!messageToDelete) return;
    const targetId = messageToDelete;
    const targetConvId = selectedConversationIdRef.current;
    const removedIdx = messagesRef.current.findIndex((m) => m.id === targetId);
    const removedMsg = removedIdx >= 0 ? messagesRef.current[removedIdx] : null;
    try {
      setMessages((prev) => prev.filter((m) => m.id !== targetId));
      const res = await fetch(`/api/messages/${targetId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete message");
      toast.success(t("success"));
    } catch (e) {
      if (removedMsg && selectedConversationIdRef.current === targetConvId) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === removedMsg.id)) return prev;
          const next = [...prev];
          next.splice(Math.min(Math.max(removedIdx, 0), next.length), 0, removedMsg);
          return next;
        });
      }
      logger.error("Delete message error:", e);
      toast.error(t("error"));
    } finally {
      setShowDeleteMessageModal(false);
      setMessageToDelete(null);
    }
  }, [messageToDelete, t, setMessages]);

  // ============================================
  // Return
  // ============================================
  return {
    // Upgrade Modal
    showUpgradeModal,
    restrictedModel,
    openUpgradeModal,
    closeUpgradeModal,

    // Delete Conversation (imperative)
    openDeleteModal,

    // Rename Modal
    showRenameModal,
    renameConversationId,
    renameValue,
    setRenameValue,
    openRenameModal,
    closeRenameModal,
    confirmRename,

    // Delete Message Modal
    showDeleteMessageModal,
    messageToDelete,
    openDeleteMessageModal,
    closeDeleteMessageModal,
    confirmDeleteMessage,
  };
}
