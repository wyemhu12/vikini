// @vitest-environment node
// /lib/features/novelcrafter/storyPersistence.server.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => {
  process.env.DATA_ENCRYPTION_KEY =
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

  return {
    getConversationMock: vi.fn(),
    invalidateConversationsCacheMock: vi.fn(),
    storedMessages: [] as Array<{
      id: string;
      conversation_id: string;
      role: string;
      content: string;
      meta: Record<string, unknown>;
      created_at: string;
    }>,
    storiesTable: [] as Array<Record<string, unknown>>,
    chaptersTable: [] as Array<Record<string, unknown>>,
    codexTable: [] as Array<Record<string, unknown>>,
    snapshotsTable: [] as Array<Record<string, unknown>>,
    historyTable: [] as Array<Record<string, unknown>>,
    rpcCalls: [] as Array<{ fn: string; params: Record<string, unknown> }>,
    forceConcurrentStaleRace: false,
  };
});

vi.mock("@/lib/features/chat/conversations", () => ({
  getConversation: hoisted.getConversationMock,
}));

vi.mock("@/lib/core/cache", () => ({
  invalidateConversationsCache: hoisted.invalidateConversationsCacheMock,
}));

function makeTableQuery(getRows: () => Array<Record<string, unknown>>) {
  let filterConvId: string | null = null;
  const builder = {
    select: () => builder,
    eq: (col: string, val: string) => {
      if (col === "conversation_id") filterConvId = val;
      return builder;
    },
    limit: (n: number) => {
      const list = filterConvId
        ? getRows().filter((r) => r.conversation_id === filterConvId)
        : getRows();
      return Promise.resolve({ data: list.slice(0, n), error: null });
    },
    order: () => {
      const list = filterConvId
        ? getRows().filter((r) => r.conversation_id === filterConvId)
        : getRows();
      return Promise.resolve({ data: list, error: null });
    },
  };
  return builder;
}

vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: () => ({
    from: (table: string) => {
      if (table === "messages") {
        return {
          select: () => ({
            eq: (_c1: string, convId: string) => ({
              eq: (_c2: string, typeVal: string) => ({
                order: () =>
                  Promise.resolve({
                    data: hoisted.storedMessages.filter(
                      (m) => m.conversation_id === convId && m.meta?.novelcrafterType === typeVal
                    ),
                    error: null,
                  }),
              }),
            }),
          }),
          insert: (row: {
            conversation_id: string;
            role: string;
            content: string;
            meta: Record<string, unknown>;
          }) => {
            hoisted.storedMessages.unshift({
              id: `msg-${hoisted.storedMessages.length + 1}`,
              conversation_id: row.conversation_id,
              role: row.role,
              content: row.content,
              meta: row.meta,
              created_at: new Date().toISOString(),
            });
            return Promise.resolve({ data: null, error: null });
          },
        };
      }
      if (table === "novelcrafter_stories") return makeTableQuery(() => hoisted.storiesTable);
      if (table === "novelcrafter_chapters") return makeTableQuery(() => hoisted.chaptersTable);
      if (table === "novelcrafter_codex_entries") return makeTableQuery(() => hoisted.codexTable);
      if (table === "novelcrafter_snapshots") return makeTableQuery(() => hoisted.snapshotsTable);
      if (table === "novelcrafter_history_cards") return makeTableQuery(() => hoisted.historyTable);
      return {};
    },
    rpc: (fn: string, params: Record<string, unknown>) => {
      hoisted.rpcCalls.push({ fn, params });
      if (fn !== "nc_save_story_atomic") {
        return Promise.resolve({ data: { ok: false, code: "NOT_FOUND" }, error: null });
      }
      if (hoisted.forceConcurrentStaleRace) {
        return Promise.resolve({ data: { ok: false, code: "STALE_STORY_STATE" }, error: null });
      }

      const convId = String(params.p_conversation_id);
      const storyPayload = params.p_story as Record<string, unknown>;
      const chaptersPayload = (params.p_chapters as Array<Record<string, unknown>>) ?? [];
      const codexPayload = (params.p_codex as Array<Record<string, unknown>>) ?? [];
      const snapshotsPayload = (params.p_snapshots as Array<Record<string, unknown>>) ?? [];
      const historyPayload = (params.p_history as Array<Record<string, unknown>>) ?? [];
      const expectedVersion = params.p_expected_version as number | null;

      const existingStory = hoisted.storiesTable.find((s) => s.conversation_id === convId);
      let nextStoryVersion: number;
      if (existingStory) {
        const curVer = Number(existingStory.version);
        if (expectedVersion === null || expectedVersion < curVer) {
          return Promise.resolve({
            data: { ok: false, code: "STALE_STORY_STATE", current_version: curVer },
            error: null,
          });
        }
        nextStoryVersion = Math.max(expectedVersion, curVer) + 1;
      } else {
        nextStoryVersion = Math.max(1, Number(storyPayload.version) || 1);
      }

      // Per-chapter version check
      const existingChById = new Map(
        hoisted.chaptersTable
          .filter((c) => c.conversation_id === convId)
          .map((c) => [String(c.client_chapter_id), c])
      );
      for (const ch of chaptersPayload) {
        const existingCh = existingChById.get(String(ch.client_chapter_id));
        if (existingCh && Number(existingCh.version) > Number(ch.expected_version ?? 1)) {
          return Promise.resolve({
            data: {
              ok: false,
              code: "STALE_STORY_STATE",
              current_version: Number(existingStory?.version ?? 1),
            },
            error: null,
          });
        }
      }

      hoisted.storiesTable = hoisted.storiesTable.filter((s) => s.conversation_id !== convId);
      hoisted.storiesTable.push({
        ...storyPayload,
        version: nextStoryVersion,
      });

      const chapterVersions: Record<string, number> = {};
      hoisted.chaptersTable = hoisted.chaptersTable.filter((c) => c.conversation_id !== convId);
      for (const ch of chaptersPayload) {
        const prev = existingChById.get(String(ch.client_chapter_id));
        const nextChVer = prev
          ? prev.content_digest !== ch.content_digest
            ? Number(prev.version) + 1
            : Number(prev.version)
          : Math.max(1, Number(ch.expected_version) || 1);
        chapterVersions[String(ch.client_chapter_id)] = nextChVer;
        hoisted.chaptersTable.push({
          ...ch,
          conversation_id: convId,
          version: nextChVer,
        });
      }

      hoisted.codexTable = [
        ...hoisted.codexTable.filter((r) => r.conversation_id !== convId),
        ...codexPayload.map((r) => ({ ...r, conversation_id: convId })),
      ];
      hoisted.snapshotsTable = [
        ...hoisted.snapshotsTable.filter((r) => r.conversation_id !== convId),
        ...snapshotsPayload.map((r) => ({ ...r, conversation_id: convId })),
      ];
      hoisted.historyTable = [
        ...hoisted.historyTable.filter((r) => r.conversation_id !== convId),
        ...historyPayload.map((r) => ({ ...r, conversation_id: convId })),
      ];

      return Promise.resolve({
        data: { ok: true, version: nextStoryVersion, chapterVersions },
        error: null,
      });
    },
  }),
}));

import { encryptText } from "@/lib/core/encryption";
import { MODEL_IDS } from "@/lib/utils/constants";
import { NotFoundError, ValidationError } from "@/lib/utils/errors";
import { createDefaultStoryState } from "./types";
import {
  getStoryState,
  NOVELCRAFTER_CORRUPTED_BACKUP_META_TYPE,
  saveStoryState,
  StaleStoryConflictError,
  verifyNovelcrafterConversationOwnership,
} from "./storyPersistence.server";

const VALID_CONVO_ID = "123e4567-e89b-12d3-a456-426614174000";
const USER_ID = "author@vikini.net";

