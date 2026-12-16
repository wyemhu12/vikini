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
  resolveSaveFailurePresentation,
  type NovelcrafterSyncCoordinator,
  type SaveDirtyScope,
  type StorySaveStatus,
} from "@/lib/features/novelcrafter/storySyncCoordinator";
import type { StoryScopedState } from "@/lib/features/novelcrafter/streamTargetGuard";
import type { NovelcrafterStoryState } from "@/lib/features/novelcrafter/types";
import type { TranslationKey } from "@/lib/utils/translations";
import { patchStoryChapterOnServer, putStoryStateOnServer } from "./useNovelcrafterCatalog";
import {
  openConflictPromptFromSaveOutcome,
  type ConflictResolutionPromptState,
} from "../utils/storyConflictActions";
import {
  applySavedStoryOutcome,
  tryTrimPayloadAndRetry,
  type DestructiveSavePromptState,
} from "../utils/storyRecoveryHelpers";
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
  } = params;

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
      if (pending && overrideScope) return mergeSaveDirtyScopes(pending, overrideScope);
      return overrideScope ?? pending ?? { kind: "full" };
    },
    []
  );

  const cancelPendingSaveTimers = useCallback(() => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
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
      if (draftThrottleTimerRef.current) clearTimeout(draftThrottleTimerRef.current);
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
      if (!isAuthed || !storyId || isUnmountedRef.current) return false;
      if (conflictStoryIdRef.current === storyId && !options?.isConflictResolution) return false;
      if (latestStateRef.current.ownerStoryId === storyId) setSaveStatus("saving");

      const dispatchScope = consumePendingDirtyScope(storyId, options?.scope);
      const dispatchSave = (
        id: string,
        st: NovelcrafterStoryState,
        effectiveScope: SaveDirtyScope,
        dispatchOpts?: { allowDestructive?: boolean }
      ) => {
        const allowDestructive = dispatchOpts?.allowDestructive;
        if (effectiveScope.kind === "chapter") {
          const chVer = coordinator.getChapterVersion(id, effectiveScope.chapterId);
          const targetCh = st.chapters.find((c) => c.id === effectiveScope.chapterId);
          if (targetCh && typeof chVer === "number" && chVer >= 1) {
            return patchStoryChapterOnServer(
              id,
              effectiveScope.chapterId,
              chVer,
              targetCh,
              t("novelcrafterSaveError"),
              { allowDestructive }
            );
          }
        }
        return putStoryStateOnServer(id, st, t("novelcrafterSaveError"), {
          allowDestructive,
        });
      };

      const outcome = await coordinator.enqueueSave(storyId, stateToSave, dispatchSave, {
        epoch: options?.epoch,
        scope: dispatchScope,
        allowDestructive: options?.allowDestructive,
      });
      if (isUnmountedRef.current) return false;

      if (outcome.status === "saved") {
        return await applySavedStoryOutcome({
          storyId,
          version: outcome.version,
          ackedSnapshotUpdatedAt: outcome.ackedSnapshotUpdatedAt,
          updatedAt: outcome.updatedAt,
          chapterVersions: outcome.chapterVersions,
          latestStateRef,
          dirtyStoryIdsRef,
          pendingDirtyScopeByStoryRef,
          onClearLoadError,
          setDestructivePrompt,
          setSaveStatus,
        });
      }

      if (outcome.status === "destructive_rejected") {
        recordPendingDirtyScope(storyId, dispatchScope);
        if (latestStateRef.current.ownerStoryId === storyId) {
          setSaveStatus("error");
          setDestructivePrompt({
            storyId,
            previousChars: outcome.previousChars,
            nextChars: outcome.nextChars,
            pendingState: stateToSave,
            reason: "destructive_drop",
          });
        }
        return false;
      }

      if (outcome.status === "rate_limited") {
        recordPendingDirtyScope(storyId, dispatchScope);
        if (latestStateRef.current.ownerStoryId === storyId) {
          setSaveStatus("unsaved");
          if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
          retryTimerRef.current = setTimeout(() => {
            retryTimerRef.current = null;
            if (!isUnmountedRef.current && latestStateRef.current.ownerStoryId === storyId) {
              void executeCoordinatorSave(storyId, latestStateRef.current.state, {
                epoch: coordinator.getEpoch(storyId),
                allowDestructive: options?.allowDestructive,
              });
            }
          }, outcome.retryAfterMs);
        }
        return false;
      }

      const presentation = resolveSaveFailurePresentation(outcome, Boolean(options?.isManual));
      if (presentation.shouldTrimPayloadAndRetry && !options?.isRetryAfterTrim) {
        recordPendingDirtyScope(storyId, dispatchScope);
        const trimResult = await tryTrimPayloadAndRetry({
          storyId,
          stateToSave,
          isManual: options?.isManual,
          allowDestructive: options?.allowDestructive,
          coordinator,
          latestStateRef,
          setStoryState,
          executeSave: executeCoordinatorSave,
          t,
        });
        if (isUnmountedRef.current) return false;
        if (trimResult.retried) return trimResult.saved;
      }

      if (outcome.status === "conflict") {
        conflictStoryIdRef.current = storyId;
        return await openConflictPromptFromSaveOutcome({
          storyId,
          outcome,
          coordinator,
          latestStateRef,
          pendingDirtyScopeByStoryRef,
          setConflictPrompt,
          setSaveStatus,
          cancelPendingSaveTimers,
          t,
        });
      }

      if (outcome.status === "error") recordPendingDirtyScope(storyId, dispatchScope);
      if (latestStateRef.current.ownerStoryId === storyId) {
        setSaveStatus(presentation.nextSaveStatus);
      }
      if (presentation.shouldShowErrorToast && outcome.status !== "payload_too_large") {
        toast.error(t("novelcrafterSaveError"));
      }
      return false;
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
  });

  useStoryLifecycleListeners({
    latestStateRef,
    loadErrorStoryIdRef,
    dirtyStoryIdsRef,
    coordinator,
    flushLocalDraftSync,
    cancelPendingSaveTimers,
    executeCoordinatorSave,
    saveNow,
  });

  return {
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
  };
}
