// /app/features/novelcrafter/hooks/useNovelcrafterCatalog.ts
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useGemStore } from "../../gems/stores/useGemStore";
import { usePersonaStore } from "../../personas/stores/usePersonaStore";
import { logger } from "@/lib/utils/logger";

export {
  StoryLoadError,
  fetchRemoteStoryState,
  loadAndReconcileStoryState,
  spawnAndBindStoryConversation,
  putStoryStateOnServer,
  patchStoryChapterOnServer,
} from "../utils/storyTransportApi";

const catalogLogger = logger.withContext("useNovelcrafterCatalog");

export interface ClientGemItem {
  id: string;
  name: string;
  description?: string;
  icon?: string | null;
  color?: string | null;
}

export interface ClientPersonaItem {
  id: string;
  name: string;
  description?: string;
  tone?: string;
  icon?: string | null;
  color?: string | null;
}

export function useNovelcrafterCatalog(isAuthed: boolean) {
  const isGemModalOpen = useGemStore((s) => s.isOpen);
  const isPersonaModalOpen = usePersonaStore((s) => s.isOpen);
  const [gems, setGems] = useState<ClientGemItem[]>([]);
  const [personas, setPersonas] = useState<ClientPersonaItem[]>([]);
  const abortControllerRef = useRef<AbortController | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);

  const cancelPending = useCallback(() => {
    if (retryTimerRef.current !== null) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      cancelPending();
    };
  }, [cancelPending]);

  const refreshCatalog = useCallback(async () => {
    if (!isAuthed) return;
    cancelPending();
    const ac = new AbortController();
    abortControllerRef.current = ac;

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      if (ac.signal.aborted || !isMountedRef.current) return;
      try {
        const [gemsRes, personasRes] = await Promise.all([
          fetch("/api/gems", { signal: ac.signal }),
          fetch("/api/personas", { signal: ac.signal }),
        ]);
        if (ac.signal.aborted || !isMountedRef.current) return;
        if (gemsRes.ok) {
          const gJson = (await gemsRes.json()) as {
            data?: { gems?: ClientGemItem[] };
            gems?: ClientGemItem[];
          };
          if (!ac.signal.aborted && isMountedRef.current) {
            setGems(gJson.data?.gems || gJson.gems || []);
          }
        }
        if (personasRes.ok) {
          const pJson = (await personasRes.json()) as {
            data?: { personas?: ClientPersonaItem[] };
            personas?: ClientPersonaItem[];
          };
          if (!ac.signal.aborted && isMountedRef.current) {
            setPersonas(pJson.data?.personas || pJson.personas || []);
          }
        }
        if (gemsRes.ok && personasRes.ok) {
          if (abortControllerRef.current === ac) abortControllerRef.current = null;
          return;
        }
      } catch (err: unknown) {
        if (
          ac.signal.aborted ||
          !isMountedRef.current ||
          (err instanceof Error && err.name === "AbortError")
        ) {
          return;
        }
        catalogLogger.warn(`Failed to fetch gems/personas (attempt ${attempt}):`, err);
      }
      if (attempt < 3 && !ac.signal.aborted && isMountedRef.current) {
        await new Promise<void>((resolve) => {
          const finish = () => {
            if (retryTimerRef.current !== null) {
              clearTimeout(retryTimerRef.current);
              retryTimerRef.current = null;
            }
            resolve();
          };
          if (ac.signal.aborted) {
            resolve();
            return;
          }
          ac.signal.addEventListener("abort", finish, { once: true });
          retryTimerRef.current = setTimeout(() => {
            ac.signal.removeEventListener("abort", finish);
            retryTimerRef.current = null;
            resolve();
          }, attempt * 600);
        });
      }
    }
    if (abortControllerRef.current === ac) abortControllerRef.current = null;
  }, [isAuthed, cancelPending]);

  useEffect(() => {
    void refreshCatalog();
  }, [refreshCatalog, isGemModalOpen, isPersonaModalOpen]);

  return { gems, personas, refreshCatalog };
}
