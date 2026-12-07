// /app/features/chat/components/hooks/useChatAttachments.ts
"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { createDraftCoordinator } from "@/lib/features/chat/draftConversation";
import { useFiles } from "@/lib/features/files/useFiles";
import type { FrontendConversation, FrontendMessage } from "../../hooks/useConversation";

interface UseChatAttachmentsOptions {
  selectedConversationId: string | null;
  renderedMessages: FrontendMessage[];
  landingModel: string;
  createConversation: (options: {
    model: string;
    onBeforeActivate?: (conversationId: string) => boolean | void;
  }) => Promise<FrontendConversation | null>;
  setSelectedConversationIdAndUrl: (id: string) => void;
  onBeforeDraftActivate?: (conversationId: string) => boolean | void;
}

/** File upload & Landing QuickSwitch wiring: stable draft conversation creation and file bookkeeping. */
export function useChatAttachments({
  selectedConversationId,
  renderedMessages,
  landingModel,
  createConversation,
  setSelectedConversationIdAndUrl,
  onBeforeDraftActivate,
}: UseChatAttachmentsOptions) {
  // Draft conversation coordinator for New Chat uploads and Landing GEM/Persona selection
  const isSelfInitiatedUploadRef = useRef(false);
  const isUnmountedRef = useRef(false);
  const navigationEpochRef = useRef(0);
  const pendingDraftIdRef = useRef<string | null>(null);
  const selectedConversationIdRef = useRef(selectedConversationId);
  const landingModelRef = useRef(landingModel);
  const createConversationRef = useRef(createConversation);
  const setSelectedConversationIdAndUrlRef = useRef(setSelectedConversationIdAndUrl);
  const onBeforeDraftActivateRef = useRef(onBeforeDraftActivate);

  useEffect(() => {
    landingModelRef.current = landingModel;
    createConversationRef.current = createConversation;
    setSelectedConversationIdAndUrlRef.current = setSelectedConversationIdAndUrl;
    onBeforeDraftActivateRef.current = onBeforeDraftActivate;
  }, [landingModel, createConversation, setSelectedConversationIdAndUrl, onBeforeDraftActivate]);

  const draftCoordinator = useMemo(
    () =>
      createDraftCoordinator({
        createConversation: async () => {
          const startEpoch = navigationEpochRef.current;
          let activatedEarly = false;
          let activationRejected = false;
          const conv = await createConversationRef.current({
            model: landingModelRef.current,
            onBeforeActivate: (newId: string) => {
              if (isUnmountedRef.current || navigationEpochRef.current !== startEpoch) {
                activationRejected = true;
                return false;
              }
              if (onBeforeDraftActivateRef.current?.(newId) === false) {
                activationRejected = true;
                return false;
              }
              activatedEarly = true;
              pendingDraftIdRef.current = newId;
              selectedConversationIdRef.current = newId;
              return true;
            },
          });
          if (
            activationRejected ||
            isUnmountedRef.current ||
            navigationEpochRef.current !== startEpoch
          ) {
            throw new DOMException("Draft creation cancelled by navigation", "AbortError");
          }
          if (!conv?.id) return null;
          if (!activatedEarly) {
            if (onBeforeDraftActivateRef.current?.(conv.id) === false) {
              throw new DOMException("Draft creation cancelled by navigation", "AbortError");
            }
            if (selectedConversationIdRef.current !== conv.id) {
              pendingDraftIdRef.current = conv.id;
              selectedConversationIdRef.current = conv.id;
            }
          }
          setSelectedConversationIdAndUrlRef.current(conv.id);
          return { id: conv.id };
        },
      }),
    []
  );

  useEffect(() => {
    isUnmountedRef.current = false;
    return () => {
      isUnmountedRef.current = true;
      navigationEpochRef.current += 1;
      pendingDraftIdRef.current = null;
      draftCoordinator.reset();
    };
  }, [draftCoordinator]);

  useEffect(() => {
    // Self-promotion `null -> newId` signaled by onBeforeActivate: do NOT reset during `await mutate()`
    if (selectedConversationId && selectedConversationId === pendingDraftIdRef.current) {
      pendingDraftIdRef.current = null;
      selectedConversationIdRef.current = selectedConversationId;
      return;
    }
    navigationEpochRef.current += 1;
    pendingDraftIdRef.current = null;
    selectedConversationIdRef.current = selectedConversationId;
    draftCoordinator.reset();
  }, [selectedConversationId, draftCoordinator]);

  const ensureConversationId = useCallback(async (): Promise<string> => {
    if (selectedConversationIdRef.current) {
      return selectedConversationIdRef.current;
    }
    return draftCoordinator.ensureConversationId();
  }, [draftCoordinator]);

  // File count for file manager button
  const { fileCount } = useFiles(selectedConversationId);

  // Compute which files have already been sent in messages (survives reload)
  const sentMessageFileIds = useMemo(() => {
    const ids: string[] = [];
    for (const m of renderedMessages) {
      if (m.role === "user" && m.meta) {
        const meta = m.meta as Record<string, unknown>;
        const fIds = meta["fileIds"];
        if (Array.isArray(fIds)) {
          ids.push(...(fIds as string[]));
        }
      }
    }
    return ids;
  }, [renderedMessages]);

  return {
    ensureConversationId,
    isSelfInitiatedUploadRef,
    fileCount,
    sentMessageFileIds,
  };
}
