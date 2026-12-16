// /app/features/novelcrafter/utils/storyConflictActions.ts
"use client";

import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import {
  buildChapterConflictSummary,
  buildStoryConflictSummary,
  resolveChapterConflictKeepLocal,
  resolveChapterConflictSnapshotThenLoadServer,
  resolveConflictKeepLocal,
  resolveConflictSnapshotLocalThenLoadServer,
  type ConflictDiffItem,
} from "@/lib/features/novelcrafter/conflictDiff";
import { writeIdbStoryDraft } from "@/lib/features/novelcrafter/indexedDbDraftStore";
import { sanitizeStoryState } from "@/lib/features/novelcrafter/promptBuilder";
import type {
  NovelcrafterSyncCoordinator,
  SaveDirtyScope,
  SaveExecutionOutcome,
  StorySaveStatus,
} from "@/lib/features/novelcrafter/storySyncCoordinator";
import type { StoryScopedState } from "@/lib/features/novelcrafter/streamTargetGuard";
import {
  createDefaultStoryState,
  type NovelcrafterChapter,
  type NovelcrafterStoryState,
} from "@/lib/features/novelcrafter/types";
import type { TranslationKey } from "@/lib/utils/translations";
import { fetchRemoteStoryState } from "../hooks/useNovelcrafterCatalog";
import type { ExecuteCoordinatorSaveFn } from "./storyRecoveryHelpers";

const conflictLogger = logger.withContext("storyConflictActions");

export type ConflictResolutionPromptState =
  | {
      storyId: string;
      scope: "chapter";
      chapterId: string;
      chapterTitle: string;
      localChapter: NovelcrafterChapter;
      serverChapter: NovelcrafterChapter;
      serverStoryVersion: number;
      diffItems: ConflictDiffItem[];
    }
  | {
      storyId: string;
      scope: "story";
      localState: NovelcrafterStoryState;
      serverState: NovelcrafterStoryState;
      diffItems: ConflictDiffItem[];
    };

export interface ConflictActionParams {
  conflictPrompt: ConflictResolutionPromptState | null;
  setConflictPrompt: Dispatch<SetStateAction<ConflictResolutionPromptState | null>>;
  coordinator: NovelcrafterSyncCoordinator;
  latestStateRef: MutableRefObject<StoryScopedState>;
  dirtyStoryIdsRef: MutableRefObject<Set<string>>;
  pendingDirtyScopeByStoryRef: MutableRefObject<Map<string, SaveDirtyScope>>;
  setStoryState: Dispatch<SetStateAction<NovelcrafterStoryState>>;
  setSaveStatus: Dispatch<SetStateAction<StorySaveStatus>>;
  executeCoordinatorSave: ExecuteCoordinatorSaveFn;
  t: (key: TranslationKey) => string;
}

function replaceOrAppendChapterInState(
  baseState: NovelcrafterStoryState,
  nextChapter: NovelcrafterChapter,
  serverStoryVersion: number
): NovelcrafterStoryState {
  const exists = baseState.chapters.some((c) => c.id === nextChapter.id);
  const nextChapters = exists
    ? baseState.chapters.map((c) => (c.id === nextChapter.id ? nextChapter : c))
    : [...baseState.chapters, nextChapter];
  return {
    ...baseState,
    version: Math.max(baseState.version, serverStoryVersion),
    chapters: nextChapters,
    updatedAt: Math.max(baseState.updatedAt, nextChapter.updatedAt),
  };
}

function resolveBaseStateForChapter(
  latestStateRef: MutableRefObject<StoryScopedState>,
  storyId: string,
  chapterFallback: NovelcrafterChapter
): NovelcrafterStoryState {
  if (latestStateRef.current.ownerStoryId === storyId) {
    return latestStateRef.current.state;
  }
  const base = createDefaultStoryState(chapterFallback.title);
  return { ...base, activeChapterId: chapterFallback.id, chapters: [chapterFallback] };
}

