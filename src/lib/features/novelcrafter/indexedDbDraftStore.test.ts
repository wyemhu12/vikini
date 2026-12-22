// /lib/features/novelcrafter/indexedDbDraftStore.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDraftStorageKey, readLocalStoryDraft, writeLocalStoryDraft } from "./draftStorage";
import {
  _resetIndexedDbDraftStoreForTests,
  flushIdbDraftFireAndForget,
  markIdbDraftSynced,
  MAX_IDB_CACHED_DRAFTS,
  migrateLegacyLocalStorageDraft,
  readIdbStoryDraft,
  removeIdbStoryDraft,
  resolveStoryLoadFailureStateAsync,
  writeIdbStoryDraft,
} from "./indexedDbDraftStore";
import { createDefaultStoryState } from "./types";

function installMockIndexedDb(options?: { openErrorName?: string; putErrorName?: string }) {
  const records = new Map<string, { key: string; savedAt: number; [k: string]: unknown }>();

  const makeReq = <T>(exec: () => T, errName?: string) => {
    const req: {
      result: T | undefined;
      error: Error | null;
      onsuccess: null | (() => void);
      onerror: null | (() => void);
      onupgradeneeded?: () => void;
      onblocked?: () => void;
    } = {
      result: undefined,
      error: null,
      onsuccess: null,
      onerror: null,
    };
    queueMicrotask(() => {
      if (errName) {
        const e = new Error(errName);
        e.name = errName;
        req.error = e;
        req.onerror?.();
        return;
      }
      try {
        req.result = exec();
        req.onupgradeneeded?.();
        req.onsuccess?.();
      } catch (err: unknown) {
        req.error = err instanceof Error ? err : new Error("IDB failure");
        req.onerror?.();
      }
    });
    return req;
  };

  const mockDb = {
    objectStoreNames: { contains: () => false },
    createObjectStore: () => ({ createIndex: vi.fn() }),
    close: vi.fn(),
    onversionchange: null as null | (() => void),
    transaction: () => {
      const tx = {
        error: null as Error | null,
        oncomplete: null as null | (() => void),
        onerror: null as null | (() => void),
        onabort: null as null | (() => void),
        objectStore: () => ({
          put: (rec: { key: string; savedAt: number }) => {
            if (options?.putErrorName) {
              const e = new Error(options.putErrorName);
              e.name = options.putErrorName;
              tx.error = e;
              queueMicrotask(() => tx.onerror?.());
              return;
            }
            records.set(rec.key, structuredClone(rec));
          },
          get: (key: string) => makeReq(() => records.get(key)),
          getAll: () =>
            makeReq(() => {
              const items = Array.from(records.values());
              queueMicrotask(() => {
                if (!tx.error) tx.oncomplete?.();
              });
              return items;
            }),
          delete: (key: string) => {
            records.delete(key);
            queueMicrotask(() => {
              if (!tx.error) tx.oncomplete?.();
            });
          },
        }),
      };
      queueMicrotask(() => {
        if (!tx.error) tx.oncomplete?.();
      });
      return tx;
    },
  };

  const factory = {
    open: () => makeReq(() => mockDb, options?.openErrorName),
  };

  Object.defineProperty(window, "indexedDB", {
    value: factory,
    configurable: true,
  });

  return { records };
}

