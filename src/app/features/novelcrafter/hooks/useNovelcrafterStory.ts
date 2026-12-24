// /app/features/novelcrafter/hooks/useNovelcrafterStory.ts
"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { useConversation, type FrontendConversation } from "../../chat/hooks/useConversation";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { MODEL_IDS } from "@/lib/utils/constants";
import {
  hasUnsavedDraftContent,
  resolveValidNovelcrafterStoryId,
  writeLocalStoryDraft,
} from "@/lib/features/novelcrafter/draftStorage";
import {
  NovelcrafterSyncCoordinator,
  type StorySaveStatus,
} from "@/lib/features/novelcrafter/storySyncCoordinator";
import type { StoryScopedState } from "@/lib/features/novelcrafter/streamTargetGuard";
import {
  createDefaultStoryState,
  type NovelcrafterChapter,
  type NovelcrafterStoryState,
} from "@/lib/features/novelcrafter/types";
import {
  createNewStoryAction,
  deleteStoryAction,
  deriveStoryContextMetrics,
  renameStoryAction,
} from "../utils/storyCrudActions";
import {
  spawnAndBindStoryConversation,
  useNovelcrafterCatalog,
  type ClientGemItem,
  type ClientPersonaItem,
} from "./useNovelcrafterCatalog";
import { resolveStoryStateSettled } from "./useBeatsAutoOpen";
import { useNovelcrafterStateMutators } from "./useNovelcrafterStateMutators";
import { useStoryHydrationEffect } from "./useStoryHydrationEffect";
import { useStoryPersistenceLifecycle } from "./useStoryPersistenceLifecycle";

export type { ClientGemItem, ClientPersonaItem, StorySaveStatus };

