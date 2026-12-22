// /lib/features/novelcrafter/storySyncProtocol.ts
// Dirty-scope merging, transport contracts, and server conflict/rejection payload parsers.

import {
  STALE_CHAPTER_STATE_MESSAGE,
  STALE_STORY_STATE_MESSAGE,
  type NovelcrafterChapter,
  type NovelcrafterStoryState,
} from "./types";

export const SERVER_SYNC_DEBOUNCE_MS = 3000 as const;
export const MAX_CONSECUTIVE_CONFLICT_RECOVERIES = 2 as const;

export type StorySaveStatus = "saved" | "saving" | "unsaved" | "error";

export type SaveDirtyScope = { kind: "full" } | { kind: "chapter"; chapterId: string };

export function mergeSaveDirtyScopes(a: SaveDirtyScope, b: SaveDirtyScope): SaveDirtyScope {
  if (a.kind === "full" || b.kind === "full") {
    return { kind: "full" };
  }
  return a.chapterId === b.chapterId ? a : { kind: "full" };
}

export type SaveTransportResult =
  | { status: "saved"; savedState: NovelcrafterStoryState }
  | {
      status: "chapter_saved";
      chapter: NovelcrafterChapter;
      storyVersion: number;
      updatedAt: number;
    }
  | { status: "not_found" }
  | { status: "rate_limited"; retryAfterSeconds: number }
  | {
      status: "conflict";
      serverState?: NovelcrafterStoryState;
      serverChapter?: NovelcrafterChapter;
      serverStoryVersion?: number;
    }
  | { status: "destructive_rejected"; previousChars: number; nextChars: number }
  | { status: "payload_too_large" }
  | { status: "error"; message: string };

export type SaveExecutionOutcome =
  | {
      status: "saved";
      version: number;
      updatedAt: number;
      ackedSnapshotUpdatedAt: number;
      chapterVersions?: Record<string, number>;
    }
  | { status: "rate_limited"; retryAfterMs: number; unflushedScope?: SaveDirtyScope }
  | {
      status: "conflict";
      unsavedState: NovelcrafterStoryState;
      newEpoch: number;
      canAutoRecover: boolean;
      conflictScope: "story" | "chapter";
      conflictChapterId?: string;
      serverState?: NovelcrafterStoryState;
      serverChapter?: NovelcrafterChapter;
      serverStoryVersion?: number;
    }
  | {
      status: "destructive_rejected";
      previousChars: number;
      nextChars: number;
      unsavedState: NovelcrafterStoryState;
      unflushedScope?: SaveDirtyScope;
    }
  | { status: "superseded" }
  | { status: "payload_too_large" }
  | { status: "error"; message: string; unflushedScope?: SaveDirtyScope };

export interface ServerStoryMeta {
  version: number;
  updatedAt: number;
}

function getNestedErrorRecord(body: unknown): {
  record: Record<string, unknown>;
  nestedError: Record<string, unknown> | null;
  code: string;
  message: string;
} | null {
  if (!body || typeof body !== "object") return null;
  const record = body as Record<string, unknown>;
  const nestedError =
    record.error && typeof record.error === "object"
      ? (record.error as Record<string, unknown>)
      : null;
  const code =
    typeof nestedError?.code === "string"
      ? nestedError.code
      : typeof record.code === "string"
        ? record.code
        : "";
  const message =
    typeof nestedError?.message === "string"
      ? nestedError.message
      : typeof record.message === "string"
        ? record.message
        : "";
  return { record, nestedError, code, message };
}

export function isStaleStoryStateErrorResponse(status: number, body: unknown): boolean {
  if (status !== 400 && status !== 409) return false;
  const parsed = getNestedErrorRecord(body);
  if (!parsed) return false;
  return parsed.code === "STALE_STORY_STATE" || parsed.message.includes(STALE_STORY_STATE_MESSAGE);
}

