// /lib/features/novelcrafter/indexedDbDraftStore.ts
// Native IndexedDB offline draft store (LRU 20, memory fallback for Safari Private/Quota/SSR, legacy localStorage migration).

import { logger } from "@/lib/utils/logger";
import {
  getDraftStorageKey,
  readLocalStoryDraft,
  removeLocalStoryDraft,
  UNSAVED_DRAFT_STORAGE_KEY,
  writeLocalStoryDraft,
  type NovelcrafterLocalDraftEnvelope,
} from "./draftStorage";
import { sanitizeStoryState } from "./promptBuilder";
import { createDefaultStoryState, type NovelcrafterStoryState } from "./types";

const idbDraftLogger = logger.withContext("indexedDbDraftStore");

export const IDB_DRAFT_DB_NAME = "vikini-novelcrafter-drafts" as const;
export const IDB_DRAFT_DB_VERSION = 1 as const;
export const IDB_DRAFT_STORE_NAME = "drafts" as const;
export const MAX_IDB_CACHED_DRAFTS = 20 as const;

export interface DraftWriteResult {
  ok: boolean;
  storage: "idb" | "memory" | "none";
  quotaExceeded: boolean;
}

interface StoredIdbDraftRecord {
  key: string;
  storyId: string | null;
  baseVersion: number;
  dirty: boolean;
  savedAt: number;
  state: NovelcrafterStoryState;
}

const memoryFallbackMap = new Map<string, StoredIdbDraftRecord>();
const writeSeqByKey = new Map<string, number>();
let openDbPromise: Promise<IDBDatabase | null> | null = null;
let cachedDb: IDBDatabase | null = null;

function bumpWriteSeq(key: string): number {
  const next = (writeSeqByKey.get(key) ?? 0) + 1;
  writeSeqByKey.set(key, next);
  return next;
}

export function _resetIndexedDbDraftStoreForTests(): void {
  if (cachedDb) {
    try {
      cachedDb.close();
    } catch {
      // Ignore test cleanup errors
    }
  }
  cachedDb = null;
  openDbPromise = null;
  memoryFallbackMap.clear();
  writeSeqByKey.clear();
}

function getTrimmedStoryId(storyId: string | null | undefined): string {
  return typeof storyId === "string" ? storyId.trim() : "";
}

function isQuotaOrPrivateModeError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = (err as { name?: unknown }).name;
  return name === "QuotaExceededError" || name === "InvalidStateError" || name === "SecurityError";
}

function writeMemoryFallback(record: StoredIdbDraftRecord): void {
  memoryFallbackMap.set(record.key, record);
  if (!record.storyId) return;
  const storyEntries = Array.from(memoryFallbackMap.values())
    .filter((entry) => entry.key !== UNSAVED_DRAFT_STORAGE_KEY)
    .sort((a, b) => b.savedAt - a.savedAt);
  for (const stale of storyEntries.slice(MAX_IDB_CACHED_DRAFTS)) {
    memoryFallbackMap.delete(stale.key);
  }
}

function getIndexedDbFactory(): IDBFactory | null {
  if (typeof window === "undefined") return null;
  try {
    return window.indexedDB ?? null;
  } catch {
    // Expected in restricted privacy modes or environments without IndexedDB access.
    return null;
  }
}

function isClosedDbError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const rec = err as { name?: string; message?: string };
  return (
    rec.name === "InvalidStateError" ||
    (typeof rec.message === "string" && /closing|closed/i.test(rec.message))
  );
}

function resetCachedDbIfClosed(db: IDBDatabase, err: unknown): void {
  if (isClosedDbError(err) && cachedDb === db) {
    cachedDb = null;
    openDbPromise = null;
  }
}

async function openDraftDatabase(): Promise<{
  db: IDBDatabase | null;
  quotaOrPrivateError: boolean;
}> {
  const idb = getIndexedDbFactory();
  if (!idb) return { db: null, quotaOrPrivateError: false };
  if (cachedDb) return { db: cachedDb, quotaOrPrivateError: false };
  if (!openDbPromise) {
    openDbPromise = new Promise<IDBDatabase | null>((resolve, reject) => {
      try {
        const req = idb.open(IDB_DRAFT_DB_NAME, IDB_DRAFT_DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_DRAFT_STORE_NAME)) {
            const store = db.createObjectStore(IDB_DRAFT_STORE_NAME, { keyPath: "key" });
            store.createIndex("savedAt", "savedAt", { unique: false });
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          db.onversionchange = () => {
            db.close();
            if (cachedDb === db) cachedDb = null;
            openDbPromise = null;
          };
          cachedDb = db;
          resolve(db);
        };
        req.onerror = () => {
          openDbPromise = null;
          reject(req.error ?? new Error("Failed to open IndexedDB"));
        };
        req.onblocked = () => {
          openDbPromise = null;
          resolve(null);
        };
      } catch (err: unknown) {
        openDbPromise = null;
        reject(err);
      }
    });
  }
  try {
    const db = await openDbPromise;
    return { db, quotaOrPrivateError: false };
  } catch (err: unknown) {
    return { db: null, quotaOrPrivateError: isQuotaOrPrivateModeError(err) };
  }
}

