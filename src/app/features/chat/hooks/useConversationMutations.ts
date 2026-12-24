"use client";

import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import type { Conversation } from "@/lib/features/chat/conversations";
import {
  convertConversationToFrontend,
  type CreateConversationOptions,
  type FrontendConversation,
  type FrontendMessage,
} from "@/lib/features/chat/conversationListHelpers";
import { logger } from "@/lib/utils/logger";
import { toast } from "@/lib/store/toastStore";
import type { TranslationKey } from "@/lib/utils/translations";

export interface UseConversationMutationsParams {
  conversations: FrontendConversation[];
  activeId: string | null;
  creatingConversation: boolean;
  currentProjectId: string | null;
  deletedIdsRef: MutableRefObject<Set<string>>;
  setConversations: Dispatch<SetStateAction<FrontendConversation[]>>;
  setActiveId: Dispatch<SetStateAction<string | null>>;
  setMessages: Dispatch<SetStateAction<FrontendMessage[]>>;
  setLoadingMessages: Dispatch<SetStateAction<boolean>>;
  setCreatingConversation: Dispatch<SetStateAction<boolean>>;
  upsertConversation: (conv: FrontendConversation) => void;
  patchConversationTitle: (id: string, title: string) => void;
  patchConversationModel: (id: string, model: string) => void;
  mutate: () => Promise<unknown>;
  t: (key: TranslationKey) => string;
}