describe("storyPersistence.server (5-table normalized + lazy migration + TC-P2-02)", () => {
  beforeEach(() => {
    hoisted.storedMessages = [];
    hoisted.storiesTable = [];
    hoisted.chaptersTable = [];
    hoisted.codexTable = [];
    hoisted.snapshotsTable = [];
    hoisted.historyTable = [];
    hoisted.rpcCalls = [];
    hoisted.forceConcurrentStaleRace = false;
    hoisted.getConversationMock.mockReset();
    hoisted.invalidateConversationsCacheMock.mockReset();

    hoisted.getConversationMock.mockResolvedValue({
      id: VALID_CONVO_ID,
      userId: USER_ID,
      model: MODEL_IDS.NOVELCRAFTER,
      title: "My Sci-Fi Novel",
    });
  });

  it("encrypts across 5 normalized tables and preserves Vietnamese Unicode + unclosed <think> tags", async () => {
    const initial = createDefaultStoryState("Chương 1: Khởi Đầu");
    initial.storyBible.braindump = "Ý tưởng <think>chưa đóng";
    initial.chapters[0].content = "Đoạn văn <think>chưa đóng.";
    initial.storyBible.characterCards = [
      { id: "c1", name: "Lam", role: "Chính", traits: "Kiệm lời", visibleToAI: true },
    ];
    initial.updatedAt = 5000;

    const saved = await saveStoryState(USER_ID, VALID_CONVO_ID, initial);
    expect(hoisted.storiesTable).toHaveLength(1);
    expect(hoisted.chaptersTable).toHaveLength(1);
    expect(hoisted.codexTable).toHaveLength(1);
    expect(String(hoisted.storiesTable[0].story_bible_encrypted)).not.toContain("Ý tưởng");
    expect(saved.chapters[0].version).toBe(1);

    const loaded = await getStoryState(USER_ID, VALID_CONVO_ID);
    expect(loaded.storyBible.braindump).toBe("Ý tưởng <think>chưa đóng");
    expect(loaded.chapters[0].content).toBe("Đoạn văn <think>chưa đóng.");
    expect(loaded.storyBible.characterCards).toEqual([]);
    expect(loaded.storyBible.codexEntries?.[0]?.name).toBe("Lam");
    expect(hoisted.invalidateConversationsCacheMock).toHaveBeenCalledWith(USER_ID);
  });

  it("TC-P2-02 / NP-2: keeps GET strictly read-only on legacy messages, lazy-migrates on PUT, and blocks per-chapter stale PUT with serverState", async () => {
    const legacyV3 = createDefaultStoryState("Chương 3");
    legacyV3.version = 3;
    legacyV3.chapters[0].id = "ch-1";
    legacyV3.chapters[0].version = 1;
    legacyV3.chapters[0].content = "Bản legacy v3";

    hoisted.storedMessages.push({
      id: "msg-v3",
      conversation_id: VALID_CONVO_ID,
      role: "system",
      content: encryptText(JSON.stringify(legacyV3)),
      meta: { novelcrafterType: "story_state", version: 3, updatedAt: 300 },
      created_at: "2026-01-01T00:00:00Z",
    });

    // NP-2: GET on legacy-only story performs ZERO DB writes / RPC calls
    const readLegacy = await getStoryState(USER_ID, VALID_CONVO_ID);
    expect(readLegacy.version).toBe(3);
    expect(readLegacy.chapters[0].content).toBe("Bản legacy v3");
    expect(hoisted.rpcCalls).toHaveLength(0);
    expect(hoisted.storiesTable).toHaveLength(0);

    // PUT performs atomic lazy migration and preserves legacy row as archive
    const migrated = await saveStoryState(USER_ID, VALID_CONVO_ID, {
      ...readLegacy,
      chapters: [{ ...readLegacy.chapters[0], content: "Bản đã migrate v4" }],
    });
    expect(migrated.version).toBe(4);
    expect(hoisted.storiesTable[0].migrated_from_messages).toBe(true);
    expect(hoisted.storedMessages).toHaveLength(1);

    // Simulate Tab A patched ch-1 to version 2 while story is at version 5; Tab B tries PUT with version 5 & ch-1 version 1 -> 409 StaleStoryConflictError with serverState!
    hoisted.storiesTable[0].version = 5;
    hoisted.chaptersTable[0].version = 2;
    await expect(
      saveStoryState(USER_ID, VALID_CONVO_ID, {
        ...migrated,
        version: 5,
        chapters: [{ ...migrated.chapters[0], version: 1, content: "Bản cũ của Tab B" }],
      })
    ).rejects.toSatisfy((err: unknown) => {
      return err instanceof StaleStoryConflictError && err.serverState.chapters[0].version === 2;
    });
  });

  it("NP-P2-02: handles concurrent lazy-migration race returning STALE_STORY_STATE instead of 500", async () => {
    const incoming = createDefaultStoryState("Chương 1");
    hoisted.forceConcurrentStaleRace = true;

    await expect(saveStoryState(USER_ID, VALID_CONVO_ID, incoming)).rejects.toMatchObject({
      statusCode: 409,
      code: "STALE_STORY_STATE",
    });
  });

  it("TC-P1-04 & TC-03A: enforces >90% drop guard (including character detail fields) and backs up corrupted legacy row on allowDestructive", async () => {
    hoisted.storedMessages.push({
      id: "msg-bad",
      conversation_id: VALID_CONVO_ID,
      role: "system",
      content: "corrupted-ciphertext",
      meta: { novelcrafterType: "story_state", version: 2, contentChars: 4000 },
      created_at: new Date().toISOString(),
    });

    await expect(getStoryState(USER_ID, VALID_CONVO_ID)).rejects.toMatchObject({
      statusCode: 500,
      code: "STORY_STATE_CORRUPTED",
    });

    const recovery = createDefaultStoryState("Khôi phục");
    recovery.version = 1;
    recovery.storyBible.characterCards = [
      {
        id: "c-rich",
        name: "Tư",
        role: "Mentor",
        traits: "A",
        appearance: "B".repeat(1200),
        relationships: "C".repeat(1200),
        secret: "D".repeat(1200),
        visibleToAI: true,
      },
    ];

    await expect(saveStoryState(USER_ID, VALID_CONVO_ID, recovery)).rejects.toMatchObject({
      statusCode: 409,
      code: "DESTRUCTIVE_SAVE_REJECTED",
      reason: "corrupted_remote",
    });

    const recovered = await saveStoryState(USER_ID, VALID_CONVO_ID, recovery, {
      allowDestructive: true,
    });
    expect(recovered.version).toBe(3);
    expect(
      hoisted.storedMessages.filter(
        (m) => m.meta?.novelcrafterType === NOVELCRAFTER_CORRUPTED_BACKUP_META_TYPE
      )
    ).toHaveLength(1);

    // Wiping rich character/codex entries triggers content_drop
    await expect(
      saveStoryState(USER_ID, VALID_CONVO_ID, {
        ...recovered,
        storyBible: { ...recovered.storyBible, characterCards: [], codexEntries: [] },
      })
    ).rejects.toMatchObject({
      statusCode: 409,
      code: "DESTRUCTIVE_SAVE_REJECTED",
      reason: "content_drop",
    });
  });

  it("enforces strict UUID validation and Novelcrafter conversation ownership", async () => {
    await expect(
      verifyNovelcrafterConversationOwnership(USER_ID, "not-a-uuid")
    ).rejects.toBeInstanceOf(ValidationError);

    hoisted.getConversationMock.mockResolvedValueOnce({
      id: VALID_CONVO_ID,
      userId: "other@vikini.net",
      model: MODEL_IDS.NOVELCRAFTER,
    });
    await expect(
      verifyNovelcrafterConversationOwnership(USER_ID, VALID_CONVO_ID)
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("TC-W2-06: recovers corrupted normalized story with chapter version > 1 on allowDestructive, and returns 409 STALE_STORY_STATE on corrupt race", async () => {
    hoisted.storiesTable.push({
      conversation_id: VALID_CONVO_ID,
      version: 5,
      updated_at_ms: 5000,
      story_bible_encrypted: "corrupted-ciphertext",
      content_chars: 2500,
    });
    hoisted.chaptersTable.push({
      conversation_id: VALID_CONVO_ID,
      client_chapter_id: "ch-1",
      chapter_order: 0,
      title_encrypted: "corrupted",
      content_encrypted: "corrupted",
      scenes_encrypted: "corrupted",
      version: 3,
      content_chars: 2500,
      content_digest: "deadbeef",
    });

    const draft = createDefaultStoryState("Khôi phục");
    draft.version = 1;
    draft.chapters[0].id = "ch-1";
    draft.chapters[0].version = 1;
    draft.chapters[0].content = "Recovered chapter prose.";

    // Without allowDestructive -> 409 DESTRUCTIVE_SAVE_REJECTED (corrupted_remote)
    await expect(saveStoryState(USER_ID, VALID_CONVO_ID, draft)).rejects.toMatchObject({
      statusCode: 409,
      code: "DESTRUCTIVE_SAVE_REJECTED",
      reason: "corrupted_remote",
    });

    // With allowDestructive -> lifts p_expected_version=5 and ch.expected_version=3 -> version=6
    const recovered = await saveStoryState(USER_ID, VALID_CONVO_ID, draft, {
      allowDestructive: true,
    });
    expect(recovered.version).toBe(6);

    const lastRpc = hoisted.rpcCalls[hoisted.rpcCalls.length - 1];
    expect(lastRpc.params.p_expected_version).toBe(5);
    const rpcChapters = lastRpc.params.p_chapters as Array<Record<string, unknown>>;
    expect(rpcChapters[0].expected_version).toBe(3);

    // Concurrent STALE_STORY_STATE while remote bundle is still corrupt -> 409 (NOT 500)
    hoisted.storiesTable[0].story_bible_encrypted = "still-corrupted";
    hoisted.forceConcurrentStaleRace = true;
    await expect(
      saveStoryState(USER_ID, VALID_CONVO_ID, draft, { allowDestructive: true })
    ).rejects.toMatchObject({
      statusCode: 409,
      code: "STALE_STORY_STATE",
    });
  });
});
