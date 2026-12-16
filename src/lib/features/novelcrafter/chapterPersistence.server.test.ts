// @vitest-environment node
// /lib/features/novelcrafter/chapterPersistence.server.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => {
  process.env.DATA_ENCRYPTION_KEY =
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  return {
    getConversationMock: vi.fn(),
    invalidateConversationsCacheMock: vi.fn(),
    readLegacyStoryStateMock: vi.fn(),
    saveStoryStateMock: vi.fn(),
    storyRow: null as { version: number } | null,
    chapterRow: null as Record<string, unknown> | null,
    snapshotRows: [] as Array<Record<string, unknown>>,
    rpcCalls: [] as Array<{ fn: string; params: Record<string, unknown> }>,
    rpcMock: vi.fn(),
    loadAfterSaveStory: null as null | (() => void),
  };
});

vi.mock("@/lib/features/chat/conversations", () => ({
  getConversation: hoisted.getConversationMock,
}));

vi.mock("@/lib/core/cache", () => ({
  invalidateConversationsCache: hoisted.invalidateConversationsCacheMock,
}));

vi.mock("./legacyStoryStorage.server", () => ({
  readLegacyStoryState: hoisted.readLegacyStoryStateMock,
  backupCorruptedLegacyRow: vi.fn(),
}));

vi.mock("./storyPersistence.server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./storyPersistence.server")>();
  return {
    ...actual,
    saveStoryState: hoisted.saveStoryStateMock,
  };
});

vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: () => ({
    from: (table: string) => {
      if (table === "novelcrafter_stories") {
        return {
          select: () => ({
            eq: () => ({
              limit: () =>
                Promise.resolve({ data: hoisted.storyRow ? [hoisted.storyRow] : [], error: null }),
            }),
          }),
        };
      }
      if (table === "novelcrafter_chapters") {
        return {
          select: () => ({
            eq: () => ({
              eq: (col2: string, val2: string) => ({
                limit: () => {
                  const matched =
                    hoisted.chapterRow &&
                    (col2 !== "client_chapter_id" || hoisted.chapterRow.client_chapter_id === val2)
                      ? [hoisted.chapterRow]
                      : [];
                  return Promise.resolve({ data: matched, error: null });
                },
              }),
            }),
          }),
        };
      }
      if (table === "novelcrafter_snapshots") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                order: () => Promise.resolve({ data: hoisted.snapshotRows, error: null }),
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
    rpc: (fn: string, params: Record<string, unknown>) => {
      hoisted.rpcCalls.push({ fn, params });
      return hoisted.rpcMock(fn, params);
    },
  }),
}));

import {
  encryptChapterPayloadForRpc,
  encryptChapterSnapshotsForRpc,
  StaleStoryConflictError,
} from "./storyEncryption.server";
import { patchStoryChapter, StaleChapterConflictError } from "./chapterPersistence.server";
import { createDefaultStoryState } from "./types";

const CONVO_ID = "11111111-1111-4111-8111-111111111111";

