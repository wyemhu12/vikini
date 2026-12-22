// /app/features/novelcrafter/utils/storySaveOutcomeHandler.ts
import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import {
  resolveSaveFailurePresentation,
  type NovelcrafterSyncCoordinator,
  type SaveDirtyScope,
  type SaveExecutionOutcome,
  type SaveTransportResult,
  type StorySaveStatus,
} from "@/lib/features/novelcrafter/storySyncCoordinator";
import type { StoryScopedState } from "@/lib/features/novelcrafter/streamTargetGuard";
import type {
  NovelcrafterChapter,
  NovelcrafterStoryState,
} from "@/lib/features/novelcrafter/types";
import { toast } from "@/lib/store/toastStore";
import type { TranslationKey } from "@/lib/utils/translations";
import {
  openConflictPromptFromSaveOutcome,
  type ConflictResolutionPromptState,
} from "./storyConflictActions";
import {
  applySavedStoryOutcome,
  tryTrimPayloadAndRetry,
  type DestructiveSavePromptState,
} from "./storyRecoveryHelpers";

export interface SaveTransportDispatcherDeps {
  coordinator: NovelcrafterSyncCoordinator;
  patchChapter: (
    storyId: string,
    chapterId: string,
    expectedVersion: number,
    chapter: NovelcrafterChapter,
    fallbackErrorMsg: string,
    options?: { allowDestructive?: boolean }
  ) => Promise<SaveTransportResult>;
  putStoryState: (
    storyId: string,
    preparedState: NovelcrafterStoryState,
    fallbackErrorMsg: string,
    options?: { allowDestructive?: boolean }
  ) => Promise<SaveTransportResult>;
  errorMsg: string;
}

export function createSaveTransportDispatcher(deps: SaveTransportDispatcherDeps) {
  return (
    id: string,
    st: NovelcrafterStoryState,
    effectiveScope: SaveDirtyScope,
    dispatchOpts?: { allowDestructive?: boolean }
  ) => {
    const allowDestructive = dispatchOpts?.allowDestructive;
    if (effectiveScope.kind === "chapter") {
      const chVer = deps.coordinator.getChapterVersion(id, effectiveScope.chapterId);
      const targetCh = st.chapters.find((c) => c.id === effectiveScope.chapterId);
      if (targetCh && typeof chVer === "number" && chVer >= 1) {
        return deps.patchChapter(id, effectiveScope.chapterId, chVer, targetCh, deps.errorMsg, {
          allowDestructive,
        });
      }
    }
    return deps.putStoryState(id, st, deps.errorMsg, { allowDestructive });
  };
}

export interface HandleCoordinatorSaveOutcomeParams {
  storyId: string;
  stateToSave: NovelcrafterStoryState;
  outcome: SaveExecutionOutcome;
  dispatchScope: SaveDirtyScope;
  options?: {
    epoch?: number;
    isManual?: boolean;
    isRetryAfterTrim?: boolean;
    allowDestructive?: boolean;
    scope?: SaveDirtyScope;
    isConflictResolution?: boolean;
  };
  coordinator: NovelcrafterSyncCoordinator;
  latestStateRef: MutableRefObject<StoryScopedState>;
  dirtyStoryIdsRef: MutableRefObject<Set<string>>;
  pendingDirtyScopeByStoryRef: MutableRefObject<Map<string, SaveDirtyScope>>;
  retryTimerRef: MutableRefObject<ReturnType<typeof setTimeout> | null>;
  conflictStoryIdRef: MutableRefObject<string | null>;
  isUnmountedRef: MutableRefObject<boolean>;
  onClearLoadError?: (storyId: string) => void;
  setDestructivePrompt: Dispatch<SetStateAction<DestructiveSavePromptState | null>>;
  setConflictPrompt: Dispatch<SetStateAction<ConflictResolutionPromptState | null>>;
  setStoryState: Dispatch<SetStateAction<NovelcrafterStoryState>>;
  setSaveStatus: Dispatch<SetStateAction<StorySaveStatus>>;
  recordPendingDirtyScope: (storyId: string, scope: SaveDirtyScope) => void;
  cancelPendingSaveTimers: () => void;
  executeCoordinatorSave: (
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
  ) => Promise<boolean>;
  t: (key: TranslationKey) => string;
}

export async function handleCoordinatorSaveOutcome(
  params: HandleCoordinatorSaveOutcomeParams
): Promise<boolean> {
  const {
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
  } = params;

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
    recordPendingDirtyScope(storyId, outcome.unflushedScope ?? dispatchScope);
    if (latestStateRef.current.ownerStoryId === storyId) {
      setSaveStatus("error");
      setDestructivePrompt({
        storyId,
        previousChars: outcome.previousChars,
        nextChars: outcome.nextChars,
        pendingState: outcome.unsavedState,
        reason: "destructive_drop",
      });
    }
    return false;
  }

  if (outcome.status === "rate_limited") {
    recordPendingDirtyScope(storyId, outcome.unflushedScope ?? dispatchScope);
    if (latestStateRef.current.ownerStoryId === storyId) {
      setSaveStatus("unsaved");
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
      }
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
    if (isUnmountedRef.current) {
      return false;
    }
    if (trimResult.retried) {
      return trimResult.saved;
    }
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

  if (outcome.status === "error") {
    recordPendingDirtyScope(storyId, outcome.unflushedScope ?? dispatchScope);
  }
  if (latestStateRef.current.ownerStoryId === storyId) {
    setSaveStatus(presentation.nextSaveStatus);
  }
  if (presentation.shouldShowErrorToast && outcome.status !== "payload_too_large") {
    toast.error(t("novelcrafterSaveError"));
  }
  return false;
}
