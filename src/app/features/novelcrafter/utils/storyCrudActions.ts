// /app/features/novelcrafter/utils/storyCrudActions.ts
import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import { resolveMaxStoryContextBudget } from "@/lib/features/novelcrafter/contextBudget";
import { shouldBlockAutosaveForStory } from "@/lib/features/novelcrafter/draftStorage";
import { removeIdbStoryDraft } from "@/lib/features/novelcrafter/indexedDbDraftStore";
import { buildPreviousChapterSummariesText } from "@/lib/features/novelcrafter/promptBuilder";
import type {
  NovelcrafterSyncCoordinator,
  SaveDirtyScope,
} from "@/lib/features/novelcrafter/storySyncCoordinator";
import type { StoryScopedState } from "@/lib/features/novelcrafter/streamTargetGuard";
import {
  createDefaultStoryState,
  type NovelcrafterChapter,
  type NovelcrafterStoryState,
} from "@/lib/features/novelcrafter/types";
import { confirm } from "@/lib/store/confirmStore";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import type { TranslationKey } from "@/lib/utils/translations";
import type { FrontendConversation } from "../../chat/hooks/useConversation";
import { spawnAndBindStoryConversation } from "../hooks/useNovelcrafterCatalog";

const crudLogger = logger.withContext("storyCrudActions");

type TranslateFn = (key: TranslationKey) => string;

export interface CreateStoryActionDeps {
  storiesRef: MutableRefObject<FrontendConversation[]>;
  latestStateRef: MutableRefObject<StoryScopedState>;
  loadErrorStoryIdRef: MutableRefObject<string | null>;
  dirtyStoryIdsRef: MutableRefObject<Set<string>>;
  cancelPendingSaveTimers: () => void;
  flushLocalDraftSync: (storyId: string, state: NovelcrafterStoryState) => void;
  executeCoordinatorSave: (
    storyId: string,
    state: NovelcrafterStoryState,
    opts?: { epoch?: number }
  ) => Promise<boolean>;
  coordinator: NovelcrafterSyncCoordinator;
  setStoryState: Dispatch<SetStateAction<NovelcrafterStoryState>>;
  createConversation: (opts: {
    title: string;
    model: string;
    projectId: null;
    onBeforeActivate: (newId: string) => void;
  }) => Promise<{ id?: string } | null>;
  t: TranslateFn;
}

export async function createNewStoryAction(deps: CreateStoryActionDeps): Promise<string | null> {
  const {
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
  } = deps;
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
    if (!newId) {
      throw new Error(t("novelcrafterCreateStoryError"));
    }
    await executeCoordinatorSave(newId, initialState, {
      epoch: coordinator.getEpoch(newId),
    });
    return newId;
  } catch (err: unknown) {
    crudLogger.error("createNewStoryAction failed:", err);
    toast.error(t("novelcrafterCreateStoryError"));
    return null;
  }
}

export interface DeleteStoryActionDeps {
  latestStateRef: MutableRefObject<StoryScopedState>;
  dirtyStoryIdsRef: MutableRefObject<Set<string>>;
  pendingDirtyScopeByStoryRef: MutableRefObject<Map<string, SaveDirtyScope>>;
  cancelPendingSaveTimers: () => void;
  clearLoadErrorForStory: (storyId: string) => void;
  deleteConversation: (id: string) => Promise<void>;
  t: TranslateFn;
}

export async function deleteStoryAction(storyId: string, deps: DeleteStoryActionDeps) {
  await confirm({
    title: deps.t("novelcrafterDeleteStoryConfirmTitle"),
    description: deps.t("novelcrafterDeleteStoryConfirmDesc"),
    variant: "danger",
    loadingLabel: deps.t("deletingConversation"),
    onConfirm: async () => {
      try {
        if (deps.latestStateRef.current.ownerStoryId === storyId) {
          deps.cancelPendingSaveTimers();
        }
        deps.dirtyStoryIdsRef.current.delete(storyId);
        deps.pendingDirtyScopeByStoryRef.current.delete(storyId);
        void removeIdbStoryDraft(storyId);
        deps.clearLoadErrorForStory(storyId);
        await deps.deleteConversation(storyId);
      } catch (err: unknown) {
        crudLogger.error("deleteStoryAction failed:", err);
        toast.error(deps.t("deleteFailed"));
        throw err;
      }
    },
  });
}

export interface RenameStoryActionDeps {
  renameConversation: (id: string, title: string) => Promise<void>;
  t: TranslateFn;
}

export async function renameStoryAction(
  storyId: string,
  newTitle: string,
  deps: RenameStoryActionDeps
) {
  const trimmed = newTitle.trim();
  if (!trimmed) {
    return;
  }
  try {
    await deps.renameConversation(storyId, trimmed);
  } catch (err: unknown) {
    crudLogger.error("renameStoryAction failed:", err);
    toast.error(deps.t("novelcrafterRenameStoryFailed"));
  }
}

export function deriveStoryContextMetrics(
  storyState: NovelcrafterStoryState,
  activeChapter: NovelcrafterChapter | undefined
): { previousChapterProseTail: string; previousChapterSummaries: string } {
  const maxStoryBudget = resolveMaxStoryContextBudget(
    storyState.selectedModel,
    storyState.routing,
    storyState.storyBible.storyFormat
  );
  const idx = storyState.chapters.findIndex((c) => c.id === activeChapter?.id);
  const previousChapterProseTail =
    idx > 0
      ? storyState.chapters[idx - 1]?.content?.slice(-maxStoryBudget.previousChapterTailChars) || ""
      : "";
  const previousChapterSummaries = buildPreviousChapterSummariesText(
    storyState.chapters,
    activeChapter?.id,
    maxStoryBudget.storySoFarChars
  );
  return { previousChapterProseTail, previousChapterSummaries };
}
