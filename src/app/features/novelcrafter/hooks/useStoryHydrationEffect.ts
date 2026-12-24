// /app/features/novelcrafter/hooks/useStoryHydrationEffect.ts
"use client";

import {
  useEffect,
  useRef,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from "react";
import type { FrontendConversation } from "../../chat/hooks/useConversation";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import type { TranslationKey } from "@/lib/utils/translations";
import {
  hasUnsavedDraftContent,
  promoteUnsavedDraftToStory,
  shouldBlockAutosaveForStory,
} from "@/lib/features/novelcrafter/draftStorage";
import { buildStoryConflictSummary } from "@/lib/features/novelcrafter/conflictDiff";
import {
  migrateLegacyLocalStorageDraft,
  removeIdbStoryDraft,
  resolveStoryLoadFailureStateAsync,
  writeIdbStoryDraft,
} from "@/lib/features/novelcrafter/indexedDbDraftStore";
import {
  shouldApplyRemoteStoryLoad,
  type NovelcrafterSyncCoordinator,
  type SaveDirtyScope,
  type StorySaveStatus,
} from "@/lib/features/novelcrafter/storySyncCoordinator";
import type { StoryScopedState } from "@/lib/features/novelcrafter/streamTargetGuard";
import {
  createDefaultStoryState,
  type NovelcrafterStoryState,
} from "@/lib/features/novelcrafter/types";
import type { ConflictResolutionPromptState } from "../utils/storyConflictActions";
import { loadAndReconcileStoryState } from "./useNovelcrafterCatalog";

const hydrationLogger = logger.withContext("useStoryHydrationEffect");

export interface UseStoryHydrationEffectOptions {
  isAuthed: boolean;
  stories: ReadonlyArray<FrontendConversation>;
  storiesRef: MutableRefObject<FrontendConversation[]>;
  selectedConversationId: string | null;
  setSelectedConversationId: (id: string | null) => void;
  validStoryId: string | null;
  coordinator: NovelcrafterSyncCoordinator;
  latestStateRef: MutableRefObject<StoryScopedState>;
  loadErrorStoryIdRef: MutableRefObject<string | null>;
  dirtyStoryIdsRef: MutableRefObject<Set<string>>;
  pendingDirtyScopeByStoryRef: MutableRefObject<Map<string, SaveDirtyScope>>;
  cancelPendingSaveTimers: () => void;
  flushLocalDraftSync: (storyId: string | null, state: NovelcrafterStoryState) => void;
  executeCoordinatorSave: (
    storyId: string,
    state: NovelcrafterStoryState,
    opts?: { epoch?: number }
  ) => Promise<boolean>;
  updateLoadErrorStoryId: (id: string | null) => void;
  setStoryState: Dispatch<SetStateAction<NovelcrafterStoryState>>;
  setIsLoadingState: Dispatch<SetStateAction<boolean>>;
  setHydratedStoryId: Dispatch<SetStateAction<string | null | undefined>>;
  setPromotedDraftStoryId: Dispatch<SetStateAction<string | null>>;
  setConflictPrompt: Dispatch<SetStateAction<ConflictResolutionPromptState | null>>;
  setSaveStatus: Dispatch<SetStateAction<StorySaveStatus>>;
  loadRetryNonce: number;
  onBeforeFlushRef?: MutableRefObject<(() => void) | null>;
  t: (key: TranslationKey) => string;
}

export function useStoryHydrationEffect({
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
}: UseStoryHydrationEffectOptions) {
  useEffect(() => {
    if (coordinator.isCreatingStory()) return;
    const hasUnsaved =
      latestStateRef.current.ownerStoryId === null &&
      hasUnsavedDraftContent(latestStateRef.current.state);
    if (!selectedConversationId && stories.length > 0 && !hasUnsaved) {
      setSelectedConversationId(stories[0].id);
    } else if (
      selectedConversationId &&
      stories.length > 0 &&
      !stories.some((s) => s.id === selectedConversationId)
    ) {
      setSelectedConversationId(stories[0].id);
    }
  }, [selectedConversationId, stories, setSelectedConversationId, coordinator, latestStateRef]);

  const prevValidStoryIdRef = useRef<string | null>(validStoryId);

  useEffect(() => {
    const prevStoryId = prevValidStoryIdRef.current;
    prevValidStoryIdRef.current = validStoryId;

    if (prevStoryId && prevStoryId !== validStoryId) {
      onBeforeFlushRef?.current?.();
      cancelPendingSaveTimers();
      const prevExists = storiesRef.current.some((s) => s.id === prevStoryId);
      if (
        prevExists &&
        dirtyStoryIdsRef.current.has(prevStoryId) &&
        latestStateRef.current.ownerStoryId === prevStoryId &&
        !shouldBlockAutosaveForStory(prevStoryId, loadErrorStoryIdRef.current)
      ) {
        const snapshot = latestStateRef.current.state;
        flushLocalDraftSync(prevStoryId, snapshot);
        void executeCoordinatorSave(prevStoryId, snapshot, {
          epoch: coordinator.getEpoch(prevStoryId),
        });
      }
    }

    if (!isAuthed || !validStoryId) {
      updateLoadErrorStoryId(null);
      setConflictPrompt(null);
      let cancelled = false;
      if (!coordinator.isCreatingStory() && latestStateRef.current.ownerStoryId !== null) {
        cancelPendingSaveTimers();
        const fresh = createDefaultStoryState(t("novelcrafterDefaultChapterTitle"));
        latestStateRef.current = { ownerStoryId: null, state: fresh };
        setStoryState(fresh);
        setSaveStatus("saved");
      } else if (latestStateRef.current.ownerStoryId === null) {
        void migrateLegacyLocalStorageDraft(null, t("novelcrafterDefaultChapterTitle")).then(
          (unsavedEnv) => {
            if (cancelled || latestStateRef.current.ownerStoryId !== null) return;
            if (unsavedEnv?.dirty) {
              latestStateRef.current = { ownerStoryId: null, state: unsavedEnv.state };
              setStoryState(unsavedEnv.state);
            }
          }
        );
      }
      setHydratedStoryId(null);
      return () => {
        cancelled = true;
      };
    }

    const decision = shouldApplyRemoteStoryLoad({
      storyId: validStoryId,
      coordinator,
      currentOwnerStoryId: latestStateRef.current.ownerStoryId,
    });
    if (decision.shouldPromoteUnsaved) {
      updateLoadErrorStoryId(null);
      setConflictPrompt(null);
      pendingDirtyScopeByStoryRef.current.delete(validStoryId);
      const promoted = promoteUnsavedDraftToStory(
        validStoryId,
        latestStateRef.current.state,
        coordinator,
        { markSkipNextGet: false }
      );
      void writeIdbStoryDraft(validStoryId, promoted, { baseVersion: 1, dirty: true });
      void removeIdbStoryDraft(null);
      latestStateRef.current = { ownerStoryId: validStoryId, state: promoted };
      setStoryState(promoted);
      setPromotedDraftStoryId(validStoryId);
      setHydratedStoryId(validStoryId);
      void executeCoordinatorSave(validStoryId, promoted, {
        epoch: coordinator.getEpoch(validStoryId),
      });
      return;
    }
    if (!decision.shouldFetch) {
      latestStateRef.current = { ownerStoryId: validStoryId, state: latestStateRef.current.state };
      setHydratedStoryId(validStoryId);
      return;
    }

    let cancelled = false;
    setIsLoadingState(true);
    void loadAndReconcileStoryState({
      convId: validStoryId,
      defaultChapterTitle: t("novelcrafterDefaultChapterTitle"),
      loadErrorMsg: t("novelcrafterLoadError"),
      coordinator,
    })
      .then((reconciled) => {
        if (cancelled) return;
        updateLoadErrorStoryId(null);
        pendingDirtyScopeByStoryRef.current.delete(validStoryId);
        if (reconciled.conflictDetected && reconciled.localDraftState) {
          const diffItems = buildStoryConflictSummary(
            reconciled.localDraftState,
            reconciled.remoteState
          );
          if (diffItems.length > 0) {
            latestStateRef.current = { ownerStoryId: validStoryId, state: reconciled.remoteState };
            setStoryState(reconciled.remoteState);
            setHydratedStoryId(validStoryId);
            setConflictPrompt({
              storyId: validStoryId,
              scope: "story",
              localState: reconciled.localDraftState,
              serverState: reconciled.remoteState,
              diffItems,
            });
            setSaveStatus("unsaved");
            toast.info(t("novelcrafterConflictBackupNotice"));
            return;
          }
        }
        setConflictPrompt((prev) => (prev?.storyId === validStoryId ? null : prev));
        latestStateRef.current = { ownerStoryId: validStoryId, state: reconciled.state };
        setStoryState(reconciled.state);
        setHydratedStoryId(validStoryId);
        if (reconciled.conflictDetected) toast.info(t("novelcrafterConflictBackupNotice"));
        if (reconciled.shouldSyncDraftToServer) {
          dirtyStoryIdsRef.current.add(validStoryId);
          void executeCoordinatorSave(validStoryId, reconciled.state, {
            epoch: coordinator.getEpoch(validStoryId),
          });
        } else {
          dirtyStoryIdsRef.current.delete(validStoryId);
          setSaveStatus("saved");
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        cancelPendingSaveTimers();
        dirtyStoryIdsRef.current.delete(validStoryId);
        pendingDirtyScopeByStoryRef.current.delete(validStoryId);
        updateLoadErrorStoryId(validStoryId);
        setSaveStatus("error");
        hydrationLogger.error("Failed to load story state:", err);
        toast.error(t("novelcrafterLoadError"));
        void resolveStoryLoadFailureStateAsync({
          storyId: validStoryId,
          defaultChapterTitle: t("novelcrafterDefaultChapterTitle"),
        }).then((fallbackScoped) => {
          if (cancelled) return;
          latestStateRef.current = fallbackScoped;
          setStoryState(fallbackScoped.state);
          setHydratedStoryId(validStoryId);
        });
      })
      .finally(() => {
        if (!cancelled) setIsLoadingState(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    isAuthed,
    validStoryId,
    coordinator,
    storiesRef,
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
  ]);
}
