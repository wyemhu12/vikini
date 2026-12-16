// /app/features/novelcrafter/hooks/useNovelcrafterCatalog.ts
"use client";

import {
  useCallback,
  useEffect,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from "react";
import { useGemStore } from "../../gems/stores/useGemStore";
import { usePersonaStore } from "../../personas/stores/usePersonaStore";
import { MODEL_IDS } from "@/lib/utils/constants";
import { logger } from "@/lib/utils/logger";
import {
  DEFAULT_MAX_STATE_PAYLOAD_BYTES,
  enforceStatePayloadBudget,
  promoteUnsavedDraftToStory,
  reconcileStoryStateWithDraft,
} from "@/lib/features/novelcrafter/draftStorage";
import {
  migrateLegacyLocalStorageDraft,
  removeIdbStoryDraft,
  writeIdbStoryDraft,
} from "@/lib/features/novelcrafter/indexedDbDraftStore";
import { sanitizeStoryState } from "@/lib/features/novelcrafter/promptBuilder";
import {
  extractConflictServerPayload,
  extractDestructiveSaveRejection,
  isStaleChapterStateErrorResponse,
  isStaleStoryStateErrorResponse,
  type NovelcrafterSyncCoordinator,
  type SaveTransportResult,
} from "@/lib/features/novelcrafter/storySyncCoordinator";
import type { StoryScopedState } from "@/lib/features/novelcrafter/streamTargetGuard";
import type {
  NovelcrafterChapter,
  NovelcrafterChapterPatch,
  NovelcrafterStoryState,
} from "@/lib/features/novelcrafter/types";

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

export class StoryLoadError extends Error {
  readonly status: number;
  readonly code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "StoryLoadError";
    this.status = status;
    this.code = code;
  }
}

export async function fetchRemoteStoryState(
  conversationId: string,
  defaultChapterTitle: string,
  loadErrorMsg: string
): Promise<NovelcrafterStoryState> {
  const res = await fetch(
    `/api/novelcrafter/state?conversationId=${encodeURIComponent(conversationId)}`
  );
  if (!res.ok) {
    const errJson = (await res.json().catch(() => ({}))) as {
      error?: { message?: string; code?: string };
      code?: string;
    };
    throw new StoryLoadError(loadErrorMsg, res.status, errJson.error?.code || errJson.code);
  }
  const json = (await res.json()) as { data?: { state?: unknown }; state?: unknown };
  return sanitizeStoryState(json.data?.state ?? json.state, defaultChapterTitle);
}

export async function loadAndReconcileStoryState(params: {
  convId: string;
  defaultChapterTitle: string;
  loadErrorMsg: string;
  coordinator: NovelcrafterSyncCoordinator;
}) {
  const remoteState = await fetchRemoteStoryState(
    params.convId,
    params.defaultChapterTitle,
    params.loadErrorMsg
  );
  params.coordinator.seedServerMeta(
    params.convId,
    { version: remoteState.version, updatedAt: remoteState.updatedAt },
    remoteState.chapters
  );
  const localEnvelope = await migrateLegacyLocalStorageDraft(
    params.convId,
    params.defaultChapterTitle
  );
  const reconciled = reconcileStoryStateWithDraft(remoteState, localEnvelope);
  if (!reconciled.conflictDetected) {
    await writeIdbStoryDraft(params.convId, reconciled.state, {
      baseVersion: remoteState.version,
      dirty: reconciled.shouldSyncDraftToServer,
    });
  }
  return { ...reconciled, localDraftState: localEnvelope?.state ?? null, remoteState };
}

export async function spawnAndBindStoryConversation(params: {
  knownStoryIds: string[];
  stateToSeed: NovelcrafterStoryState;
  promoteUnsaved: boolean;
  defaultStoryTitle: string;
  coordinator: NovelcrafterSyncCoordinator;
  latestStateRef: MutableRefObject<StoryScopedState>;
  setStoryState: Dispatch<SetStateAction<NovelcrafterStoryState>>;
  createConversation: (opts: {
    title: string;
    model: string;
    projectId: null;
    onBeforeActivate: (newId: string) => void;
  }) => Promise<{ id?: string } | null>;
  /** Called when an unsaved draft is promoted into the newly created story (before it is activated). */
  onPromoted?: (newStoryId: string) => void;
}): Promise<string | null> {
  const {
    knownStoryIds,
    stateToSeed,
    promoteUnsaved,
    defaultStoryTitle,
    coordinator,
    latestStateRef,
    setStoryState,
    createConversation,
  } = params;
  return coordinator.ensureStory(knownStoryIds, async () => {
    const bindState = (newStoryId: string) => {
      if (promoteUnsaved) {
        const promoted = promoteUnsavedDraftToStory(newStoryId, stateToSeed, coordinator, {
          markSkipNextGet: true,
        });
        latestStateRef.current = { ownerStoryId: newStoryId, state: promoted };
        setStoryState(promoted);
        params.onPromoted?.(newStoryId);
        void writeIdbStoryDraft(newStoryId, promoted, { baseVersion: 1, dirty: true });
        void removeIdbStoryDraft(null);
      } else {
        coordinator.seedServerMeta(newStoryId, { version: 1, updatedAt: 0 });
        coordinator.markSkipInitialGet(newStoryId);
        latestStateRef.current = { ownerStoryId: newStoryId, state: stateToSeed };
        setStoryState(stateToSeed);
      }
    };
    const created = await createConversation({
      title: defaultStoryTitle,
      model: MODEL_IDS.NOVELCRAFTER,
      projectId: null,
      onBeforeActivate: bindState,
    });
    if (!created?.id) return null;
    if (latestStateRef.current.ownerStoryId !== created.id) bindState(created.id);
    return created.id;
  });
}