function normalizeRecordToEnvelope(
  record: StoredIdbDraftRecord,
  defaultChapterTitle: string
): NovelcrafterLocalDraftEnvelope | null {
  if (!record || !record.state || typeof record.state !== "object") return null;
  const sanitized = sanitizeStoryState(record.state, defaultChapterTitle);
  const baseVersion =
    typeof record.baseVersion === "number" && Number.isFinite(record.baseVersion)
      ? Math.max(1, Math.trunc(record.baseVersion))
      : sanitized.version;
  return {
    baseVersion,
    dirty: Boolean(record.dirty),
    savedAt:
      typeof record.savedAt === "number" && Number.isFinite(record.savedAt)
        ? record.savedAt
        : sanitized.updatedAt,
    state: sanitized,
  };
}

async function putRecordToIdb(db: IDBDatabase, record: StoredIdbDraftRecord): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_DRAFT_STORE_NAME, "readwrite");
    const store = tx.objectStore(IDB_DRAFT_STORE_NAME);
    store.put(record);
    if (record.storyId) {
      const getAllReq = store.getAll();
      getAllReq.onsuccess = () => {
        const all = Array.isArray(getAllReq.result)
          ? (getAllReq.result as StoredIdbDraftRecord[])
          : [];
        const storyEntries = all
          .filter((entry) => entry && entry.key !== UNSAVED_DRAFT_STORAGE_KEY)
          .sort((a, b) => b.savedAt - a.savedAt);
        for (const stale of storyEntries.slice(MAX_IDB_CACHED_DRAFTS)) {
          store.delete(stale.key);
        }
      };
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB write failed"));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB write aborted"));
  });
}

export async function writeIdbStoryDraft(
  storyId: string | null | undefined,
  state: NovelcrafterStoryState,
  options: { baseVersion: number; dirty: boolean; savedAt?: number }
): Promise<DraftWriteResult> {
  if (typeof window === "undefined") {
    return { ok: false, storage: "none", quotaExceeded: false };
  }
  const trimmedId = getTrimmedStoryId(storyId);
  const key = getDraftStorageKey(trimmedId || null);
  const mySeq = bumpWriteSeq(key);
  const record: StoredIdbDraftRecord = {
    key,
    storyId: trimmedId || null,
    baseVersion: Math.max(1, Math.trunc(options.baseVersion)),
    dirty: Boolean(options.dirty),
    savedAt: options.savedAt ?? Date.now(),
    state,
  };

  const { db, quotaOrPrivateError } = await openDraftDatabase();
  if ((writeSeqByKey.get(key) ?? 0) !== mySeq) {
    return { ok: false, storage: "none", quotaExceeded: false };
  }
  if (!db) {
    writeMemoryFallback(record);
    return { ok: true, storage: "memory", quotaExceeded: quotaOrPrivateError };
  }

  try {
    await putRecordToIdb(db, record);
    if ((writeSeqByKey.get(key) ?? 0) === mySeq) {
      memoryFallbackMap.delete(key);
    }
    return { ok: true, storage: "idb", quotaExceeded: false };
  } catch (err: unknown) {
    resetCachedDbIfClosed(db, err);
    if ((writeSeqByKey.get(key) ?? 0) === mySeq) {
      writeMemoryFallback(record);
    }
    return { ok: true, storage: "memory", quotaExceeded: isQuotaOrPrivateModeError(err) };
  }
}

export async function readIdbStoryDraft(
  storyId: string | null | undefined,
  defaultChapterTitle = "Chapter 1"
): Promise<NovelcrafterLocalDraftEnvelope | null> {
  if (typeof window === "undefined") return null;
  const key = getDraftStorageKey(storyId);
  const memRecord = memoryFallbackMap.get(key);
  let idbRecord: StoredIdbDraftRecord | undefined;

  const { db } = await openDraftDatabase();
  if (db) {
    try {
      idbRecord = await new Promise<StoredIdbDraftRecord | undefined>((resolve, reject) => {
        const tx = db.transaction(IDB_DRAFT_STORE_NAME, "readonly");
        const req = tx.objectStore(IDB_DRAFT_STORE_NAME).get(key);
        req.onsuccess = () => resolve(req.result as StoredIdbDraftRecord | undefined);
        req.onerror = () => reject(req.error ?? new Error("IndexedDB read failed"));
      });
    } catch (err: unknown) {
      resetCachedDbIfClosed(db, err);
      idbDraftLogger.warn("IndexedDB read failed", err instanceof Error ? err.name : "unknown");
      idbRecord = undefined;
    }
  }

  const chosen =
    memRecord && idbRecord
      ? memRecord.savedAt >= idbRecord.savedAt
        ? memRecord
        : idbRecord
      : (memRecord ?? idbRecord);
  return chosen ? normalizeRecordToEnvelope(chosen, defaultChapterTitle) : null;
}