export async function executeConflictKeepLocal(params: ConflictActionParams): Promise<boolean> {
  const {
    conflictPrompt,
    setConflictPrompt,
    coordinator,
    latestStateRef,
    setStoryState,
    executeCoordinatorSave,
    t,
  } = params;
  if (!conflictPrompt) return false;

  const { storyId } = conflictPrompt;
  try {
    let nextState: NovelcrafterStoryState;
    let saveScope: SaveDirtyScope;

    if (conflictPrompt.scope === "chapter") {
      const resolvedChapter = resolveChapterConflictKeepLocal(
        conflictPrompt.localChapter,
        conflictPrompt.serverChapter
      );
      coordinator.replaceServerMetaFromConflict(
        storyId,
        {
          version: conflictPrompt.serverStoryVersion,
          updatedAt: conflictPrompt.serverChapter.updatedAt,
        },
        [conflictPrompt.serverChapter]
      );
      const baseState = resolveBaseStateForChapter(
        latestStateRef,
        storyId,
        conflictPrompt.serverChapter
      );
      nextState = replaceOrAppendChapterInState(
        baseState,
        resolvedChapter,
        conflictPrompt.serverStoryVersion
      );
      saveScope = { kind: "chapter", chapterId: conflictPrompt.chapterId };
    } else {
      nextState = resolveConflictKeepLocal(conflictPrompt.localState, conflictPrompt.serverState);
      coordinator.replaceServerMetaFromConflict(
        storyId,
        {
          version: conflictPrompt.serverState.version,
          updatedAt: conflictPrompt.serverState.updatedAt,
        },
        conflictPrompt.serverState.chapters
      );
      saveScope = { kind: "full" };
    }

    if (latestStateRef.current.ownerStoryId === storyId) {
      latestStateRef.current = { ownerStoryId: storyId, state: nextState };
      setStoryState(nextState);
    }

    const saved = await executeCoordinatorSave(storyId, nextState, {
      epoch: coordinator.getEpoch(storyId),
      isManual: true,
      scope: saveScope,
      isConflictResolution: true,
    });
    if (!saved) {
      conflictLogger.error("executeConflictKeepLocal save returned false", { storyId });
      toast.error(t("novelcrafterConflictResolveFailed"));
      return false;
    }

    setConflictPrompt(null);
    toast.success(t("novelcrafterConflictResolvedToast"));
    return true;
  } catch (err: unknown) {
    conflictLogger.error("executeConflictKeepLocal failed:", err);
    toast.error(t("novelcrafterConflictResolveFailed"));
    return false;
  }
}

export async function executeConflictLoadServer(params: ConflictActionParams): Promise<boolean> {
  const {
    conflictPrompt,
    setConflictPrompt,
    coordinator,
    latestStateRef,
    dirtyStoryIdsRef,
    pendingDirtyScopeByStoryRef,
    setStoryState,
    setSaveStatus,
    t,
  } = params;
  if (!conflictPrompt) return false;

  const { storyId } = conflictPrompt;
  try {
    let nextState: NovelcrafterStoryState;
    if (conflictPrompt.scope === "chapter") {
      coordinator.replaceServerMetaFromConflict(
        storyId,
        {
          version: conflictPrompt.serverStoryVersion,
          updatedAt: conflictPrompt.serverChapter.updatedAt,
        },
        [conflictPrompt.serverChapter]
      );
      const baseState = resolveBaseStateForChapter(
        latestStateRef,
        storyId,
        conflictPrompt.serverChapter
      );
      nextState = replaceOrAppendChapterInState(
        baseState,
        conflictPrompt.serverChapter,
        conflictPrompt.serverStoryVersion
      );
    } else {
      nextState = conflictPrompt.serverState;
      coordinator.replaceServerMetaFromConflict(
        storyId,
        {
          version: nextState.version,
          updatedAt: nextState.updatedAt,
        },
        nextState.chapters
      );
    }

    await writeIdbStoryDraft(storyId, nextState, {
      baseVersion: nextState.version,
      dirty: false,
    });
    pendingDirtyScopeByStoryRef.current.delete(storyId);
    dirtyStoryIdsRef.current.delete(storyId);

    if (latestStateRef.current.ownerStoryId === storyId) {
      latestStateRef.current = { ownerStoryId: storyId, state: nextState };
      setStoryState(nextState);
      setSaveStatus("saved");
    }

    setConflictPrompt(null);
    toast.success(t("novelcrafterConflictResolvedToast"));
    return true;
  } catch (err: unknown) {
    conflictLogger.error("executeConflictLoadServer failed:", err);
    toast.error(t("novelcrafterConflictResolveFailed"));
    return false;
  }
}

