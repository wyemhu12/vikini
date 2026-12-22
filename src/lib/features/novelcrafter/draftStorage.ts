// /lib/features/novelcrafter/draftStorage.ts
// Synchronous localStorage fallback & barrel re-exporting pure payloadBudget + draftReconciler modules.

import { logger } from "@/lib/utils/logger";
import { sanitizeStoryState } from "./promptBuilder";
import type { NovelcrafterSyncCoordinator } from "./storySyncCoordinator";
import { createDefaultStoryState, type NovelcrafterStoryState } from "./types";
import type { NovelcrafterLocalDraftEnvelope } from "./draftReconciler";

export * from "./payloadBudget";
export * from "./draftReconciler";

function warnDraftStorage(op: string, err: unknown): void {
  logger.warn(`[draftStorage] ${op} failed`, err instanceof Error ? err.name : "unknown");
}

export const DRAFT_STORAGE_PREFIX = "vikini:novelcrafter:draft:" as const;
export const UNSAVED_DRAFT_STORAGE_KEY = "vikini:novelcrafter:draft:unsaved" as const;
export const DRAFT_LRU_INDEX_KEY = "vikini:novelcrafter:draft-lru" as const;
export const MAX_CACHED_STORY_DRAFTS = 5 as const;
export const LOCAL_DRAFT_THROTTLE_MS = 300 as const;

function getSafeStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage ?? null;
  } catch {
    // Expected in restricted privacy modes or sandboxed iframes where localStorage throws.
    return null;
  }
}

export function getDraftStorageKey(storyId: string | null | undefined): string {
  const trimmed = typeof storyId === "string" ? storyId.trim() : "";
  return trimmed ? `${DRAFT_STORAGE_PREFIX}${trimmed}` : UNSAVED_DRAFT_STORAGE_KEY;
}

function updateDraftLruIndex(storage: Storage, storyId: string): void {
  try {
    const raw = storage.getItem(DRAFT_LRU_INDEX_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    const currentList = Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
      : [];
    const deduped = [storyId, ...currentList.filter((id) => id !== storyId)];
    const kept = deduped.slice(0, MAX_CACHED_STORY_DRAFTS);
    for (const oldStoryId of deduped.slice(MAX_CACHED_STORY_DRAFTS)) {
      storage.removeItem(getDraftStorageKey(oldStoryId));
    }
    storage.setItem(DRAFT_LRU_INDEX_KEY, JSON.stringify(kept));
  } catch (err: unknown) {
    warnDraftStorage("updateDraftLruIndex", err);
  }
}

export function writeLocalStoryDraft(
  storyId: string | null | undefined,
  state: NovelcrafterStoryState,
  options: { baseVersion: number; dirty: boolean }
): boolean {
  const storage = getSafeStorage();
  if (!storage) return false;
  const trimmedId = typeof storyId === "string" ? storyId.trim() : "";
  const envelope: NovelcrafterLocalDraftEnvelope = {
    baseVersion: Math.max(1, Math.trunc(options.baseVersion)),
    dirty: Boolean(options.dirty),
    savedAt: Date.now(),
    state,
  };
  try {
    storage.setItem(getDraftStorageKey(trimmedId || null), JSON.stringify(envelope));
    if (trimmedId) updateDraftLruIndex(storage, trimmedId);
    return true;
  } catch (err: unknown) {
    warnDraftStorage("writeLocalStoryDraft", err);
    return false;
  }
}

export function readLocalStoryDraft(
  storyId: string | null | undefined,
  defaultChapterTitle = "Chapter 1"
): NovelcrafterLocalDraftEnvelope | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(getDraftStorageKey(storyId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const record = parsed as Record<string, unknown>;
    if (!record.state || typeof record.state !== "object") return null;
    const sanitizedState = sanitizeStoryState(record.state, defaultChapterTitle);
    const baseVersion =
      typeof record.baseVersion === "number" && Number.isFinite(record.baseVersion)
        ? Math.max(1, Math.trunc(record.baseVersion))
        : sanitizedState.version;
    return {
      baseVersion,
      dirty: typeof record.dirty === "boolean" ? record.dirty : false,
      savedAt:
        typeof record.savedAt === "number" && Number.isFinite(record.savedAt)
          ? record.savedAt
          : sanitizedState.updatedAt,
      state: sanitizedState,
    };
  } catch (err: unknown) {
    warnDraftStorage("readLocalStoryDraft", err);
    return null;
  }
}

export function removeLocalStoryDraft(storyId: string | null | undefined): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    const trimmedId = typeof storyId === "string" ? storyId.trim() : "";
    storage.removeItem(getDraftStorageKey(trimmedId || null));
    if (trimmedId) {
      const raw = storage.getItem(DRAFT_LRU_INDEX_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          storage.setItem(
            DRAFT_LRU_INDEX_KEY,
            JSON.stringify(parsed.filter((id) => id !== trimmedId))
          );
        }
      }
    }
  } catch (err: unknown) {
    warnDraftStorage("removeLocalStoryDraft", err);
  }
}

export function markLocalDraftSynced(
  storyId: string,
  ackedServerVersion: number,
  ackedSnapshotUpdatedAt: number,
  ackedServerUpdatedAt: number
): NovelcrafterLocalDraftEnvelope | null {
  const current = readLocalStoryDraft(storyId);
  if (!current) return null;
  const hasNewerUnflushedEdits = current.state.updatedAt > ackedSnapshotUpdatedAt;
  const nextUpdatedAt = hasNewerUnflushedEdits
    ? Math.max(current.state.updatedAt, ackedServerUpdatedAt + 1)
    : ackedServerUpdatedAt;
  writeLocalStoryDraft(
    storyId,
    { ...current.state, version: ackedServerVersion, updatedAt: nextUpdatedAt },
    { baseVersion: ackedServerVersion, dirty: hasNewerUnflushedEdits }
  );
  return readLocalStoryDraft(storyId);
}

export function promoteUnsavedDraftToStory(
  newStoryId: string,
  unsavedState: NovelcrafterStoryState,
  coordinator: NovelcrafterSyncCoordinator,
  options?: { markSkipNextGet?: boolean }
): NovelcrafterStoryState {
  const promotedState: NovelcrafterStoryState = {
    ...unsavedState,
    version: Math.max(1, unsavedState.version),
    updatedAt: Math.max(unsavedState.updatedAt, Date.now()),
  };
  coordinator.seedServerMeta(newStoryId, {
    version: 1,
    updatedAt: Math.max(0, promotedState.updatedAt - 1),
  });
  if (options?.markSkipNextGet !== false) coordinator.markSkipInitialGet(newStoryId);
  writeLocalStoryDraft(newStoryId, promotedState, { baseVersion: 1, dirty: true });
  removeLocalStoryDraft(null);
  return promotedState;
}

export function resolveStoryLoadFailureState(params: {
  storyId: string;
  defaultChapterTitle: string;
}): { ownerStoryId: string; state: NovelcrafterStoryState } {
  const localEnvelope = readLocalStoryDraft(params.storyId, params.defaultChapterTitle);
  return {
    ownerStoryId: params.storyId,
    state: localEnvelope
      ? localEnvelope.state
      : createDefaultStoryState(params.defaultChapterTitle),
  };
}
