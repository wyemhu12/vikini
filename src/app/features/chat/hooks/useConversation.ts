// /app/features/chat/hooks/useConversation.ts
"use client";

import useSWR from "swr";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Conversation } from "@/lib/features/chat/conversations";
import {
  convertConversationToFrontend,
  mergeConversations,
  normalizeConv,
  patchConversationListItem,
  type ConversationResponse,
  type CreateConversationOptions,
  type FrontendConversation,
  type FrontendMessage,
} from "@/lib/features/chat/conversationListHelpers";
import { useProjectStore } from "@/lib/store/projectStore";
import { logger } from "@/lib/utils/logger";
import { useLanguage } from "./useLanguage";
import { useConversationMutations } from "./useConversationMutations";

export type { FrontendConversation, FrontendMessage };

export class ConversationFetchError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ConversationFetchError";
    this.status = status;
  }
}

const fetcher = async (url: string): Promise<ConversationResponse> => {
  const res = await fetch(url);
  let json: {
    success?: boolean;
    error?: { message?: string };
    data?: ConversationResponse;
  } | null = null;
  try {
    json = (await res.json()) as {
      success?: boolean;
      error?: { message?: string };
      data?: ConversationResponse;
    };
  } catch {
    json = null;
  }

  if (!res.ok || json?.success === false) {
    throw new ConversationFetchError(json?.error?.message || "Failed to fetch", res.status);
  }
  return (json?.data || json || {}) as ConversationResponse;
};

interface UseConversationReturn {
  conversations: FrontendConversation[];
  personalConversations: FrontendConversation[];
  getProjectConversations: (projectId: string) => FrontendConversation[];
  activeId: string | null;
  setActiveId: (id: string | null) => void;
  messages: FrontendMessage[];
  setMessages: (messages: FrontendMessage[]) => void;
  loadingMessages: boolean;
  isLoadingConversations: boolean;
  loadConversation: (id: string) => Promise<void>;
  createConversation: (options?: CreateConversationOptions) => Promise<FrontendConversation | null>;
  renameConversation: (id: string, title: string) => Promise<boolean>;
  deleteConversation: (id: string) => Promise<boolean>;
  upsertConversation: (conv: FrontendConversation) => void;
  patchConversationTitle: (id: string, title: string) => void;
  bumpConversationActivity: (id: string, ts?: number) => void;
  mutateConversations: () => Promise<unknown>;
  setConversationModel: (id: string, model: string) => Promise<void>;
  patchConversationModel: (id: string, model: string) => void;
  patchConversationGem: (
    id: string,
    gem: { name: string; icon: string | null; color: string | null } | null
  ) => void;
  patchConversationPersona: (
    id: string,
    persona: { name: string; icon: string | null; color: string | null } | null
  ) => void;
  selectedConversationId: string | null;
  setSelectedConversationId: (id: string | null) => void;
  creatingConversation: boolean;
  refreshConversations: () => Promise<void>;
  renameConversationOptimistic: (id: string, title: string) => void;
  renameConversationFinal: (id: string, title: string) => void;
  deleteAllConversations: () => Promise<void>;
}