describe("chapterPersistence.server (TC-P2-03)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hoisted.storyRow = null;
    hoisted.chapterRow = null;
    hoisted.snapshotRows = [];
    hoisted.rpcCalls = [];
    hoisted.getConversationMock.mockResolvedValue({
      id: CONVO_ID,
      userId: "writer@vikini.net",
      model: "vikini-novelcrafter",
    });
  });

  it("patches normalized chapter keeping existing snapshots when snapshots is omitted (p_snapshots = null)", async () => {
    const base = createDefaultStoryState("Chương 1");
    base.chapters[0].content = "Văn bản cũ.";
    base.chapters[0].snapshots = [
      { id: "s1", label: "Mốc 1", content: "Văn bản cũ.", wordCount: 3, createdAt: 100 },
    ];
    hoisted.storyRow = { version: 4 };
    hoisted.chapterRow = {
      ...encryptChapterPayloadForRpc(base.chapters[0], 0),
      version: 2,
    };
    hoisted.snapshotRows = encryptChapterSnapshotsForRpc("ch-1", base.chapters[0].snapshots).map(
      (s) => ({
        ...s,
      })
    );
    hoisted.rpcMock.mockResolvedValueOnce({
      data: { ok: true, chapterVersion: 3, storyVersion: 5 },
      error: null,
    });

    const result = await patchStoryChapter("writer@vikini.net", CONVO_ID, "ch-1", 2, {
      content: "Văn bản mới.",
    });

    expect(result.chapter.version).toBe(3);
    expect(result.storyVersion).toBe(5);
    expect(result.chapter.snapshots).toHaveLength(1);
    expect(hoisted.rpcCalls[0].params.p_snapshots).toBeNull();
  });

  it("bootstraps legacy v5 story preserving exact version so nc_patch_chapter_atomic bumps v5 -> v6 cleanly, and recovers on concurrent STALE_STORY_STATE bootstrap race", async () => {
    const legacyState = createDefaultStoryState("Chương 1");
    legacyState.version = 5;
    legacyState.chapters[0].id = "ch-1";
    legacyState.chapters[0].version = 1;
    legacyState.chapters[0].content = "Bản cũ v5";

    hoisted.readLegacyStoryStateMock.mockResolvedValueOnce({
      version: 5,
      corrupted: false,
      previousChars: 15,
      state: legacyState,
    });
    // Simulate concurrent tab winning bootstrap race (throws StaleStoryConflictError), then table has migrated row!
    hoisted.saveStoryStateMock.mockImplementationOnce(async () => {
      hoisted.storyRow = { version: 5 };
      hoisted.chapterRow = {
        ...encryptChapterPayloadForRpc(legacyState.chapters[0], 0),
        version: 1,
      };
      throw new StaleStoryConflictError(legacyState);
    });
    hoisted.rpcMock.mockResolvedValueOnce({
      data: { ok: true, chapterVersion: 2, storyVersion: 6 },
      error: null,
    });

    const res = await patchStoryChapter("writer@vikini.net", CONVO_ID, "ch-1", 1, {
      content: "Bản mới từ Tab 2",
    });

    expect(hoisted.saveStoryStateMock).toHaveBeenCalledWith(
      "writer@vikini.net",
      CONVO_ID,
      legacyState,
      expect.objectContaining({ allowDestructive: true, preserveLegacyVersion: true })
    );
    expect(res.storyVersion).toBe(6);
    expect(res.chapter.version).toBe(2);
  });

  it("rejects stale chapter version with serverChapter, destructive >90% drop, and cross-user IDOR", async () => {
    const base = createDefaultStoryState("Chương 1");
    base.chapters[0].content = "A".repeat(2500);
    hoisted.storyRow = { version: 3 };
    hoisted.chapterRow = { ...encryptChapterPayloadForRpc(base.chapters[0], 0), version: 2 };

    await expect(
      patchStoryChapter("writer@vikini.net", CONVO_ID, "ch-1", 1, { content: "X" })
    ).rejects.toBeInstanceOf(StaleChapterConflictError);

    await expect(
      patchStoryChapter("writer@vikini.net", CONVO_ID, "ch-1", 2, { content: "X" })
    ).rejects.toMatchObject({ code: "DESTRUCTIVE_SAVE_REJECTED", statusCode: 409 });

    await expect(
      patchStoryChapter("writer@vikini.net", CONVO_ID, "nonexistent", 1, { content: "X" })
    ).rejects.toMatchObject({ statusCode: 404 });

    hoisted.getConversationMock.mockResolvedValueOnce({
      id: CONVO_ID,
      userId: "attacker@vikini.net",
      model: "vikini-novelcrafter",
    });
    await expect(
      patchStoryChapter("writer@vikini.net", CONVO_ID, "ch-1", 1, { content: "X" })
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