export function isStaleChapterStateErrorResponse(status: number, body: unknown): boolean {
  if (status !== 409) return false;
  const parsed = getNestedErrorRecord(body);
  if (!parsed) return false;
  return (
    parsed.code === "STALE_CHAPTER_STATE" || parsed.message.includes(STALE_CHAPTER_STATE_MESSAGE)
  );
}

export function extractDestructiveSaveRejection(
  status: number,
  body: unknown
): { previousChars: number; nextChars: number } | null {
  if (status !== 409) return null;
  const parsed = getNestedErrorRecord(body);
  if (!parsed || parsed.code !== "DESTRUCTIVE_SAVE_REJECTED") return null;
  const prev =
    typeof parsed.record.previousChars === "number"
      ? parsed.record.previousChars
      : typeof parsed.nestedError?.previousChars === "number"
        ? parsed.nestedError.previousChars
        : 0;
  const next =
    typeof parsed.record.nextChars === "number"
      ? parsed.record.nextChars
      : typeof parsed.nestedError?.nextChars === "number"
        ? parsed.nestedError.nextChars
        : 0;
  return { previousChars: prev, nextChars: next };
}

export function extractConflictServerPayload(body: unknown): {
  serverState?: unknown;
  serverChapter?: unknown;
  serverStoryVersion?: number;
} {
  const parsed = getNestedErrorRecord(body);
  if (!parsed) return {};
  const serverState = parsed.nestedError?.serverState ?? parsed.record.serverState;
  const serverChapter = parsed.nestedError?.serverChapter ?? parsed.record.serverChapter;
  const rawVer = parsed.nestedError?.serverStoryVersion ?? parsed.record.serverStoryVersion;
  const serverStoryVersion =
    typeof rawVer === "number" && Number.isFinite(rawVer) ? Math.floor(rawVer) : undefined;
  return { serverState, serverChapter, serverStoryVersion };
}

export interface LoadCheckCoordinator {
  consumeSkipInitialGet(storyId: string): boolean;
  isCandidateNewStoryId(storyId: string): boolean;
}

export function shouldApplyRemoteStoryLoad(params: {
  storyId: string;
  coordinator: LoadCheckCoordinator;
  currentOwnerStoryId: string | null;
}): { shouldFetch: boolean; shouldPromoteUnsaved: boolean } {
  const { storyId, coordinator, currentOwnerStoryId } = params;
  if (coordinator.consumeSkipInitialGet(storyId)) {
    return { shouldFetch: false, shouldPromoteUnsaved: false };
  }
  if (currentOwnerStoryId === null && coordinator.isCandidateNewStoryId(storyId)) {
    return { shouldFetch: false, shouldPromoteUnsaved: true };
  }
  return { shouldFetch: true, shouldPromoteUnsaved: false };
}

export function resolveSaveFailurePresentation(
  outcome: SaveExecutionOutcome,
  isManual: boolean
): {
  nextSaveStatus: StorySaveStatus;
  shouldShowErrorToast: boolean;
  shouldTrimPayloadAndRetry: boolean;
  shouldRunConflictRecovery: boolean;
} {
  const base = {
    nextSaveStatus: "error" as StorySaveStatus,
    shouldShowErrorToast: false,
    shouldTrimPayloadAndRetry: false,
    shouldRunConflictRecovery: false,
  };
  if (outcome.status === "saved") return { ...base, nextSaveStatus: "saved" };
  if (
    outcome.status === "superseded" ||
    outcome.status === "rate_limited" ||
    outcome.status === "destructive_rejected"
  ) {
    return { ...base, nextSaveStatus: "unsaved" };
  }
  if (outcome.status === "conflict") {
    return {
      ...base,
      nextSaveStatus: outcome.canAutoRecover ? "saving" : "error",
      shouldShowErrorToast: !outcome.canAutoRecover && isManual,
      shouldRunConflictRecovery: outcome.canAutoRecover,
    };
  }
  if (outcome.status === "payload_too_large") {
    return { ...base, shouldShowErrorToast: isManual, shouldTrimPayloadAndRetry: true };
  }
  return { ...base, shouldShowErrorToast: isManual };
}
