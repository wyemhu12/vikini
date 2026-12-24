// /app/features/novelcrafter/hooks/useNovelcrafterTrash.ts
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
  const validStoryIdRef = useRef<string | null>(validStoryId);
  const loadAbortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      loadAbortRef.current?.abort();
    };
  }, []);

  // Clear stale trash entries and abort pending loads whenever user switches stories.
  useEffect(() => {
    validStoryIdRef.current = validStoryId;
    loadAbortRef.current?.abort();
    loadAbortRef.current = null;
    setItems([]);
    setError(null);
    setBusyItemId(null);
    setLoading(false);
  }, [validStoryId]);

  const loadTrash = useCallback(
    async (storyIdOverride?: string | null) => {
      const targetStoryId = storyIdOverride ?? validStoryIdRef.current;
      loadAbortRef.current?.abort();
      if (!targetStoryId) {
        setItems([]);
        setError(null);
        setLoading(false);
        return;
      }
      const ac = new AbortController();
      loadAbortRef.current = ac;
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/novelcrafter/trash?conversationId=${encodeURIComponent(targetStoryId)}`,
          { cache: "no-store", signal: ac.signal }
        );
        const json = (await res.json().catch(() => null)) as TrashApiResponse<{
          items: TrashItemSummary[];
        }> | null;
        if (ac.signal.aborted || !mountedRef.current || validStoryIdRef.current !== targetStoryId) {
          return;
        }
        if (!res.ok || !json?.success || !json.data) {
          throw new Error(json?.error?.message || `Failed to load trash (${res.status})`);
        }
        setItems(json.data.items);
      } catch (err: unknown) {
        if (ac.signal.aborted || !mountedRef.current || validStoryIdRef.current !== targetStoryId) {
          return;
        }
        const msg = err instanceof Error ? err.message : t("novelcrafterTrashLoadFailed");
        trashHookLogger.error("Failed to load trash bin:", msg);
        setError(t("novelcrafterTrashLoadFailed"));
        toast.error(t("novelcrafterTrashLoadFailed"));
      } finally {
        if (loadAbortRef.current === ac) {
          loadAbortRef.current = null;
          if (mountedRef.current && validStoryIdRef.current === targetStoryId) {
            setLoading(false);
          }
        }
      }
    },
    [t]
  );

  const archiveItem = useCallback(
    async (
      itemType: "chapter" | "codex",
      item: NovelcrafterChapter | CodexEntry
    ): Promise<boolean> => {
      const targetStoryId = validStoryIdRef.current;
      if (!targetStoryId) {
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
            conversationId: targetStoryId,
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
        if (mountedRef.current && validStoryIdRef.current === targetStoryId) {
          setItems((prev) => [json.data!.item, ...prev.filter((x) => x.id !== json.data!.item.id)]);
        }
        toast.success(t("novelcrafterTrashMovedToast"));
        return true;
      } catch (err: unknown) {
        trashHookLogger.error("Failed to archive item to trash:", err);
        toast.error(t("novelcrafterTrashArchiveFailed"));
        return false;
      }
    },
    [t]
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

        if (!mountedRef.current || validStoryIdRef.current !== targetStoryId) {
          return true;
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