export function useNovelcrafterStory(
  isAuthed: boolean,
  onBeforeFlushRef?: MutableRefObject<(() => void) | null>,
  onArchiveChapterToTrashRef?: MutableRefObject<
    ((chapter: NovelcrafterChapter) => Promise<boolean>) | null
  >
) {
  const { t } = useLanguage();
  const { gems, personas } = useNovelcrafterCatalog(isAuthed);
  const {
    conversations,
    selectedConversationId,
    setSelectedConversationId,
    createConversation,
    deleteConversation,
    renameConversation,
    creatingConversation,
    isLoadingConversations,
  } = useConversation();

  const coordinatorRef = useRef<NovelcrafterSyncCoordinator | null>(null);
  if (!coordinatorRef.current) {
    coordinatorRef.current = new NovelcrafterSyncCoordinator();
  }
  const coordinator = coordinatorRef.current;

  const stories = useMemo(
    () =>
      (conversations || []).filter((c: FrontendConversation) => c.model === MODEL_IDS.NOVELCRAFTER),
    [conversations]
  );
  const storiesRef = useRef(stories);
  useEffect(() => {
    storiesRef.current = stories;
  }, [stories]);

  const validStoryId = useMemo(
    () => resolveValidNovelcrafterStoryId(selectedConversationId, stories, coordinator),
    [selectedConversationId, stories, coordinator]
  );
  const currentStory = useMemo(
    () => (validStoryId ? stories.find((s) => s.id === validStoryId) || null : null),
    [stories, validStoryId]
  );

  const [storyState, setStoryState] = useState<NovelcrafterStoryState>(() =>
    createDefaultStoryState(t("novelcrafterDefaultChapterTitle"))
  );
  const [isLoadingState, setIsLoadingState] = useState(false);
  const [hydratedStoryId, setHydratedStoryId] = useState<string | null | undefined>(undefined);
  const [promotedDraftStoryId, setPromotedDraftStoryId] = useState<string | null>(null);
  const prevValidStoryIdForPromoRef = useRef<string | null>(validStoryId);
  useEffect(() => {
    const prevValid = prevValidStoryIdForPromoRef.current;
    prevValidStoryIdForPromoRef.current = validStoryId;
    if (promotedDraftStoryId === null) return;
    const switchedToOtherStory = validStoryId !== null && validStoryId !== promotedDraftStoryId;
    const leftPromotedStory =
      prevValid === promotedDraftStoryId && validStoryId !== promotedDraftStoryId;
    if (switchedToOtherStory || leftPromotedStory) {
      setPromotedDraftStoryId(null);
    }
  }, [promotedDraftStoryId, validStoryId]);
  const [saveStatus, setSaveStatus] = useState<StorySaveStatus>("saved");
  const [loadErrorStoryId, setLoadErrorStoryId] = useState<string | null>(null);
  const [loadRetryNonce, setLoadRetryNonce] = useState(0);
  const loadErrorStoryIdRef = useRef<string | null>(null);

  const retryLoadStory = useCallback(() => setLoadRetryNonce((n) => n + 1), []);
  const updateLoadErrorStoryId = useCallback((id: string | null) => {
    loadErrorStoryIdRef.current = id;
    setLoadErrorStoryId(id);
  }, []);
  const clearLoadErrorForStory = useCallback((storyId: string) => {
    if (loadErrorStoryIdRef.current === storyId) {
      loadErrorStoryIdRef.current = null;
      setLoadErrorStoryId(null);
    }
  }, []);

  const latestStateRef = useRef<StoryScopedState>({ ownerStoryId: null, state: storyState });
  const executeSaveRef = useRef<
    (storyId: string, state: NovelcrafterStoryState, opts?: { epoch?: number }) => Promise<boolean>
  >(async () => false);

  const ensureActiveStory = useCallback(
    async (seedState?: NovelcrafterStoryState): Promise<string | null> => {
      if (validStoryId) {
        return validStoryId;
      }
      const newId = await spawnAndBindStoryConversation({
        knownStoryIds: storiesRef.current.map((s) => s.id),
        stateToSeed: seedState ?? latestStateRef.current.state,
        promoteUnsaved: true,
        defaultStoryTitle: t("novelcrafterDefaultStoryTitle"),
        coordinator,
        latestStateRef,
        setStoryState,
        createConversation,
        onPromoted: setPromotedDraftStoryId,
      });
      if (newId) {
        void executeSaveRef.current(newId, latestStateRef.current.state, {
          epoch: coordinator.getEpoch(newId),
        });
      }
      return newId;
    },
    [validStoryId, t, coordinator, createConversation]
  );

  const {
    scheduleSave,
    saveNow,
    executeCoordinatorSave,
    cancelPendingSaveTimers,
    flushLocalDraftSync,
    recordPendingDirtyScope,
    dirtyStoryIdsRef,
    pendingDirtyScopeByStoryRef,
    destructivePrompt,
    confirmDestructiveSave,
    reloadAfterDestructiveRejection,
    conflictPrompt,
    setConflictPrompt,
    isResolvingConflict,
    confirmConflictKeepLocal,
    confirmConflictLoadServer,
    confirmConflictSnapshotThenLoadServer,
    remoteSyncNotice,
    dismissRemoteSyncNotice,
  } = useStoryPersistenceLifecycle({
    isAuthed,
    validStoryId,
    coordinator,
    latestStateRef,
    loadErrorStoryIdRef,
    onClearLoadError: clearLoadErrorForStory,
    setStoryState,
    setSaveStatus,
    ensureActiveStory,
    t,
    onBeforeFlushRef,
    onRemoteReloadRequested: retryLoadStory,
  });

  useEffect(() => {
    executeSaveRef.current = executeCoordinatorSave;
  }, [executeCoordinatorSave]);

  useStoryHydrationEffect({
    isAuthed,
    stories,
    storiesRef,
    selectedConversationId,
    setSelectedConversationId,
    validStoryId,
    coordinator,
    latestStateRef,
    loadErrorStoryIdRef,
    dirtyStoryIdsRef,
    pendingDirtyScopeByStoryRef,
    cancelPendingSaveTimers,
    flushLocalDraftSync,
    executeCoordinatorSave,
    updateLoadErrorStoryId,
    setStoryState,
    setIsLoadingState,
    setHydratedStoryId,
    setPromotedDraftStoryId,
    setConflictPrompt,
    setSaveStatus,
    loadRetryNonce,
    onBeforeFlushRef,
    t,
  });

  const handleCreateStory = useCallback(
    () =>
      createNewStoryAction({
        storiesRef,
        latestStateRef,
        loadErrorStoryIdRef,
        dirtyStoryIdsRef,
        cancelPendingSaveTimers,
        flushLocalDraftSync,
        executeCoordinatorSave,
        coordinator,
        setStoryState,
        createConversation,
        t,
      }),
    [
      dirtyStoryIdsRef,
      cancelPendingSaveTimers,
      flushLocalDraftSync,
      executeCoordinatorSave,
      coordinator,
      t,
      createConversation,
    ]
  );

  const handleDeleteStory = useCallback(
    (storyId: string) =>
      deleteStoryAction(storyId, {
        latestStateRef,
        dirtyStoryIdsRef,
        pendingDirtyScopeByStoryRef,
        cancelPendingSaveTimers,
        clearLoadErrorForStory,
        deleteConversation: async (id) => {
          await deleteConversation(id);
        },
        t,
      }),
    [
      t,
      cancelPendingSaveTimers,
      dirtyStoryIdsRef,
      pendingDirtyScopeByStoryRef,
      clearLoadErrorForStory,
      deleteConversation,
    ]
  );

  const handleRenameStory = useCallback(
    (storyId: string, newTitle: string) =>
      renameStoryAction(storyId, newTitle, {
        renameConversation: async (id, title) => {
          await renameConversation(id, title);
        },
        t,
      }),
    [renameConversation, t]
  );

  const syncRestoredServerState = useCallback(
    (targetStoryId: string, savedState: NovelcrafterStoryState) => {
      const currentOwner = latestStateRef.current.ownerStoryId;
      if (currentOwner !== targetStoryId && validStoryId !== targetStoryId) return;
      cancelPendingSaveTimers();
      dirtyStoryIdsRef.current.delete(targetStoryId);
      pendingDirtyScopeByStoryRef.current.delete(targetStoryId);
      coordinator.bumpEpoch(targetStoryId);
      coordinator.seedServerMeta(
        targetStoryId,
        { version: savedState.version, updatedAt: savedState.updatedAt },
        savedState.chapters
      );
      writeLocalStoryDraft(targetStoryId, savedState, {
        baseVersion: savedState.version,
        dirty: false,
      });
      latestStateRef.current = { ownerStoryId: targetStoryId, state: savedState };
      setStoryState(savedState);
      setSaveStatus("saved");
    },
    [
      validStoryId,
      latestStateRef,
      cancelPendingSaveTimers,
      dirtyStoryIdsRef,
      pendingDirtyScopeByStoryRef,
      coordinator,
      setStoryState,
      setSaveStatus,
    ]
  );

  const mutators = useNovelcrafterStateMutators({
    latestStateRef,
    setStoryState,
    scheduleSave,
    recordPendingDirtyScope,
    coordinator,
    onArchiveChapterToTrashRef,
    t,
  });
  const activeChapter = useMemo(
    () =>
      storyState.chapters.find((c) => c.id === storyState.activeChapterId) ||
      storyState.chapters[0],
    [storyState.chapters, storyState.activeChapterId]
  );
  const { previousChapterProseTail, previousChapterSummaries } = useMemo(
    () => deriveStoryContextMetrics(storyState, activeChapter),
    [storyState, activeChapter]
  );

  return {
    stories,
    currentStory,
    validStoryId,
    loadErrorStoryId,
    selectedConversationId,
    setSelectedConversationId,
    creatingConversation,
    storyState,
    latestStateRef,
    activeChapter,
    previousChapterProseTail,
    previousChapterSummaries,
    isLoadingState,
    isStateSettled: resolveStoryStateSettled({
      isAuthed,
      isLoadingConversations,
      isLoadingState,
      validStoryId,
      hydratedStoryId,
      storyCount: stories.length,
      hasUnsavedDraft: hasUnsavedDraftContent(storyState),
    }),
    promotedDraftStoryId,
    saveStatus,
    destructivePrompt,
    confirmDestructiveSave,
    reloadAfterDestructiveRejection,
    conflictPrompt,
    isResolvingConflict,
    confirmConflictKeepLocal,
    confirmConflictLoadServer,
    confirmConflictSnapshotThenLoadServer,
    remoteSyncNotice,
    dismissRemoteSyncNotice,
    retryLoadStory,
    gems,
    personas,
    ensureActiveStory,
    saveNow,
    syncRestoredServerState,
    handleCreateStory,
    handleDeleteStory,
    handleRenameStory,
    ...mutators,
  };
}