interface SaveFailureJson {
  error?: { message?: string; code?: string; retryAfterSeconds?: number };
}

async function parseCommonSaveHttpFailure(
  res: Response,
  fallbackErrorMsg: string,
  defaultChapterTitle: string
): Promise<
  { handled: true; result: SaveTransportResult } | { handled: false; json: Record<string, unknown> }
> {
  if (res.status === 429) {
    const retryHeader = Number(res.headers.get("Retry-After") || "3");
    const bodyJson = (await res.json().catch(() => ({}))) as SaveFailureJson;
    const retryAfterSeconds =
      bodyJson.error?.retryAfterSeconds || (Number.isFinite(retryHeader) ? retryHeader : 3);
    return { handled: true, result: { status: "rate_limited", retryAfterSeconds } };
  }
  if (res.status === 413) {
    return { handled: true, result: { status: "payload_too_large" } };
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.ok) return { handled: false, json };

  const destructiveRej = extractDestructiveSaveRejection(res.status, json);
  if (destructiveRej) {
    return {
      handled: true,
      result: {
        status: "destructive_rejected",
        previousChars: destructiveRej.previousChars,
        nextChars: destructiveRej.nextChars,
      },
    };
  }
  if (isStaleChapterStateErrorResponse(res.status, json)) {
    const payload = extractConflictServerPayload(json);
    const serverChapter =
      payload.serverChapter && typeof payload.serverChapter === "object"
        ? (payload.serverChapter as NovelcrafterChapter)
        : undefined;
    return {
      handled: true,
      result: {
        status: "conflict",
        ...(serverChapter ? { serverChapter } : {}),
        ...(payload.serverStoryVersion !== undefined
          ? { serverStoryVersion: payload.serverStoryVersion }
          : {}),
      },
    };
  }
  if (isStaleStoryStateErrorResponse(res.status, json)) {
    const payload = extractConflictServerPayload(json);
    const serverState =
      payload.serverState && typeof payload.serverState === "object"
        ? sanitizeStoryState(payload.serverState, defaultChapterTitle)
        : undefined;
    return {
      handled: true,
      result: { status: "conflict", ...(serverState ? { serverState } : {}) },
    };
  }
  const errObj =
    json.error && typeof json.error === "object"
      ? (json.error as SaveFailureJson["error"])
      : undefined;
  return {
    handled: true,
    result: { status: "error", message: errObj?.message || fallbackErrorMsg },
  };
}

export async function putStoryStateOnServer(
  storyId: string,
  preparedState: NovelcrafterStoryState,
  fallbackErrorMsg: string,
  options?: { allowDestructive?: boolean }
): Promise<SaveTransportResult> {
  const budgeted = enforceStatePayloadBudget(preparedState, DEFAULT_MAX_STATE_PAYLOAD_BYTES);
  if (!budgeted.fits) return { status: "payload_too_large" };

  try {
    const res = await fetch("/api/novelcrafter/state", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        conversationId: storyId,
        state: budgeted.state,
        ...(options?.allowDestructive ? { allowDestructive: true } : {}),
      }),
    });
    const parsed = await parseCommonSaveHttpFailure(
      res,
      fallbackErrorMsg,
      preparedState.chapters[0]?.title || "Chapter 1"
    );
    if (parsed.handled) return parsed.result;
    const dataObj = parsed.json.data as { state?: NovelcrafterStoryState } | undefined;
    const savedState =
      dataObj?.state || (parsed.json.state as NovelcrafterStoryState | undefined) || budgeted.state;
    return { status: "saved", savedState };
  } catch (err: unknown) {
    return { status: "error", message: err instanceof Error ? err.message : fallbackErrorMsg };
  }
}

export async function patchStoryChapterOnServer(
  storyId: string,
  chapterId: string,
  expectedVersion: number,
  chapter: NovelcrafterChapter,
  fallbackErrorMsg: string,
  options?: { allowDestructive?: boolean }
): Promise<SaveTransportResult> {
  const patch: NovelcrafterChapterPatch = {
    title: chapter.title,
    actTitle: chapter.actTitle ?? null,
    summary: chapter.summary ?? null,
    scenes: chapter.scenes,
    extraInstructions: chapter.extraInstructions,
    content: chapter.content,
    ...(chapter.feedbackItems !== undefined ? { feedbackItems: chapter.feedbackItems } : {}),
    ...(chapter.snapshots !== undefined ? { snapshots: chapter.snapshots } : {}),
    updatedAt: chapter.updatedAt,
  };
  const bodyString = JSON.stringify({
    conversationId: storyId,
    expectedVersion,
    patch,
    ...(options?.allowDestructive ? { allowDestructive: true } : {}),
  });
  if (new TextEncoder().encode(bodyString).byteLength > 512 * 1024) {
    return { status: "payload_too_large" };
  }
  try {
    const res = await fetch(`/api/novelcrafter/chapters/${encodeURIComponent(chapterId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: bodyString,
    });
    if (res.status === 404) return { status: "not_found" };
    const parsed = await parseCommonSaveHttpFailure(
      res,
      fallbackErrorMsg,
      chapter.title || "Chapter 1"
    );
    if (parsed.handled) return parsed.result;
    const data = parsed.json.data as
      | { chapter?: NovelcrafterChapter; storyVersion?: number; updatedAt?: number }
      | undefined;
    return {
      status: "chapter_saved",
      chapter: data?.chapter ?? { ...chapter, version: expectedVersion + 1 },
      storyVersion: data?.storyVersion ?? 1,
      updatedAt: data?.updatedAt ?? chapter.updatedAt,
    };
  } catch (err: unknown) {
    return { status: "error", message: err instanceof Error ? err.message : fallbackErrorMsg };
  }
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