describe("indexedDbDraftStore (TC-P2-05)", () => {
  const origDescriptor = Object.getOwnPropertyDescriptor(window, "indexedDB");

  beforeEach(() => {
    window.localStorage.clear();
    _resetIndexedDbDraftStoreForTests();
  });

  afterEach(() => {
    _resetIndexedDbDraftStoreForTests();
    if (origDescriptor) {
      Object.defineProperty(window, "indexedDB", origDescriptor);
    } else {
      delete (window as { indexedDB?: unknown }).indexedDB;
    }
  });

  it("stores drafts, enforces LRU 20 eviction, removes drafts everywhere, and migrates legacy localStorage drafts", async () => {
    const { records } = installMockIndexedDb();

    // Write 21 stories -> oldest evicted
    for (let i = 1; i <= MAX_IDB_CACHED_DRAFTS + 1; i += 1) {
      const state = createDefaultStoryState(`Chương ${i}`);
      state.chapters[0].content = `Nội dung ${i}`;
      const res = await writeIdbStoryDraft(`story-${i}`, state, {
        baseVersion: 1,
        dirty: true,
        savedAt: 1000 + i,
      });
      expect(res).toEqual({ ok: true, storage: "idb", quotaExceeded: false });
    }

    expect(records.has(getDraftStorageKey("story-1"))).toBe(false);
    expect(records.has(getDraftStorageKey(`story-${MAX_IDB_CACHED_DRAFTS + 1}`))).toBe(true);

    // Legacy localStorage newer than IDB wins & clears localStorage after migration
    const legacyState = createDefaultStoryState("Chương mới");
    legacyState.chapters[0].content = "Bản nháp legacy mới hơn";
    writeLocalStoryDraft("story-migrate", legacyState, { baseVersion: 2, dirty: true });
    const migrated = await migrateLegacyLocalStorageDraft("story-migrate", "Mặc định");
    expect(migrated?.state.chapters[0].content).toBe("Bản nháp legacy mới hơn");
    expect(readLocalStoryDraft("story-migrate")).toBeNull();
    const fromIdb = await readIdbStoryDraft("story-migrate");
    expect(fromIdb?.state.chapters[0].content).toBe("Bản nháp legacy mới hơn");

    // markIdbDraftSynced clears dirty flag and removes any remaining legacy entry
    const synced = await markIdbDraftSynced(
      "story-migrate",
      3,
      legacyState.updatedAt,
      legacyState.updatedAt + 50
    );
    expect(synced?.dirty).toBe(false);
    expect(synced?.baseVersion).toBe(3);

    // removeIdbStoryDraft wipes IDB, memory fallback, and localStorage
    await removeIdbStoryDraft("story-migrate");
    expect(await readIdbStoryDraft("story-migrate")).toBeNull();
  });

  it("NP-P2-05: falls back cleanly to in-memory store on Safari Private Mode / QuotaExceededError and SSR/missing IDB", async () => {
    installMockIndexedDb({ openErrorName: "InvalidStateError" });
    const state = createDefaultStoryState("Chương 1");
    state.chapters[0].content = "Bản nháp ẩn danh";

    const res = await writeIdbStoryDraft("private-1", state, { baseVersion: 1, dirty: true });
    expect(res).toEqual({ ok: true, storage: "memory", quotaExceeded: true });

    const readBack = await readIdbStoryDraft("private-1");
    expect(readBack?.state.chapters[0].content).toBe("Bản nháp ẩn danh");

    _resetIndexedDbDraftStoreForTests();
    installMockIndexedDb({ putErrorName: "QuotaExceededError" });
    const putErrRes = await writeIdbStoryDraft("quota-1", state, { baseVersion: 1, dirty: true });
    expect(putErrRes).toEqual({ ok: true, storage: "memory", quotaExceeded: true });

    // resolveStoryLoadFailureStateAsync falls back to IDB/legacy or clean default
    const failureState = await resolveStoryLoadFailureStateAsync({
      storyId: "quota-1",
      defaultChapterTitle: "Chương 1",
    });
    expect(failureState.ownerStoryId).toBe("quota-1");
    expect(failureState.state.chapters[0].content).toBe("Bản nháp ẩn danh");

    // Fire-and-forget works even when indexedDB is missing
    Object.defineProperty(window, "indexedDB", { value: undefined, configurable: true });
    expect(flushIdbDraftFireAndForget("sync-1", state, { baseVersion: 1, dirty: true })).toBe(true);
  });

  it("TC-W2-13: aborts markIdbDraftSynced before deleting localStorage draft when a newer write intervenes", async () => {
    installMockIndexedDb();
    const initial = createDefaultStoryState("Chương 1");
    initial.chapters[0].content = "Bản cũ";
    await writeIdbStoryDraft("race-1", initial, { baseVersion: 1, dirty: true, savedAt: 100 });

    const newerLocal = createDefaultStoryState("Chương 1");
    newerLocal.chapters[0].content = "Bản mới gõ xen ngang";
    writeLocalStoryDraft("race-1", newerLocal, { baseVersion: 1, dirty: true });

    const syncPromise = markIdbDraftSynced("race-1", 2, initial.updatedAt, initial.updatedAt + 10);
    // Simulate a newer fire-and-forget write happening while readIdbStoryDraft is in flight
    flushIdbDraftFireAndForget("race-1", newerLocal, { baseVersion: 1, dirty: true });

    const res = await syncPromise;
    expect(res).toBeNull();
    // Legacy localStorage draft MUST NOT have been wiped by the stale markIdbDraftSynced call
    expect(readLocalStoryDraft("race-1")?.state.chapters[0].content).toBe("Bản mới gõ xen ngang");
    const latest = await readIdbStoryDraft("race-1");
    expect(latest?.dirty).toBe(true);
    expect(latest?.state.chapters[0].content).toBe("Bản mới gõ xen ngang");
  });
});
