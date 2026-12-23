// /app/features/novelcrafter/hooks/useNovelcrafterTrash.ts
"use client";

import { useCallback, useEffect, useState } from "react";
import type { CodexEntry } from "@/lib/features/novelcrafter/codexSchemas";
import type { TrashItemSummary } from "@/lib/features/novelcrafter/trashSchemas";
import type {
  NovelcrafterChapter,
  NovelcrafterStoryState,
} from "@/lib/features/novelcrafter/types";
import { confirm } from "@/lib/store/confirmStore";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import type { TranslationKey } from "@/lib/utils/translations";

const trashHookLogger = logger.withContext("useNovelcrafterTrash");

interface UseNovelcrafterTrashParams {
  validStoryId: string | null;
  saveNow: (options?: { isManual?: boolean }) => Promise<boolean>;
  syncRestoredServerState: (targetStoryId: string, savedState: NovelcrafterStoryState) => void;
  t: (key: TranslationKey) => string;
}

interface TrashApiResponse<T> {
  success?: boolean;
  data?: T;
  error?: { message?: string; code?: string };
}

export function useNovelcrafterTrash({
  validStoryId,
  saveNow,
  syncRestoredServerState,
  t,
}: UseNovelcrafterTrashParams) {
  const [items, setItems] = useState<TrashItemSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [isEmptying, setIsEmptying] = useState(false);

  // Clear stale trash entries whenever user switches stories.
  useEffect(() => {
    setItems([]);
    setError(null);
    setBusyItemId(null);
  }, [validStoryId]);

  const loadTrash = useCallback(
    async (storyIdOverride?: string | null) => {
      const targetStoryId = storyIdOverride ?? validStoryId;
      if (!targetStoryId) {
        setItems([]);
        setError(null);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/novelcrafter/trash?conversationId=${encodeURIComponent(targetStoryId)}`,
          { cache: "no-store" }
        );
        const json = (await res.json().catch(() => null)) as TrashApiResponse<{
          items: TrashItemSummary[];
        }> | null;
        if (!res.ok || !json?.success || !json.data) {
          throw new Error(json?.error?.message || `Failed to load trash (${res.status})`);
        }
        setItems(json.data.items);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : t("novelcrafterTrashLoadFailed");
        trashHookLogger.error("Failed to load trash bin:", msg);
        setError(t("novelcrafterTrashLoadFailed"));
        toast.error(t("novelcrafterTrashLoadFailed"));
      } finally {
        setLoading(false);
      }
    },
    [validStoryId, t]
  );

  const archiveItem = useCallback(
    async (
      itemType: "chapter" | "codex",
      item: NovelcrafterChapter | CodexEntry
    ): Promise<boolean> => {
      if (!validStoryId) {
        // Unsaved local draft story has no server row yet; allow local deletion directly.
        return true;
      }
      try {
        const res = await fetch("/api/novelcrafter/trash", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({
            action: "trash",
            conversationId: validStoryId,
            itemType,
            item,
          }),
        });
        const json = (await res.json().catch(() => null)) as TrashApiResponse<{
          item: TrashItemSummary;
        }> | null;
        if (!res.ok || !json?.success || !json.data) {
          throw new Error(json?.error?.message || `Archive failed (${res.status})`);
        }
        setItems((prev) => [json.data!.item, ...prev.filter((x) => x.id !== json.data!.item.id)]);
        toast.success(t("novelcrafterTrashMovedToast"));
        return true;
      } catch (err: unknown) {
        trashHookLogger.error("Failed to archive item to trash:", err);
        toast.error(t("novelcrafterTrashArchiveFailed"));
        return false;
      }
    },
    [validStoryId, t]
  );

  const archiveChapterToTrash = useCallback(
    (chapter: NovelcrafterChapter) => archiveItem("chapter", chapter),
    [archiveItem]
  );

  const archiveCodexToTrash = useCallback(
    (entry: CodexEntry) => archiveItem("codex", entry),
    [archiveItem]
  );

  const restoreTrashItem = useCallback(
    async (trashItemId: string): Promise<boolean> => {
      const targetStoryId = validStoryId;
      if (!targetStoryId || busyItemId !== null || isEmptying) return false;

      setBusyItemId(trashItemId);
      try {
        const flushed = await saveNow({ isManual: true });
        if (!flushed) {
          toast.error(t("novelcrafterTrashRestoreSaveFailed"));
          return false;
        }

        const res = await fetch("/api/novelcrafter/trash", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({
            action: "restore",
            conversationId: targetStoryId,
            trashItemId,
          }),
        });
        const json = (await res.json().catch(() => null)) as TrashApiResponse<{
          state: NovelcrafterStoryState;
        }> | null;
        if (!res.ok || !json?.success || !json.data?.state) {
          if (json?.error?.code === "TRASH_RESTORE_LIMIT_REACHED") {
            toast.error(t("novelcrafterTrashRestoreLimitReached"));
            return false;
          }
          if (res.status === 409) {
            toast.error(t("novelcrafterTrashRestoreConflict"));
            return false;
          }
          throw new Error(json?.error?.message || `Restore failed (${res.status})`);
        }

        syncRestoredServerState(targetStoryId, json.data.state);
        setItems((prev) => prev.filter((item) => item.id !== trashItemId));
        toast.success(t("novelcrafterTrashRestoredToast"));
        return true;
      } catch (err: unknown) {
        trashHookLogger.error("Failed to restore trash item:", err);
        toast.error(t("novelcrafterTrashRestoreFailed"));
        return false;
      } finally {
        setBusyItemId(null);
      }
    },
    [validStoryId, busyItemId, isEmptying, saveNow, syncRestoredServerState, t]
  );

  const permanentlyDeleteTrashItem = useCallback(
    async (trashItemId: string): Promise<boolean> => {
      const targetStoryId = validStoryId;
      if (!targetStoryId || busyItemId !== null || isEmptying) return false;

      const confirmed = await confirm({
        title: t("novelcrafterTrashDeleteConfirmTitle"),
        description: t("novelcrafterTrashDeleteConfirmDesc"),
        variant: "danger",
      });
      if (!confirmed) return false;

      setBusyItemId(trashItemId);
      try {
        const res = await fetch(
          `/api/novelcrafter/trash?conversationId=${encodeURIComponent(targetStoryId)}&id=${encodeURIComponent(trashItemId)}`,
          { method: "DELETE", cache: "no-store" }
        );
        const json = (await res.json().catch(() => null)) as TrashApiResponse<{
          deletedCount: number;
        }> | null;
        if (!res.ok || !json?.success) {
          throw new Error(json?.error?.message || `Delete failed (${res.status})`);
        }
        setItems((prev) => prev.filter((item) => item.id !== trashItemId));
        toast.success(t("novelcrafterTrashDeletedToast"));
        return true;
      } catch (err: unknown) {
        trashHookLogger.error("Failed to permanently delete trash item:", err);
        toast.error(t("novelcrafterTrashDeleteFailed"));
        return false;
      } finally {
        setBusyItemId(null);
      }
    },
    [validStoryId, busyItemId, isEmptying, t]
  );

  const emptyTrash = useCallback(async (): Promise<boolean> => {
    const targetStoryId = validStoryId;
    if (!targetStoryId || items.length === 0 || busyItemId !== null || isEmptying) return false;

    const confirmed = await confirm({
      title: t("novelcrafterTrashEmptyConfirmTitle"),
      description: t("novelcrafterTrashEmptyConfirmDesc"),
      variant: "danger",
    });
    if (!confirmed) return false;

    setIsEmptying(true);
    try {
      const res = await fetch(
        `/api/novelcrafter/trash?conversationId=${encodeURIComponent(targetStoryId)}&all=true`,
        { method: "DELETE", cache: "no-store" }
      );
      const json = (await res.json().catch(() => null)) as TrashApiResponse<{
        deletedCount: number;
      }> | null;
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || `Empty trash failed (${res.status})`);
      }
      setItems([]);
      toast.success(t("novelcrafterTrashEmptiedToast"));
      return true;
    } catch (err: unknown) {
      trashHookLogger.error("Failed to empty trash bin:", err);
      toast.error(t("novelcrafterTrashEmptyFailed"));
      return false;
    } finally {
      setIsEmptying(false);
    }
  }, [validStoryId, items.length, busyItemId, isEmptying, t]);

  return {
    items,
    loading,
    error,
    busyItemId,
    isEmptying,
    loadTrash,
    archiveChapterToTrash,
    archiveCodexToTrash,
    restoreTrashItem,
    permanentlyDeleteTrashItem,
    emptyTrash,
  };
}
