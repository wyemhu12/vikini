// /app/features/chat/components/hooks/useProjectNavigation.ts
"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { useProjectStore } from "@/lib/store/projectStore";
import type { FrontendConversation } from "../../hooks/useConversation";

interface UseProjectNavigationOptions {
  selectedProjectId: string | null;
  selectedConversationId?: string | null;
  conversations: FrontendConversation[];
  setSelectedProjectId: Dispatch<SetStateAction<string | null>>;
  landingModel: string;
  createConversation: (options: {
    title: string;
    projectId: string;
    model: string;
    onBeforeActivate?: (conversationId: string) => boolean | void;
  }) => Promise<FrontendConversation | null>;
  setSelectedConversationIdAndUrl: (id: string) => void;
  handleSelectConversation: (id: string | null) => Promise<void>;
  closeMobileSidebar: () => void;
  onBeforeConversationActivate?: (conversationId: string) => boolean | void;
}

/** Project view navigation: opening projects, creating/selecting project chats, settings modal. */
export function useProjectNavigation({
  selectedProjectId,
  selectedConversationId = null,
  conversations,
  setSelectedProjectId,
  landingModel,
  createConversation,
  setSelectedConversationIdAndUrl,
  handleSelectConversation,
  closeMobileSidebar,
  onBeforeConversationActivate,
}: UseProjectNavigationOptions) {
  const projects = useProjectStore((s) => s.projects);
  const selectedProject = useMemo(
    () => (selectedProjectId ? projects.find((p) => p.id === selectedProjectId) : null),
    [projects, selectedProjectId]
  );
  const projectConversations = useMemo(
    () => (selectedProjectId ? conversations.filter((c) => c.projectId === selectedProjectId) : []),
    [conversations, selectedProjectId]
  );

  const [showProjectSettingsModal, setShowProjectSettingsModal] = useState(false);
  const openProjectSettings = useCallback(() => setShowProjectSettingsModal(true), []);
  const closeProjectSettings = useCallback(() => setShowProjectSettingsModal(false), []);

  const isUnmountedRef = useRef(false);
  const navigationEpochRef = useRef(0);
  const pendingCreatedIdRef = useRef<string | null>(null);
  const prevSelectedProjectIdRef = useRef<string | null>(selectedProjectId);
  const onBeforeActivateRef = useRef(onBeforeConversationActivate);

  useEffect(() => {
    onBeforeActivateRef.current = onBeforeConversationActivate;
  }, [onBeforeConversationActivate]);

  useEffect(() => {
    if (selectedConversationId && selectedConversationId === pendingCreatedIdRef.current) {
      pendingCreatedIdRef.current = null;
      return;
    }
    navigationEpochRef.current += 1;
    pendingCreatedIdRef.current = null;
  }, [selectedConversationId]);

  useEffect(() => {
    if (prevSelectedProjectIdRef.current === selectedProjectId) return;
    prevSelectedProjectIdRef.current = selectedProjectId;
    navigationEpochRef.current += 1;
    pendingCreatedIdRef.current = null;
  }, [selectedProjectId]);

  useEffect(() => {
    isUnmountedRef.current = false;
    return () => {
      isUnmountedRef.current = true;
      navigationEpochRef.current += 1;
      pendingCreatedIdRef.current = null;
    };
  }, []);

  /** Creates a chat inside a project and leaves the project view. */
  const createAndOpenProjectChat = useCallback(
    async (projectId: string, afterOpen?: () => void) => {
      const startEpoch = ++navigationEpochRef.current;
      pendingCreatedIdRef.current = null;
      let activatedEarly = false;
      let activationRejected = false;
      const conv = await createConversation({
        title: "",
        projectId,
        model: landingModel,
        onBeforeActivate: (newId: string) => {
          if (isUnmountedRef.current || navigationEpochRef.current !== startEpoch) {
            activationRejected = true;
            return false;
          }
          if (onBeforeActivateRef.current?.(newId) === false) {
            activationRejected = true;
            return false;
          }
          pendingCreatedIdRef.current = newId;
          activatedEarly = true;
          return true;
        },
      });
      if (
        activationRejected ||
        !conv?.id ||
        isUnmountedRef.current ||
        navigationEpochRef.current !== startEpoch
      ) {
        return;
      }
      if (!activatedEarly) {
        if (onBeforeActivateRef.current?.(conv.id) === false) {
          return;
        }
        pendingCreatedIdRef.current = conv.id;
      }
      setSelectedConversationIdAndUrl(conv.id);
      setSelectedProjectId(null);
      afterOpen?.();
    },
    [createConversation, landingModel, setSelectedConversationIdAndUrl, setSelectedProjectId]
  );

  const createProjectChat = useCallback(
    (projectId: string) => createAndOpenProjectChat(projectId),
    [createAndOpenProjectChat]
  );

  const openProjectChat = useCallback(
    (id: string) => {
      navigationEpochRef.current += 1;
      pendingCreatedIdRef.current = null;
      void handleSelectConversation(id);
      setSelectedProjectId(null);
    },
    [handleSelectConversation, setSelectedProjectId]
  );

  // Sidebar variants also close the mobile drawer
  const memoizedOnCreateProjectChat = useCallback(
    (projectId: string) => createAndOpenProjectChat(projectId, closeMobileSidebar),
    [createAndOpenProjectChat, closeMobileSidebar]
  );

  const memoizedOnSelectProject = useCallback(
    (projectId: string) => {
      navigationEpochRef.current += 1;
      pendingCreatedIdRef.current = null;
      setSelectedProjectId(projectId);
      void handleSelectConversation(null);
      closeMobileSidebar();
    },
    [setSelectedProjectId, handleSelectConversation, closeMobileSidebar]
  );

  return {
    selectedProjectId,
    selectedProject,
    projectConversations,
    showProjectSettingsModal,
    openProjectSettings,
    closeProjectSettings,
    createProjectChat,
    openProjectChat,
    memoizedOnCreateProjectChat,
    memoizedOnSelectProject,
  };
}
