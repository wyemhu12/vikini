// /app/features/novelcrafter/hooks/useNovelcrafterStory.ts
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useConversation, type FrontendConversation } from "../../chat/hooks/useConversation";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { MODEL_IDS } from "@/lib/utils/constants";
import { confirm } from "@/lib/store/confirmStore";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import { resolveMaxStoryContextBudget } from "@/lib/features/novelcrafter/contextBudget";
import {
  hasUnsavedDraftContent,
  resolveValidNovelcrafterStoryId,
  shouldBlockAutosaveForStory,
} from "@/lib/features/novelcrafter/draftStorage";
import { removeIdbStoryDraft } from "@/lib/features/novelcrafter/indexedDbDraftStore";
import { buildPreviousChapterSummariesText } from "@/lib/features/novelcrafter/promptBuilder";
import {
  NovelcrafterSyncCoordinator,
  type StorySaveStatus,
} from "@/lib/features/novelcrafter/storySyncCoordinator";
import type { StoryScopedState } from "@/lib/features/novelcrafter/streamTargetGuard";
import {
  createDefaultStoryState,
  type NovelcrafterStoryState,
} from "@/lib/features/novelcrafter/types";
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
const storyLogger = logger.withContext("useNovelcrafterStory");

export function useNovelcrafterStory(isAuthed: boolean) {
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
  if (!coordinatorRef.current) coordinatorRef.current = new NovelcrafterSyncCoordinator();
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
  const [saveStatus, setSaveStatus] = useState<StorySaveStatus>("saved");
  const [loadErrorStoryId, setLoadErrorStoryId] = useState<string | null>(null);
  const [loadRetryNonce, setLoadRetryNonce] = useState(0);
  const loadErrorStoryIdRef = useRef<string | null>(null);

  const retryLoadStory = useCallback(() => {
    setLoadRetryNonce((n) => n + 1);
  }, []);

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
      if (validStoryId) return validStoryId;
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
    t,
  });

  const handleCreateStory = useCallback(async (): Promise<string | null> => {
    try {
      const prevOwner = latestStateRef.current.ownerStoryId;
      if (
        prevOwner &&
        dirtyStoryIdsRef.current.has(prevOwner) &&
        !shouldBlockAutosaveForStory(prevOwner, loadErrorStoryIdRef.current)
      ) {
        cancelPendingSaveTimers();
        flushLocalDraftSync(prevOwner, latestStateRef.current.state);
        void executeCoordinatorSave(prevOwner, latestStateRef.current.state, {
          epoch: coordinator.getEpoch(prevOwner),
        });
      }
      const initialState = createDefaultStoryState(t("novelcrafterDefaultChapterTitle"));
      const newId = await spawnAndBindStoryConversation({
        knownStoryIds: storiesRef.current.map((s) => s.id),
        stateToSeed: initialState,
        promoteUnsaved: false,
        defaultStoryTitle: t("novelcrafterDefaultStoryTitle"),
        coordinator,
        latestStateRef,
        setStoryState,
        createConversation,
      });
      if (!newId) throw new Error(t("novelcrafterCreateStoryError"));
      await executeCoordinatorSave(newId, initialState, {
        epoch: coordinator.getEpoch(newId),
      });
      return newId;
    } catch (err: unknown) {
      storyLogger.error("handleCreateStory failed:", err);
      toast.error(t("novelcrafterCreateStoryError"));
      return null;
    }
  }, [
    dirtyStoryIdsRef,
    cancelPendingSaveTimers,
    flushLocalDraftSync,
    executeCoordinatorSave,
    coordinator,
    t,
    createConversation,
  ]);

  const handleDeleteStory = useCallback(
    async (storyId: string) => {
      const confirmed = await confirm({
        title: t("novelcrafterDeleteStoryConfirmTitle"),
        description: t("novelcrafterDeleteStoryConfirmDesc"),
        variant: "danger",
      });
      if (!confirmed) return;
      try {
        if (latestStateRef.current.ownerStoryId === storyId) cancelPendingSaveTimers();
        dirtyStoryIdsRef.current.delete(storyId);
        pendingDirtyScopeByStoryRef.current.delete(storyId);
        void removeIdbStoryDraft(storyId);
        clearLoadErrorForStory(storyId);
        await deleteConversation(storyId);
      } catch (err: unknown) {
        storyLogger.error("handleDeleteStory failed:", err);
        toast.error(t("deleteFailed"));
      }
    },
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
    async (storyId: string, newTitle: string) => {
      const trimmed = newTitle.trim();
      if (!trimmed) return;
      try {
        await renameConversation(storyId, trimmed);
      } catch (err: unknown) {
        storyLogger.error("handleRenameStory failed:", err);
        toast.error(t("novelcrafterRenameStoryFailed"));
      }
    },
    [renameConversation, t]
  );

  const mutators = useNovelcrafterStateMutators({
    latestStateRef,
    setStoryState,
    scheduleSave,
    coordinator,
    t,
  });
  const activeChapter = useMemo(
    () =>
      storyState.chapters.find((c) => c.id === storyState.activeChapterId) ||
      storyState.chapters[0],
    [storyState.chapters, storyState.activeChapterId]
  );
  const maxStoryBudget = useMemo(
    () => resolveMaxStoryContextBudget(storyState.selectedModel, storyState.routing),
    [storyState.selectedModel, storyState.routing]
  );
  const previousChapterProseTail = useMemo(() => {
    const idx = storyState.chapters.findIndex((c) => c.id === activeChapter?.id);
    return idx > 0
      ? storyState.chapters[idx - 1]?.content?.slice(-maxStoryBudget.previousChapterTailChars) || ""
      : "";
  }, [storyState.chapters, activeChapter, maxStoryBudget.previousChapterTailChars]);
  const previousChapterSummaries = useMemo(
    () =>
      buildPreviousChapterSummariesText(
        storyState.chapters,
        activeChapter?.id,
        maxStoryBudget.storySoFarChars
      ),
    [storyState.chapters, activeChapter?.id, maxStoryBudget.storySoFarChars]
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
    retryLoadStory,
    gems,
    personas,
    ensureActiveStory,
    saveNow,
    handleCreateStory,
    handleDeleteStory,
    handleRenameStory,
    ...mutators,
  };
}
