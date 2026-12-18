"use client";

import { useCallback, useEffect, useRef } from "react";
import { logger } from "@/lib/utils/logger";
import {
  countContextOnlyMessages,
  findMessageIndex,
  normalizeFrontendMessages,
  type ChatFrontendMessage,
} from "@/lib/features/chat/streamProtocol";
import { toast } from "@/lib/store/toastStore";
import type { UseChatMessageActionsParams } from "./chatStreamHookTypes";

export type { UseChatMessageActionsParams };

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function useChatMessageActions(params: UseChatMessageActionsParams) {
  const {
    selectedConversationId,
    isStreaming,
    messagesRef,
    activeConvIdRef,
    prevConversationIdRef,
    loadAbortRef,
    isUnmountedRef,
    tRef,
    setSelectedConversationId,
    createConversation,
    setMessages,
    setContextMessagesCount,
    setInput,
    setLoadingMessages,
    setRegenerating,
    abortMessageLoad,
    cancelStream,
    coreSend,
    waitForPartialMessageSaved,
  } = params;

  const navEpochRef = useRef(0);
  const prevSelectedPropRef = useRef<string | null>(selectedConversationId);

  const fetchConversationMessages = useCallback(
    async (id: string) => {
      loadAbortRef.current?.abort();
      const controller = new AbortController();
      loadAbortRef.current = controller;

      setLoadingMessages(true);
      try {
        const res = await fetch(`/api/conversations?id=${encodeURIComponent(id)}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error("Failed to load conversation");
        const json = await res.json();
        if (isUnmountedRef.current || controller.signal.aborted || activeConvIdRef.current !== id) {
          return;
        }
        const data = json.data || json;
        setContextMessagesCount(countContextOnlyMessages(data?.messages));
        setMessages(normalizeFrontendMessages(data?.messages));
      } catch (e: unknown) {
        const errName = e instanceof Error ? e.name : (e as { name?: string } | null)?.name;
        if (errName === "AbortError" || controller.signal.aborted) {
          return;
        }
        if (isUnmountedRef.current || activeConvIdRef.current !== id) {
          return;
        }
        logger.error("Failed to load messages:", e);
        toast.error(tRef.current("loadMessagesFailed"));
        setContextMessagesCount(0);
        setMessages([]);
      } finally {
        if (loadAbortRef.current === controller) {
          loadAbortRef.current = null;
          if (!isUnmountedRef.current) setLoadingMessages(false);
        } else if (loadAbortRef.current === null && !isUnmountedRef.current) {
          setLoadingMessages(false);
        }
      }
    },
    [
      activeConvIdRef,
      isUnmountedRef,
      loadAbortRef,
      setContextMessagesCount,
      setLoadingMessages,
      setMessages,
      tRef,
    ]
  );

  const applyCreatedConversation = useCallback(
    (id: string): boolean => {
      if (!id || isUnmountedRef.current) return false;
      cancelStream(false);
      abortMessageLoad();
      activeConvIdRef.current = id;
      prevConversationIdRef.current = id;
      setMessages([]);
      setContextMessagesCount(0);
      return true;
    },
    [
      abortMessageLoad,
      activeConvIdRef,
      cancelStream,
      isUnmountedRef,
      prevConversationIdRef,
      setContextMessagesCount,
      setMessages,
    ]
  );

  const markConversationCreated = useCallback(
    (id: string): boolean => {
      if (!id || isUnmountedRef.current) return false;
      navEpochRef.current += 1;
      return applyCreatedConversation(id);
    },
    [applyCreatedConversation, isUnmountedRef]
  );

  const resetChatUI = useCallback(() => {
    navEpochRef.current += 1;
    cancelStream(false);
    abortMessageLoad();
    setMessages([]);
    setContextMessagesCount(0);
    setInput("");
  }, [abortMessageLoad, cancelStream, setContextMessagesCount, setInput, setMessages]);

  const handleNewChat = useCallback(async () => {
    const myEpoch = ++navEpochRef.current;
    cancelStream(false);
    abortMessageLoad();
    let activatedEarly = false;
    const conv = await createConversation?.({
      onBeforeActivate: (newId: string) => {
        if (isUnmountedRef.current || navEpochRef.current !== myEpoch) return false;
        activatedEarly = true;
        applyCreatedConversation(newId);
        setInput("");
        return true;
      },
    });
    if (conv?.id && !isUnmountedRef.current && navEpochRef.current === myEpoch) {
      if (!activatedEarly) {
        applyCreatedConversation(conv.id);
        setInput("");
      }
      setSelectedConversationId?.(conv.id);
    }
  }, [
    abortMessageLoad,
    applyCreatedConversation,
    cancelStream,
    createConversation,
    isUnmountedRef,
    setInput,
    setSelectedConversationId,
  ]);

  const handleSelectConversation = useCallback(
    async (id: string | null) => {
      navEpochRef.current += 1;
      cancelStream(false);
      activeConvIdRef.current = id;
      prevConversationIdRef.current = id;
      setSelectedConversationId?.(id);
      setInput("");

      if (!id) {
        abortMessageLoad();
        setMessages([]);
        setContextMessagesCount(0);
        return;
      }

      await fetchConversationMessages(id);
    },
    [
      abortMessageLoad,
      activeConvIdRef,
      cancelStream,
      fetchConversationMessages,
      prevConversationIdRef,
      setContextMessagesCount,
      setInput,
      setMessages,
      setSelectedConversationId,
    ]
  );

  // External prop-transition guard (MUST precede auto-load effect).
  useEffect(() => {
    const prevProp = prevSelectedPropRef.current;
    prevSelectedPropRef.current = selectedConversationId;
    if (prevProp !== null && !selectedConversationId) {
      navEpochRef.current += 1;
      cancelStream(false);
      abortMessageLoad();
      prevConversationIdRef.current = null;
      activeConvIdRef.current = null;
      setMessages([]);
      setContextMessagesCount(0);
    } else if (
      selectedConversationId &&
      prevProp !== selectedConversationId &&
      prevConversationIdRef.current !== selectedConversationId
    ) {
      navEpochRef.current += 1;
      cancelStream(false);
    }
  }, [
    selectedConversationId,
    abortMessageLoad,
    activeConvIdRef,
    cancelStream,
    prevConversationIdRef,
    setContextMessagesCount,
    setMessages,
  ]);

  useEffect(() => {
    if (!selectedConversationId || isStreaming) return;
    if (prevConversationIdRef.current === selectedConversationId) return;

    prevConversationIdRef.current = selectedConversationId;
    activeConvIdRef.current = selectedConversationId;
    void fetchConversationMessages(selectedConversationId);
  }, [
    selectedConversationId,
    isStreaming,
    activeConvIdRef,
    prevConversationIdRef,
    fetchConversationMessages,
  ]);

  const handleRegenerate = useCallback(
    async (specificMessage?: ChatFrontendMessage) => {
      if (isStreaming) return;
      setRegenerating(true);

      try {
        const currentMsgs = normalizeFrontendMessages(messagesRef.current);
        let targetIndex = -1;

        if (specificMessage) {
          targetIndex = findMessageIndex(currentMsgs, specificMessage);
        } else {
          for (let i = currentMsgs.length - 1; i >= 0; i--) {
            if (currentMsgs[i].role === "assistant") {
              targetIndex = i;
              break;
            }
          }
        }

        if (targetIndex === -1) return;

        const assistantMsg = currentMsgs[targetIndex];
        const prevUserMsg = currentMsgs[targetIndex - 1];
        if (!prevUserMsg || prevUserMsg.role !== "user") return;

        setMessages((prev) => normalizeFrontendMessages(prev).slice(0, targetIndex));

        const meta = prevUserMsg.meta as Record<string, unknown> | undefined;
        const fileIds = Array.isArray(meta?.fileIds) ? (meta.fileIds as string[]) : undefined;
        const truncateClientMessageId = (assistantMsg.meta as Record<string, unknown> | undefined)
          ?.clientMessageId as string | undefined;
        const validTruncateId =
          assistantMsg.id && UUID_REGEX.test(assistantMsg.id) ? assistantMsg.id : undefined;

        await coreSend(prevUserMsg.content, {
          regenerate: true,
          skipUserAppend: true,
          truncateMessageId: validTruncateId,
          truncateClientMessageId,
          skipSaveUserMessage: true,
          fileIds,
        });
      } finally {
        setRegenerating(false);
      }
    },
    [coreSend, isStreaming, messagesRef, setMessages, setRegenerating]
  );

  const handleEdit = useCallback(
    async (originalMessage: ChatFrontendMessage, newContent: string) => {
      if (isStreaming) return;

      const currentMsgs = normalizeFrontendMessages(messagesRef.current);
      const index = findMessageIndex(currentMsgs, originalMessage);
      if (index === -1) return;

      const meta = originalMessage.meta as Record<string, unknown> | undefined;
      const fileIds = Array.isArray(meta?.fileIds) ? (meta.fileIds as string[]) : undefined;
      const truncateClientMessageId = meta?.clientMessageId as string | undefined;
      const validTruncateId =
        originalMessage.id && UUID_REGEX.test(originalMessage.id) ? originalMessage.id : undefined;

      await coreSend(newContent, {
        truncateFromIndex: index,
        regenerate: true,
        truncateMessageId: validTruncateId,
        truncateClientMessageId,
        skipSaveUserMessage: false,
        fileIds,
      });
    },
    [coreSend, isStreaming, messagesRef]
  );

  const handleContinue = useCallback(
    async (specificMessage?: ChatFrontendMessage) => {
      if (isStreaming) return;

      const currentMsgs = normalizeFrontendMessages(messagesRef.current);
      const lastMsg = specificMessage || currentMsgs[currentMsgs.length - 1];
      if (!lastMsg || lastMsg.role !== "assistant") return;

      const isSaved = await waitForPartialMessageSaved(lastMsg);
      if (!isSaved) {
        toast.error(tRef.current("continueFailedNotSaved"));
        return;
      }

      await coreSend(tRef.current("continuePrompt"), {
        skipSaveUserMessage: false,
        skipRestoreInput: true,
      });
    },
    [coreSend, isStreaming, messagesRef, tRef, waitForPartialMessageSaved]
  );

  return {
    resetChatUI,
    handleNewChat,
    handleSelectConversation,
    markConversationCreated,
    handleRegenerate,
    handleEdit,
    handleContinue,
  };
}
