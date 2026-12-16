// /app/features/novelcrafter/hooks/useStoryBibleMutators.ts
"use client";

import { useCallback } from "react";
import type { NovelcrafterStoryState, StoryBible } from "@/lib/features/novelcrafter/types";

type CommitStateChangeFn = (
  updater: (prev: NovelcrafterStoryState) => NovelcrafterStoryState,
  options?: { immediate?: boolean; skipSave?: boolean }
) => void;

export function useStoryBibleMutators(commitStateChange: CommitStateChangeFn) {
  const updateStoryBible = useCallback(
    (patch: Partial<StoryBible>) => {
      commitStateChange((prev) => ({
        ...prev,
        storyBible: { ...prev.storyBible, ...patch },
      }));
    },
    [commitStateChange]
  );

  return {
    updateStoryBible,
  };
}
