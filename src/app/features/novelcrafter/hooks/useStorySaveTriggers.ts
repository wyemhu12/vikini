"use client";

import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import {
  hasUnsavedDraftContent,
  LOCAL_DRAFT_THROTTLE_MS,
  shouldBlockAutosaveForStory,
} from "@/lib/features/novelcrafter/draftStorage";
import {
  SERVER_SYNC_DEBOUNCE_MS,
  type NovelcrafterSyncCoordinator,
  type SaveDirtyScope,
  type StorySaveStatus,
} from "@/lib/features/novelcrafter/storySyncCoordinator";
import type { StoryScopedState } from "@/lib/features/novelcrafter/streamTargetGuard";
import type { NovelcrafterStoryState } from "@/lib/features/novelcrafter/types";
import type { ExecuteCoordinatorSaveFn } from "../utils/storyRecoveryHelpers";

export interface UseStorySaveTriggersParams {
  isAuthed: boolean;
  validStoryId: string | null;
  coordinator: NovelcrafterSyncCoordinator;
  latestStateRef: MutableRefObject<StoryScopedState>;
  loadErrorStoryIdRef: MutableRefObject<string | null>;
  dirtyStoryIdsRef: MutableRefObject<Set<string>>;
  recordPendingDirtyScope: (storyId: string, scope: SaveDirtyScope) => void;
  saveTimerRef: MutableRefObject<ReturnType<typeof setTimeout> | null>;
  draftThrottleTimerRef: MutableRefObject<ReturnType<typeof setTimeout> | null>;
  setSaveStatus: Dispatch<SetStateAction<StorySaveStatus>>;
  cancelPendingSaveTimers: () => void;
  flushLocalDraftSync: (
    targetStoryId: string | null,
    stateToWrite: NovelcrafterStoryState
  ) => boolean;
  ensureActiveStory: (seedState?: NovelcrafterStoryState) => Promise<string | null>;
  executeCoordinatorSave: ExecuteCoordinatorSaveFn;
  retryLockedStory: (targetStoryId: string, currentState: NovelcrafterStoryState) => Promise<void>;
  onBeforeFlushRef?: MutableRefObject<(() => void) | null>;
}

export function useStorySaveTriggers({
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
}: UseStorySaveTriggersParams) {
  const scheduleSave = useCallback(
    (
      nextState: NovelcrafterStoryState,
      options?: { immediate?: boolean; dirtyChapterId?: string; allowDestructive?: boolean }
    ) => {
      const ownerId = latestStateRef.current.ownerStoryId;
      if (draftThrottleTimerRef.current) clearTimeout(draftThrottleTimerRef.current);
      draftThrottleTimerRef.current = setTimeout(() => {
        draftThrottleTimerRef.current = null;
        const quotaExceeded = flushLocalDraftSync(
          latestStateRef.current.ownerStoryId,
          latestStateRef.current.state
        );
        if (
          quotaExceeded &&
          latestStateRef.current.ownerStoryId &&
          !shouldBlockAutosaveForStory(
            latestStateRef.current.ownerStoryId,
            loadErrorStoryIdRef.current
          )
        ) {
          cancelPendingSaveTimers();
          void executeCoordinatorSave(
            latestStateRef.current.ownerStoryId,
            latestStateRef.current.state,
            { epoch: coordinator.getEpoch(latestStateRef.current.ownerStoryId) }
          );
        }
      }, LOCAL_DRAFT_THROTTLE_MS);

      if (!ownerId) {
        if (isAuthed && hasUnsavedDraftContent(nextState)) {
          flushLocalDraftSync(null, nextState);
          void ensureActiveStory(nextState);
        }
        return;
      }
      if (shouldBlockAutosaveForStory(ownerId, loadErrorStoryIdRef.current)) {
        return;
      }
      const incomingScope: SaveDirtyScope = options?.dirtyChapterId
        ? { kind: "chapter", chapterId: options.dirtyChapterId }
        : { kind: "full" };
      recordPendingDirtyScope(ownerId, incomingScope);
      dirtyStoryIdsRef.current.add(ownerId);
      setSaveStatus("unsaved");
      cancelPendingSaveTimers();
      if (options?.immediate) {
        flushLocalDraftSync(ownerId, nextState);
        void executeCoordinatorSave(ownerId, nextState, {
          epoch: coordinator.getEpoch(ownerId),
          allowDestructive: options.allowDestructive,
        });
        return;
      }
      const scheduledEpoch = coordinator.getEpoch(ownerId);
      const scheduledAllowDestructive = options?.allowDestructive;
      saveTimerRef.current = setTimeout(() => {
        saveTimerRef.current = null;
        if (
          latestStateRef.current.ownerStoryId === ownerId &&
          !shouldBlockAutosaveForStory(ownerId, loadErrorStoryIdRef.current)
        ) {
          flushLocalDraftSync(ownerId, latestStateRef.current.state);
          void executeCoordinatorSave(ownerId, latestStateRef.current.state, {
            epoch: scheduledEpoch,
            allowDestructive: scheduledAllowDestructive,
          });
        }
      }, SERVER_SYNC_DEBOUNCE_MS);
    },
    [
      latestStateRef,
      draftThrottleTimerRef,
      loadErrorStoryIdRef,
      dirtyStoryIdsRef,
      recordPendingDirtyScope,
      saveTimerRef,
      isAuthed,
      flushLocalDraftSync,
      ensureActiveStory,
      setSaveStatus,
      cancelPendingSaveTimers,
      coordinator,
      executeCoordinatorSave,
    ]
  );

  const saveNow = useCallback(
    async (options?: {
      isManual?: boolean;
      allowDestructive?: boolean;
      scope?: SaveDirtyScope;
      skipBeforeFlush?: boolean;
    }): Promise<boolean> => {
      const isManual = options?.isManual ?? true;
      const currentOwnerId = latestStateRef.current.ownerStoryId;
      if (validStoryId && currentOwnerId !== validStoryId) {
        return false;
      }
      if (!options?.skipBeforeFlush) {
        onBeforeFlushRef?.current?.();
      }
      cancelPendingSaveTimers();
      const currentState = latestStateRef.current.state;
      flushLocalDraftSync(currentOwnerId, currentState);
      const targetStoryId =
        currentOwnerId || validStoryId || (await ensureActiveStory(currentState));
      if (!targetStoryId) return false;

      if (shouldBlockAutosaveForStory(targetStoryId, loadErrorStoryIdRef.current)) {
        await retryLockedStory(targetStoryId, currentState);
        return false;
      }

      if (isManual) coordinator.resetConsecutiveRecoveries(targetStoryId);
      return executeCoordinatorSave(targetStoryId, latestStateRef.current.state, {
        epoch: coordinator.getEpoch(targetStoryId),
        isManual,
        ...(options?.scope ? { scope: options.scope } : {}),
        ...(options?.allowDestructive ? { allowDestructive: true } : {}),
      });
    },
    [
      onBeforeFlushRef,
      cancelPendingSaveTimers,
      latestStateRef,
      flushLocalDraftSync,
      validStoryId,
      ensureActiveStory,
      loadErrorStoryIdRef,
      retryLockedStory,
      coordinator,
      executeCoordinatorSave,
    ]
  );

  return { scheduleSave, saveNow };
}
