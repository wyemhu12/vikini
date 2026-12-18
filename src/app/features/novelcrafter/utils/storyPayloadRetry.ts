// /app/features/novelcrafter/utils/storyPayloadRetry.ts
import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import { toast } from "@/lib/store/toastStore";
import { enforceStatePayloadBudget } from "@/lib/features/novelcrafter/draftStorage";
import type {
  NovelcrafterSyncCoordinator,
  SaveDirtyScope,
} from "@/lib/features/novelcrafter/storySyncCoordinator";
import type { StoryScopedState } from "@/lib/features/novelcrafter/streamTargetGuard";
import type { NovelcrafterStoryState } from "@/lib/features/novelcrafter/types";
import type { TranslationKey } from "@/lib/utils/translations";

export const FALLBACK_TRIM_PAYLOAD_BYTES = 1_500_000;

export type ExecuteCoordinatorSaveFn = (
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

export async function tryTrimPayloadAndRetry(params: {
  storyId: string;
  stateToSave: NovelcrafterStoryState;
  isManual?: boolean;
  allowDestructive?: boolean;
  coordinator: NovelcrafterSyncCoordinator;
  latestStateRef: MutableRefObject<StoryScopedState>;
  setStoryState: Dispatch<SetStateAction<NovelcrafterStoryState>>;
  executeSave: ExecuteCoordinatorSaveFn;
  t: (key: TranslationKey) => string;
}): Promise<{ retried: boolean; saved: boolean }> {
  const {
    storyId,
    stateToSave,
    isManual,
    allowDestructive,
    coordinator,
    latestStateRef,
    setStoryState,
    executeSave,
    t,
  } = params;

  const latestSourceState =
    latestStateRef.current.ownerStoryId === storyId ? latestStateRef.current.state : stateToSave;
  const trimmed = enforceStatePayloadBudget(latestSourceState, FALLBACK_TRIM_PAYLOAD_BYTES);

  const anyTrimmed =
    trimmed.trimmedHistoryCount > 0 ||
    trimmed.trimmedWorkshopCount > 0 ||
    trimmed.trimmedSnapshotCount > 0 ||
    trimmed.trimmedFeedbackCount > 0;

  if (trimmed.fits && anyTrimmed) {
    if (latestStateRef.current.ownerStoryId === storyId) {
      latestStateRef.current = { ownerStoryId: storyId, state: trimmed.state };
      setStoryState(trimmed.state);
    }
    const saved = await executeSave(storyId, trimmed.state, {
      epoch: coordinator.getEpoch(storyId),
      isManual,
      isRetryAfterTrim: true,
      scope: { kind: "full" },
      allowDestructive: allowDestructive || trimmed.trimmedWorkshopCount > 0 ? true : undefined,
    });
    return { retried: true, saved };
  }

  toast.error(t("novelcrafterPayloadTooLargeError"));
  return { retried: false, saved: false };
}
