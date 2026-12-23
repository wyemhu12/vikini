// /app/features/novelcrafter/hooks/useStoryPersistenceLifecycle.ts
"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from "react";
import { toast } from "@/lib/store/toastStore";
import { flushIdbDraftFireAndForget } from "@/lib/features/novelcrafter/indexedDbDraftStore";
import {
  mergeSaveDirtyScopes,
  type NovelcrafterSyncCoordinator,
  type SaveDirtyScope,
  type StorySaveStatus,
} from "@/lib/features/novelcrafter/storySyncCoordinator";
import {
  isRemoteTabSaveNewer,
  type StoryTabSyncMessage,
} from "@/lib/features/novelcrafter/storyTabSync";
import type { StoryScopedState } from "@/lib/features/novelcrafter/streamTargetGuard";
import type { NovelcrafterStoryState } from "@/lib/features/novelcrafter/types";
import type { TranslationKey } from "@/lib/utils/translations";
import { patchStoryChapterOnServer, putStoryStateOnServer } from "./useNovelcrafterCatalog";
import { type ConflictResolutionPromptState } from "../utils/storyConflictActions";
import { type DestructiveSavePromptState } from "../utils/storyRecoveryHelpers";
import {
  createSaveTransportDispatcher,
  handleCoordinatorSaveOutcome,
} from "../utils/storySaveOutcomeHandler";
import { useStoryRecoveryActions } from "./useStoryRecoveryActions";
import { useStorySaveTriggers } from "./useStorySaveTriggers";
import { useStoryLifecycleListeners } from "./useStoryLifecycleListeners";

export type { ConflictResolutionPromptState, DestructiveSavePromptState };

interface UseStoryPersistenceLifecycleParams {
  isAuthed: boolean;
  validStoryId: string | null;
  coordinator: NovelcrafterSyncCoordinator;
  latestStateRef: MutableRefObject<StoryScopedState>;
  loadErrorStoryIdRef: MutableRefObject<string | null>;
  onClearLoadError?: (storyId: string) => void;
  setStoryState: Dispatch<SetStateAction<NovelcrafterStoryState>>;
  setSaveStatus: Dispatch<SetStateAction<StorySaveStatus>>;
  ensureActiveStory: (seedState?: NovelcrafterStoryState) => Promise<string | null>;
  t: (key: TranslationKey) => string;
  onBeforeFlushRef?: MutableRefObject<(() => void) | null>;
  onRemoteReloadRequested?: () => void;
}

export interface RemoteSyncNoticeState {
  storyId: string;
  version: number;
  updatedAt: number;
}