export function useConversation(enabled: boolean = true): UseConversationReturn {
  const [conversations, setConversations] = useState<FrontendConversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<FrontendMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [creatingConversation, setCreatingConversation] = useState(false);
  const [conversationsSynced, setConversationsSynced] = useState(false);
  const { t } = useLanguage();
  const currentProjectId = useProjectStore((s) => s.currentProjectId);
  const lastDeletedProject = useProjectStore((s) => s.lastDeletedProject ?? null);

  // Tombstone set to block deleted conversations from being re-added on SWR refresh.
  const deletedIdsRef = useRef<Set<string>>(new Set());
  const handledDeletedProjectNonceRef = useRef<number>(0);
  const conversationsRef = useRef<FrontendConversation[]>(conversations);
  const activeIdRef = useRef<string | null>(activeId);
  conversationsRef.current = conversations;
  activeIdRef.current = activeId;

  const { data, error, mutate } = useSWR<ConversationResponse>(
    enabled ? "/api/conversations" : null,
    fetcher,
    {
      dedupingInterval: 3000,
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      shouldRetryOnError: (err: unknown) =>
        !(err instanceof ConversationFetchError && (err.status === 401 || err.status === 403)),
    }
  );

  useEffect(() => {
    if (data === undefined) return;
    if (data.conversations) {
      const remote = Array.isArray(data.conversations) ? data.conversations : [];
      const remoteFiltered = remote
        .filter((c) => c?.id && !deletedIdsRef.current.has(c.id))
        .map((c) => convertConversationToFrontend(c as Conversation));

      setConversations((prev) =>
        mergeConversations(Array.isArray(prev) ? prev : [], remoteFiltered, deletedIdsRef.current)
      );
    }
    setConversationsSynced(true);
  }, [data]);

  useEffect(() => {
    if (error) setConversationsSynced(true);
  }, [error]);

  // Evict and tombstone all conversations belonging to a cascade-deleted project (D10-F06).
  useEffect(() => {
    if (!lastDeletedProject) return;
    if (handledDeletedProjectNonceRef.current === lastDeletedProject.nonce) return;
    handledDeletedProjectNonceRef.current = lastDeletedProject.nonce;

    const deletedProjectId = lastDeletedProject.id;
    const currentList = Array.isArray(conversationsRef.current) ? conversationsRef.current : [];
    const evictedIds = new Set<string>();
    for (const conv of currentList) {
      if (conv.projectId === deletedProjectId && conv.id) {
        evictedIds.add(conv.id);
        deletedIdsRef.current.add(conv.id);
      }
    }

    setConversations((prev) => {
      const safePrev = Array.isArray(prev) ? prev : [];
      for (const conv of safePrev) {
        if (conv.projectId === deletedProjectId && conv.id) {
          deletedIdsRef.current.add(conv.id);
        }
      }
      return safePrev.filter((conv) => conv.projectId !== deletedProjectId);
    });

    const currentActiveId = activeIdRef.current;
    if (currentActiveId && evictedIds.has(currentActiveId)) {
      setActiveId(null);
      setMessages([]);
    }

    void Promise.resolve(mutate()).catch((err: unknown) => {
      logger.warn("Background conversation revalidation failed after project delete:", err);
    });
  }, [lastDeletedProject, mutate]);

  const upsertConversation = useCallback((conv: FrontendConversation) => {
    if (!conv?.id) return;
    deletedIdsRef.current.delete(conv.id);

    const now = Date.now();
    const normalized = normalizeConv({
      ...conv,
      createdAt: conv.createdAt ?? now,
      updatedAt: conv.updatedAt ?? now,
    });
    if (!normalized) return;

    setConversations((prev) => {
      const safePrev = Array.isArray(prev) ? prev : [];
      return mergeConversations([normalized, ...safePrev], safePrev, deletedIdsRef.current);
    });
  }, []);

  const patchConversationTitle = useCallback((id: string, title: string) => {
    if (!id || !title?.trim()) return;
    setConversations((prev) => patchConversationListItem(prev, id, { title: title.trim() }));
  }, []);

  const patchConversationModel = useCallback((id: string, model: string) => {
    if (!id || !model) return;
    setConversations((prev) => patchConversationListItem(prev, id, { model }));
  }, []);

  const patchConversationGem = useCallback(
    (id: string, gem: { name: string; icon: string | null; color: string | null } | null) => {
      if (!id) return;
      setConversations((prev) => patchConversationListItem(prev, id, { gem }));
    },
    []
  );

  const patchConversationPersona = useCallback(
    (id: string, persona: { name: string; icon: string | null; color: string | null } | null) => {
      if (!id) return;
      setConversations((prev) => patchConversationListItem(prev, id, { persona }));
    },
    []
  );

  const bumpConversationActivity = useCallback((id: string, ts: number = Date.now()) => {
    if (!id) return;
    setConversations((prev) => patchConversationListItem(prev, id, {}, ts));
  }, []);

  const mutations = useConversationMutations({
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
  });

  const refreshConversations = useCallback(async () => {
    await mutate();
  }, [mutate]);

  const renameConversationOptimistic = useCallback(
    (id: string, title: string) => patchConversationTitle(id, title),
    [patchConversationTitle]
  );

  const renameConversationFinal = useCallback(
    (id: string, title: string) => {
      patchConversationTitle(id, title);
      void mutate();
    },
    [mutate, patchConversationTitle]
  );

  const personalConversations = useMemo(
    () => conversations.filter((c) => !c.projectId),
    [conversations]
  );
  const getProjectConversations = useCallback(
    (projectId: string) => conversations.filter((c) => c.projectId === projectId),
    [conversations]
  );

  return {
    conversations,
    personalConversations,
    getProjectConversations,
    activeId,
    setActiveId,
    messages,
    setMessages,
    loadingMessages,
    isLoadingConversations: !conversationsSynced,
    ...mutations,
    upsertConversation,
    patchConversationTitle,
    bumpConversationActivity,
    mutateConversations: mutate,
    patchConversationModel,
    patchConversationGem,
    patchConversationPersona,
    selectedConversationId: activeId,
    setSelectedConversationId: setActiveId,
    creatingConversation,
    refreshConversations,
    renameConversationOptimistic,
    renameConversationFinal,
  };
}