export async function removeIdbStoryDraft(storyId: string | null | undefined): Promise<void> {
  const key = getDraftStorageKey(storyId);
  const mySeq = bumpWriteSeq(key);
  memoryFallbackMap.delete(key);
  removeLocalStoryDraft(storyId);
  if (typeof window === "undefined") return;

  const { db } = await openDraftDatabase();
  if (!db || (writeSeqByKey.get(key) ?? 0) !== mySeq) return;
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_DRAFT_STORE_NAME, "readwrite");
      tx.objectStore(IDB_DRAFT_STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB delete failed"));
    });
  } catch (err: unknown) {
    resetCachedDbIfClosed(db, err);
    idbDraftLogger.warn("IndexedDB delete failed", err instanceof Error ? err.name : "unknown");
  }
}

export async function migrateLegacyLocalStorageDraft(
  storyId: string | null | undefined,
  defaultChapterTitle = "Chapter 1"
): Promise<NovelcrafterLocalDraftEnvelope | null> {
  const [legacy, existing] = await Promise.all([
    Promise.resolve(readLocalStoryDraft(storyId, defaultChapterTitle)),
    readIdbStoryDraft(storyId, defaultChapterTitle),
  ]);
  if (!legacy) return existing;

  if (!existing || legacy.savedAt > existing.savedAt) {
    const res = await writeIdbStoryDraft(storyId, legacy.state, {
      baseVersion: legacy.baseVersion,
      dirty: legacy.dirty,
      savedAt: legacy.savedAt,
    });
    if (res.storage === "idb") {
      removeLocalStoryDraft(storyId);
    }
    return legacy;
  }

  removeLocalStoryDraft(storyId);
  return existing;
}

export async function markIdbDraftSynced(
  storyId: string,
  ackedServerVersion: number,
  ackedSnapshotUpdatedAt: number,
  ackedServerUpdatedAt: number,
  chapterVersions?: Record<string, number>
): Promise<NovelcrafterLocalDraftEnvelope | null> {
  const key = getDraftStorageKey(storyId);
  let seqBeforeRead = writeSeqByKey.get(key) ?? 0;
  let current = await readIdbStoryDraft(storyId);
  const hadFirstRace = (writeSeqByKey.get(key) ?? 0) !== seqBeforeRead;
  if (hadFirstRace) {
    // Re-read once so concurrent typing advances baseVersion instead of leaving it stale.
    seqBeforeRead = writeSeqByKey.get(key) ?? 0;
    current = await readIdbStoryDraft(storyId);
  }
  const racedAgain = (writeSeqByKey.get(key) ?? 0) !== seqBeforeRead;
  if (racedAgain) return null;
  if (!current) {
    removeLocalStoryDraft(storyId);
    return null;
  }

  const hasNewerUnflushedEdits = hadFirstRace || current.state.updatedAt > ackedSnapshotUpdatedAt;
  const nextBaseVersion = Math.max(current.baseVersion, ackedServerVersion);
  const nextUpdatedAt = hasNewerUnflushedEdits
    ? Math.max(current.state.updatedAt, ackedServerUpdatedAt + 1)
    : ackedServerUpdatedAt;
  const nextChapters = chapterVersions
    ? current.state.chapters.map((ch) =>
        chapterVersions[ch.id] !== undefined
          ? { ...ch, version: Math.max(ch.version ?? 1, chapterVersions[ch.id]) }
          : ch
      )
    : current.state.chapters;
  const nextState: NovelcrafterStoryState = {
    ...current.state,
    version: nextBaseVersion,
    updatedAt: nextUpdatedAt,
    chapters: nextChapters,
  };
  await writeIdbStoryDraft(storyId, nextState, {
    baseVersion: nextBaseVersion,
    dirty: hasNewerUnflushedEdits,
  });
  removeLocalStoryDraft(storyId);
  return {
    baseVersion: nextBaseVersion,
    dirty: hasNewerUnflushedEdits,
    savedAt: Date.now(),
    state: nextState,
  };
}

export function flushIdbDraftFireAndForget(
  storyId: string | null | undefined,
  state: NovelcrafterStoryState,
  options: { baseVersion: number; dirty: boolean }
): boolean {
  if (typeof window === "undefined") return false;
  const trimmedId = getTrimmedStoryId(storyId);
  const key = getDraftStorageKey(trimmedId || null);
  bumpWriteSeq(key);
  writeMemoryFallback({
    key,
    storyId: trimmedId || null,
    baseVersion: Math.max(1, Math.trunc(options.baseVersion)),
    dirty: Boolean(options.dirty),
    savedAt: Date.now(),
    state,
  });
  if (getIndexedDbFactory()) {
    void writeIdbStoryDraft(storyId, state, options);
    return true;
  }
  return writeLocalStoryDraft(storyId, state, options);
}

export async function resolveStoryLoadFailureStateAsync(params: {
  storyId: string;
  defaultChapterTitle: string;
}): Promise<{ ownerStoryId: string; state: NovelcrafterStoryState }> {
  const envelope = await migrateLegacyLocalStorageDraft(params.storyId, params.defaultChapterTitle);
  return {
    ownerStoryId: params.storyId,
    state: envelope ? envelope.state : createDefaultStoryState(params.defaultChapterTitle),
  };
}