export function useStoryPersistenceLifecycle(params: UseStoryPersistenceLifecycleParams) {
  const {
    isAuthed,
    validStoryId,
    coordinator,
    latestStateRef,
    loadErrorStoryIdRef,
    onClearLoadError,
    setStoryState,
    setSaveStatus,
    ensureActiveStory,
    t,
    onBeforeFlushRef,
    onRemoteReloadRequested,
  } = params;

  const [remoteSyncNotice, setRemoteSyncNotice] = useState<RemoteSyncNoticeState | null>(null);
  const dismissRemoteSyncNotice = useCallback(() => setRemoteSyncNotice(null), []);
  useEffect(() => {
    setRemoteSyncNotice((prev) => (prev && prev.storyId !== validStoryId ? null : prev));
  }, [validStoryId]);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftThrottleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirtyStoryIdsRef = useRef<Set<string>>(new Set());
  const pendingDirtyScopeByStoryRef = useRef<Map<string, SaveDirtyScope>>(new Map());
  const quotaWarningShownRef = useRef(false);
  const isRetryingLockedStoryRef = useRef<string | null>(null);
  const isUnmountedRef = useRef(false);
  const [destructivePrompt, setDestructivePrompt] = useState<DestructiveSavePromptState | null>(
    null
  );
  const [conflictPrompt, setConflictPrompt] = useState<ConflictResolutionPromptState | null>(null);
  const conflictStoryIdRef = useRef<string | null>(null);
  conflictStoryIdRef.current = conflictPrompt?.storyId ?? null;

  const recordPendingDirtyScope = useCallback((storyId: string, scope: SaveDirtyScope) => {
    const prev = pendingDirtyScopeByStoryRef.current.get(storyId);
    pendingDirtyScopeByStoryRef.current.set(
      storyId,
      prev ? mergeSaveDirtyScopes(prev, scope) : scope
    );
  }, []);

  const consumePendingDirtyScope = useCallback(
    (storyId: string, overrideScope?: SaveDirtyScope): SaveDirtyScope => {
      const pending = pendingDirtyScopeByStoryRef.current.get(storyId);
      pendingDirtyScopeByStoryRef.current.delete(storyId);
      if (pending && overrideScope) {
        return mergeSaveDirtyScopes(pending, overrideScope);
      }
      return overrideScope ?? pending ?? { kind: "full" };
    },
    []
  );

  const cancelPendingSaveTimers = useCallback(() => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
    }
    saveTimerRef.current = null;
    retryTimerRef.current = null;
  }, []);

  // Strict-Mode resilient unmount cleanup clearing all 3 persistence timers
  useEffect(() => {
    isUnmountedRef.current = false;
    return () => {
      isUnmountedRef.current = true;
      cancelPendingSaveTimers();
      if (draftThrottleTimerRef.current) {
        clearTimeout(draftThrottleTimerRef.current);
        draftThrottleTimerRef.current = null;
      }
    };
  }, [cancelPendingSaveTimers]);

  const flushLocalDraftSync = useCallback(
    (targetStoryId: string | null, stateToWrite: NovelcrafterStoryState): boolean => {
      if (draftThrottleTimerRef.current) {
        clearTimeout(draftThrottleTimerRef.current);
      }
      draftThrottleTimerRef.current = null;
      const baseVersion = targetStoryId
        ? (coordinator.getServerMeta(targetStoryId)?.version ?? stateToWrite.version)
        : stateToWrite.version;
      const ok = flushIdbDraftFireAndForget(targetStoryId, stateToWrite, {
        baseVersion,
        dirty: true,
      });
      const quotaExceeded = !ok && typeof window !== "undefined";
      if (quotaExceeded && !quotaWarningShownRef.current) {
        quotaWarningShownRef.current = true;
        toast.info(t("novelcrafterLocalStorageQuotaWarning"));
      }
      return quotaExceeded;
    },
    [coordinator, t]
  );

  const executeCoordinatorSave = useCallback(
    async (
      storyId: string,
      stateToSave: NovelcrafterStoryState,
      options?: {
        epoch?: number;
        isManual?: boolean;
        isRetryAfterTrim?: boolean;
        allowDestructive?: boolean;
        scope?: SaveDirtyScope;
        isConflictResolution?: boolean;
      }
    ): Promise<boolean> => {
      if (!isAuthed || !storyId || isUnmountedRef.current) {
        return false;
      }
      if (conflictStoryIdRef.current === storyId && !options?.isConflictResolution) {
        return false;
      }
      if (latestStateRef.current.ownerStoryId === storyId) {
        setSaveStatus("saving");
      }

      const dispatchScope = consumePendingDirtyScope(storyId, options?.scope);
      const dispatchSave = createSaveTransportDispatcher({
        coordinator,
        patchChapter: patchStoryChapterOnServer,
        putStoryState: putStoryStateOnServer,
        errorMsg: t("novelcrafterSaveError"),
      });

      const outcome = await coordinator.enqueueSave(storyId, stateToSave, dispatchSave, {
        epoch: options?.epoch,
        scope: dispatchScope,
        allowDestructive: options?.allowDestructive,
      });
      if (isUnmountedRef.current) {
        return false;
      }

      return await handleCoordinatorSaveOutcome({
        storyId,
        stateToSave,
        outcome,
        dispatchScope,
        options,
        coordinator,
        latestStateRef,
        dirtyStoryIdsRef,
        pendingDirtyScopeByStoryRef,
        retryTimerRef,
        conflictStoryIdRef,
        isUnmountedRef,
        onClearLoadError,
        setDestructivePrompt,
        setConflictPrompt,
        setStoryState,
        setSaveStatus,
        recordPendingDirtyScope,
        cancelPendingSaveTimers,
        executeCoordinatorSave,
        t,
      });
    },
    [
      isAuthed,
      latestStateRef,
      consumePendingDirtyScope,
      recordPendingDirtyScope,
      onClearLoadError,
      setSaveStatus,
      coordinator,
      setStoryState,
      cancelPendingSaveTimers,
      t,
    ]
  );

  const {
    confirmDestructiveSave,
    reloadAfterDestructiveRejection,
    retryLockedStory,
    isResolvingConflict,
    confirmConflictKeepLocal,
    confirmConflictLoadServer,
    confirmConflictSnapshotThenLoadServer,
  } = useStoryRecoveryActions({
    destructivePrompt,
    setDestructivePrompt,
    conflictPrompt,
    setConflictPrompt,
    coordinator,
    latestStateRef,
    dirtyStoryIdsRef,
    pendingDirtyScopeByStoryRef,
    isRetryingLockedStoryRef,
    onClearLoadError,
    setStoryState,
    setSaveStatus,
    executeCoordinatorSave,
    t,
  });

  const { scheduleSave, saveNow } = useStorySaveTriggers({
    isAuthed,
    validStoryId,
    coordinator,
    latestStateRef,
    loadErrorStoryIdRef,
    dirtyStoryIdsRef,
    recordPendingDirtyScope,
    saveTimerRef,
    draftThrottleTimerRef,
    setSaveStatus,
    cancelPendingSaveTimers,
    flushLocalDraftSync,
    ensureActiveStory,
    executeCoordinatorSave,
    retryLockedStory,
    onBeforeFlushRef,
  });

  const handleRemoteTabSaved = useCallback(
    (msg: StoryTabSyncMessage) => {
      if (!isAuthed || isUnmountedRef.current) return;
      if (latestStateRef.current.ownerStoryId !== msg.storyId) return;
      const serverMeta = coordinator.getServerMeta(msg.storyId);
      const localMeta = {
        version: serverMeta?.version ?? latestStateRef.current.state.version,
        updatedAt: serverMeta?.updatedAt ?? latestStateRef.current.state.updatedAt,
      };
      if (!isRemoteTabSaveNewer(msg, localMeta)) return;

      if (
        !dirtyStoryIdsRef.current.has(msg.storyId) &&
        conflictStoryIdRef.current !== msg.storyId
      ) {
        setRemoteSyncNotice(null);
        toast.info(t("novelcrafterRemoteTabAutoSynced"));
        onRemoteReloadRequested?.();
        return;
      }
      setRemoteSyncNotice({
        storyId: msg.storyId,
        version: msg.version,
        updatedAt: msg.updatedAt,
      });
    },
    [coordinator, isAuthed, latestStateRef, onRemoteReloadRequested, t]
  );

  useStoryLifecycleListeners({
    latestStateRef,
    loadErrorStoryIdRef,
    dirtyStoryIdsRef,
    coordinator,
    flushLocalDraftSync,
    cancelPendingSaveTimers,
    executeCoordinatorSave,
    saveNow,
    onBeforeFlushRef,
    onRemoteTabSaved: handleRemoteTabSaved,
  });

  return {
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
  };
}