export async function executeConflictSnapshotThenLoadServer(
  params: ConflictActionParams
): Promise<boolean> {
  const {
    conflictPrompt,
    setConflictPrompt,
    coordinator,
    latestStateRef,
    setStoryState,
    executeCoordinatorSave,
    t,
  } = params;
  if (!conflictPrompt) return false;

  const { storyId } = conflictPrompt;
  const snapshotLabel = t("novelcrafterSnapshotConflictBackupLabel");
  try {
    let nextState: NovelcrafterStoryState;
    let saveScope: SaveDirtyScope;

    if (conflictPrompt.scope === "chapter") {
      const resolvedChapter = resolveChapterConflictSnapshotThenLoadServer(
        conflictPrompt.localChapter,
        conflictPrompt.serverChapter,
        snapshotLabel
      );
      coordinator.replaceServerMetaFromConflict(
        storyId,
        {
          version: conflictPrompt.serverStoryVersion,
          updatedAt: conflictPrompt.serverChapter.updatedAt,
        },
        [conflictPrompt.serverChapter]
      );
      const baseState = resolveBaseStateForChapter(
        latestStateRef,
        storyId,
        conflictPrompt.serverChapter
      );
      nextState = replaceOrAppendChapterInState(
        baseState,
        resolvedChapter,
        conflictPrompt.serverStoryVersion
      );
      saveScope = { kind: "chapter", chapterId: conflictPrompt.chapterId };
    } else {
      nextState = resolveConflictSnapshotLocalThenLoadServer(
        conflictPrompt.localState,
        conflictPrompt.serverState,
        snapshotLabel
      );
      coordinator.replaceServerMetaFromConflict(
        storyId,
        {
          version: conflictPrompt.serverState.version,
          updatedAt: conflictPrompt.serverState.updatedAt,
        },
        conflictPrompt.serverState.chapters
      );
      saveScope = { kind: "full" };
    }

    if (latestStateRef.current.ownerStoryId === storyId) {
      latestStateRef.current = { ownerStoryId: storyId, state: nextState };
      setStoryState(nextState);
    }

    const saved = await executeCoordinatorSave(storyId, nextState, {
      epoch: coordinator.getEpoch(storyId),
      isManual: true,
      scope: saveScope,
      isConflictResolution: true,
    });
    if (!saved) {
      conflictLogger.error("executeConflictSnapshotThenLoadServer save returned false", {
        storyId,
      });
      toast.error(t("novelcrafterConflictResolveFailed"));
      return false;
    }

    setConflictPrompt(null);
    toast.success(t("novelcrafterConflictResolvedToast"));
    return true;
  } catch (err: unknown) {
    conflictLogger.error("executeConflictSnapshotThenLoadServer failed:", err);
    toast.error(t("novelcrafterConflictResolveFailed"));
    return false;
  }
}

export async function openConflictPromptFromSaveOutcome(params: {
  storyId: string;
  outcome: Extract<SaveExecutionOutcome, { status: "conflict" }>;
  coordinator: NovelcrafterSyncCoordinator;
  latestStateRef: MutableRefObject<StoryScopedState>;
  pendingDirtyScopeByStoryRef: MutableRefObject<Map<string, SaveDirtyScope>>;
  setConflictPrompt: Dispatch<SetStateAction<ConflictResolutionPromptState | null>>;
  setSaveStatus: Dispatch<SetStateAction<StorySaveStatus>>;
  cancelPendingSaveTimers: () => void;
  t: (key: TranslationKey) => string;
}): Promise<boolean> {
  const {
    storyId,
    outcome,
    coordinator,
    latestStateRef,
    pendingDirtyScopeByStoryRef,
    setConflictPrompt,
    setSaveStatus,
    cancelPendingSaveTimers,
    t,
  } = params;

  cancelPendingSaveTimers();
  try {
    if (outcome.conflictScope === "chapter" && outcome.serverChapter) {
      const chId = outcome.conflictChapterId || outcome.serverChapter.id;
      const localChapter =
        outcome.unsavedState.chapters.find((c) => c.id === chId) ??
        latestStateRef.current.state.chapters.find((c) => c.id === chId);
      if (localChapter) {
        const sanitizedServer = sanitizeStoryState(
          { ...outcome.unsavedState, chapters: [outcome.serverChapter] },
          t("novelcrafterDefaultChapterTitle")
        ).chapters[0];
        const serverChapter = sanitizedServer || outcome.serverChapter;
        const diffItems = buildChapterConflictSummary(localChapter, serverChapter);
        pendingDirtyScopeByStoryRef.current.delete(storyId);
        setConflictPrompt({
          storyId,
          scope: "chapter",
          chapterId: chId,
          chapterTitle: localChapter.title || serverChapter.title,
          localChapter,
          serverChapter,
          serverStoryVersion:
            outcome.serverStoryVersion ?? coordinator.getConfirmedVersion(storyId),
          diffItems,
        });
        if (latestStateRef.current.ownerStoryId === storyId) setSaveStatus("unsaved");
        return false;
      }
    }

    const serverState =
      outcome.serverState ??
      (await fetchRemoteStoryState(
        storyId,
        t("novelcrafterDefaultChapterTitle"),
        t("novelcrafterLoadError")
      ));
    const diffItems = buildStoryConflictSummary(outcome.unsavedState, serverState);
    pendingDirtyScopeByStoryRef.current.delete(storyId);
    setConflictPrompt({
      storyId,
      scope: "story",
      localState: outcome.unsavedState,
      serverState,
      diffItems,
    });
    if (latestStateRef.current.ownerStoryId === storyId) setSaveStatus("unsaved");
    return false;
  } catch (err: unknown) {
    conflictLogger.error("openConflictPromptFromSaveOutcome failed:", err);
    if (latestStateRef.current.ownerStoryId === storyId) setSaveStatus("error");
    toast.error(t("novelcrafterSaveError"));
    return false;
  }
}
