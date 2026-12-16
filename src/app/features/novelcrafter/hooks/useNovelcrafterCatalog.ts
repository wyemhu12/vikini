// /app/features/novelcrafter/hooks/useNovelcrafterCatalog.ts
"use client";

import { useCallback, useEffect, useState } from "react";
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

  const refreshCatalog = useCallback(async () => {
    if (!isAuthed) return;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const [gemsRes, personasRes] = await Promise.all([
          fetch("/api/gems"),
          fetch("/api/personas"),
        ]);
        if (gemsRes.ok) {
          const gJson = (await gemsRes.json()) as {
            data?: { gems?: ClientGemItem[] };
            gems?: ClientGemItem[];
          };
          setGems(gJson.data?.gems || gJson.gems || []);
        }
        if (personasRes.ok) {
          const pJson = (await personasRes.json()) as {
            data?: { personas?: ClientPersonaItem[] };
            personas?: ClientPersonaItem[];
          };
          setPersonas(pJson.data?.personas || pJson.personas || []);
        }
        if (gemsRes.ok && personasRes.ok) return;
      } catch (err: unknown) {
        catalogLogger.warn(`Failed to fetch gems/personas (attempt ${attempt}):`, err);
      }
      if (attempt < 3) await new Promise((r) => setTimeout(r, attempt * 600));
    }
  }, [isAuthed]);

  useEffect(() => {
    void refreshCatalog();
  }, [refreshCatalog, isGemModalOpen, isPersonaModalOpen]);

  return { gems, personas, refreshCatalog };
}