export function useConversationMutations({
  conversations,
  activeId,
  creatingConversation,
  currentProjectId,
  deletedIdsRef,
  setConversations,
  setActiveId,
  setMessages,
  setLoadingMessages,
  setCreatingConversation,
  upsertConversation,
  patchConversationTitle,
  patchConversationModel,
  mutate,
  t,
}: UseConversationMutationsParams) {
  const loadConversation = useCallback(
    async (id: string) => {
      if (!id) return;
      setLoadingMessages(true);
      try {
        const res = await fetch(`/api/conversations?id=${encodeURIComponent(id)}`);
        if (!res.ok) throw new Error("Failed to load conversation messages");
        const json = await res.json();
        const loaded = json.data?.messages || json.messages;

        setActiveId(id);
        setMessages((Array.isArray(loaded) ? loaded : []) as FrontendMessage[]);
      } catch (err: unknown) {
        logger.error("loadConversation error:", err);
        toast.error(t("loadMessagesFailed"));
      } finally {
        setLoadingMessages(false);
      }
    },
    [setActiveId, setLoadingMessages, setMessages, t]
  );

  const createConversation = useCallback(
    async (options: CreateConversationOptions = {}): Promise<FrontendConversation | null> => {
      if (creatingConversation) return null;

      const title = typeof options === "string" ? options : options.title;
      const model = typeof options === "string" ? undefined : options.model;
      const projectId =
        typeof options === "string"
          ? currentProjectId
          : "projectId" in options
            ? (options.projectId ?? null)
            : currentProjectId;

      setCreatingConversation(true);
      try {
        const res = await fetch("/api/conversations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: title || "New Chat", model, projectId }),
        });

        if (!res.ok) throw new Error("Failed to create conversation");
        const json = await res.json();
        const conversationData = json.data?.conversation || json.conversation;
        const backendConv = conversationData as Conversation | undefined;
        if (!backendConv?.id) return null;

        const conv = convertConversationToFrontend(backendConv);
        const shouldActivate =
          typeof options === "string" ? true : options.onBeforeActivate?.(conv.id) !== false;
        upsertConversation(conv);
        if (shouldActivate) {
          setActiveId(conv.id);
          setMessages([]);
        }

        await mutate();
        return conv;
      } catch (err: unknown) {
        logger.error("createConversation error:", err);
        toast.error(t("createChatFailed"));
        return null;
      } finally {
        setCreatingConversation(false);
      }
    },
    [
      creatingConversation,
      currentProjectId,
      mutate,
      setActiveId,
      setCreatingConversation,
      setMessages,
      t,
      upsertConversation,
    ]
  );

  const renameConversation = useCallback(
    async (id: string, title: string): Promise<boolean> => {
      if (!id || !title?.trim()) return false;
      try {
        const res = await fetch("/api/conversations", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, title }),
        });
        if (!res.ok) throw new Error("Failed to rename conversation");
        const json = await res.json();
        const conversationData = json.data?.conversation || json.conversation;
        const updated = convertConversationToFrontend(conversationData as Conversation);

        patchConversationTitle(id, updated.title || title);
        await mutate();
        toast.success(t("renameChatSuccess"));
        return true;
      } catch (err: unknown) {
        logger.error("renameConversation error:", err);
        toast.error(t("renameChatFailed"));
        await mutate();
        return false;
      }
    },
    [mutate, patchConversationTitle, t]
  );

  const setConversationModel = useCallback(
    async (id: string, model: string) => {
      if (!id || !model) return;
      try {
        const res = await fetch("/api/conversations", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, model }),
        });
        if (!res.ok) throw new Error("Failed to set conversation model");
        const json = await res.json();
        const conversationData = json.data?.conversation || json.conversation;
        const updated = convertConversationToFrontend(conversationData as Conversation);

        patchConversationModel(id, updated.model || model);
        await mutate();
      } catch (err: unknown) {
        logger.error("setConversationModel error:", err);
        throw err;
      }
    },
    [mutate, patchConversationModel]
  );

  const deleteConversationRequest = useCallback(async (id: string): Promise<boolean> => {
    try {
      const res = await fetch("/api/conversations", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return true;
    } catch (err: unknown) {
      logger.error("deleteConversation error:", err);
      return false;
    }
  }, []);

  const deleteConversation = useCallback(
    async (id: string): Promise<boolean> => {
      if (!id) return false;
      const ok = await deleteConversationRequest(id);
      if (!ok) {
        toast.error(t("deleteChatFailed2"));
        return false;
      }

      deletedIdsRef.current.add(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));

      if (activeId === id) {
        setActiveId(null);
        setMessages([]);
      }

      toast.success(t("deleteChatSuccess"));
      void mutate().catch((err: unknown) => {
        logger.warn("Background conversation list revalidation failed after delete:", err);
      });
      return true;
    },
    [
      activeId,
      deleteConversationRequest,
      deletedIdsRef,
      mutate,
      setActiveId,
      setConversations,
      setMessages,
      t,
    ]
  );

  const deleteAllConversations = useCallback(async () => {
    const ids = (Array.isArray(conversations) ? conversations : [])
      .map((c) => c?.id)
      .filter((id): id is string => Boolean(id));

    if (ids.length === 0) return;

    const results = await Promise.all(
      ids.map(async (id) => ({ id, ok: await deleteConversationRequest(id) }))
    );
    const deletedIds = new Set(results.filter((r) => r.ok).map((r) => r.id));
    const failedCount = results.length - deletedIds.size;

    if (deletedIds.size > 0) {
      for (const id of deletedIds) {
        deletedIdsRef.current.add(id);
      }
      setConversations((prev) => prev.filter((c) => !deletedIds.has(c.id)));
      if (activeId && deletedIds.has(activeId)) {
        setActiveId(null);
        setMessages([]);
      }
    }

    if (failedCount > 0) {
      toast.error(t("deleteChatFailed2"));
    } else {
      toast.success(t("deleteChatSuccess"));
    }

    await mutate();
  }, [
    activeId,
    conversations,
    deleteConversationRequest,
    deletedIdsRef,
    mutate,
    setActiveId,
    setConversations,
    setMessages,
    t,
  ]);

  return {
    loadConversation,
    createConversation,
    renameConversation,
    setConversationModel,
    deleteConversation,
    deleteAllConversations,
  };
}
