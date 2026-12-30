// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  fromMock: vi.fn(),
  verifyOwnershipMock: vi.fn(),
  getStoryStateMock: vi.fn(),
  saveStoryStateMock: vi.fn(),
  encryptTextMock: vi.fn(),
  decryptTextMock: vi.fn(),
}));

vi.mock("@/lib/core/supabase.server", () => ({
  getTypedSupabaseAdmin: () => ({ from: hoisted.fromMock }),
}));

vi.mock("./storyPersistence.server", () => ({
  verifyNovelcrafterConversationOwnership: hoisted.verifyOwnershipMock,
  getStoryState: hoisted.getStoryStateMock,
  saveStoryState: hoisted.saveStoryStateMock,
}));

vi.mock("@/lib/core/encryption", () => ({
  encryptText: (val: string) => hoisted.encryptTextMock(val),
  decryptEncryptedText: (val: string) => hoisted.decryptTextMock(val),
}));

import { createDefaultStoryState } from "./storySchemas";
import {
  archiveItemToTrash,
  cleanupExpiredNovelcrafterTrash,
  listStoryTrashItems,
  restoreTrashItemToStory,
} from "./trashPersistence.server";
import { MAX_CHAPTERS } from "./storyConstants";

const CONVO_ID = "123e4567-e89b-12d3-a456-426614174000";
const TRASH_ID = "223e4567-e89b-12d3-a456-426614174000";
const VALID_GCM = `${"a".repeat(24)}:${"b".repeat(32)}:deadbeef`;

function makeBaseTrashRow(overrides: Record<string, unknown> = {}) {
  return {
    id: TRASH_ID,
    conversation_id: CONVO_ID,
    user_id: "writer@vikini.net",
    item_type: "chapter",
    original_item_id: "ch-1",
    item_subtype: null,
    title_encrypted: VALID_GCM,
    preview_encrypted: null,
    payload_encrypted: VALID_GCM,
    word_count: 0,
    deleted_at: "2026-12-23T00:00:00Z",
    expires_at: "2027-01-22T00:00:00Z",
    ...overrides,
  };
}

describe("trashPersistence.server (Phase 8B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hoisted.verifyOwnershipMock.mockResolvedValue(undefined);
    hoisted.encryptTextMock.mockReturnValue(VALID_GCM);
    hoisted.decryptTextMock.mockImplementation((val: string) => val);
  });

  it("archives empty chapter with SQL NULL preview_encrypted and non-empty Untitled title fallback", async () => {
    let insertedRow: Record<string, unknown> | null = null;
    hoisted.fromMock
      .mockReturnValueOnce({
        insert: (row: Record<string, unknown>) => {
          insertedRow = row;
          return {
            select: () => ({
              single: vi.fn().mockResolvedValue({
                data: makeBaseTrashRow({ preview_encrypted: null }),
                error: null,
              }),
            }),
          };
        },
      })
      .mockReturnValueOnce({
        select: () => ({
          eq: () => ({
            eq: () => ({
              order: () => ({
                range: vi.fn().mockResolvedValue({ data: [], error: null }),
              }),
            }),
          }),
        }),
      });

    hoisted.decryptTextMock.mockReturnValueOnce(JSON.stringify("Untitled"));

    const emptyChapter = {
      ...createDefaultStoryState("Chương 1").chapters[0],
      title: "   ",
      content: "   ",
    };
    const summary = await archiveItemToTrash(
      "writer@vikini.net",
      CONVO_ID,
      "chapter",
      emptyChapter
    );

    expect(insertedRow).not.toBeNull();
    expect(insertedRow!.preview_encrypted).toBeNull();
    expect(insertedRow!.title_encrypted).toMatch(/^[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$/);
    expect(hoisted.encryptTextMock).toHaveBeenCalledWith(JSON.stringify("Untitled"));
    expect(summary.preview).toBe("");
    expect(summary.title).toBe("Untitled");
  });

  it("lists only active non-expired trash items", async () => {
    hoisted.decryptTextMock
      .mockReturnValueOnce(JSON.stringify("Chương 2"))
      .mockReturnValueOnce(JSON.stringify("Đoạn mở đầu"));
    hoisted.fromMock.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          eq: () => ({
            gt: () => ({
              order: () => ({
                limit: vi.fn().mockResolvedValue({
                  data: [makeBaseTrashRow({ preview_encrypted: VALID_GCM, word_count: 120 })],
                  error: null,
                }),
              }),
            }),
          }),
        }),
      }),
    });

    const items = await listStoryTrashItems("writer@vikini.net", CONVO_ID);
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe("Chương 2");
    expect(items[0].preview).toBe("Đoạn mở đầu");
  });

  it("uses atomic claim-first delete, blocks concurrent double-restore (404), assigns version=1 on colliding chapter ID, and rolls back on limit error", async () => {
    // 1. Concurrent loser -> claim returns null -> 404
    hoisted.fromMock.mockReturnValueOnce({
      delete: () => ({
        eq: () => ({
          eq: () => ({
            eq: () => ({
              gt: () => ({
                select: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                }),
              }),
            }),
          }),
        }),
      }),
    });
    await expect(
      restoreTrashItemToStory("writer@vikini.net", CONVO_ID, TRASH_ID)
    ).rejects.toMatchObject({ statusCode: 404 });

    // 2. Limit overflow -> throws 409 TRASH_RESTORE_LIMIT_REACHED and rolls back claimed row
    const rollbackInsertMock = vi.fn().mockResolvedValue({ error: null });
    const fullStory = createDefaultStoryState("Full");
    fullStory.chapters = Array.from({ length: MAX_CHAPTERS }, (_, i) => ({
      ...fullStory.chapters[0],
      id: `ch-${i + 1}`,
    }));
    hoisted.getStoryStateMock.mockResolvedValueOnce(fullStory);
    hoisted.fromMock
      .mockReturnValueOnce({
        delete: () => ({
          eq: () => ({
            eq: () => ({
              eq: () => ({
                gt: () => ({
                  select: () => ({
                    maybeSingle: vi.fn().mockResolvedValue({
                      data: makeBaseTrashRow(),
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          }),
        }),
      })
      .mockReturnValueOnce({ insert: rollbackInsertMock });

    await expect(
      restoreTrashItemToStory("writer@vikini.net", CONVO_ID, TRASH_ID)
    ).rejects.toMatchObject({ statusCode: 409, code: "TRASH_RESTORE_LIMIT_REACHED" });
    expect(rollbackInsertMock).toHaveBeenCalledTimes(1);

    // 3. Colliding chapter ID regenerates fresh ID with version: 1
    const baseStory = createDefaultStoryState("Base");
    const archivedChapter = { ...baseStory.chapters[0], id: "ch-1", version: 9, content: "Saved" };
    hoisted.getStoryStateMock.mockResolvedValueOnce(baseStory);
    hoisted.saveStoryStateMock.mockImplementationOnce(
      async (_u: string, _c: string, next: typeof baseStory) => next
    );
    hoisted.decryptTextMock.mockReturnValueOnce(JSON.stringify(archivedChapter));
    hoisted.fromMock.mockReturnValueOnce({
      delete: () => ({
        eq: () => ({
          eq: () => ({
            eq: () => ({
              gt: () => ({
                select: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: makeBaseTrashRow(),
                    error: null,
                  }),
                }),
              }),
            }),
          }),
        }),
      }),
    });

    const restored = await restoreTrashItemToStory("writer@vikini.net", CONVO_ID, TRASH_ID);
    expect(restored.restoredItemType).toBe("chapter");
    expect(restored.restoredItemId).not.toBe("ch-1");
    const addedChapter = restored.state.chapters.find((ch) => ch.id === restored.restoredItemId);
    expect(addedChapter?.version).toBe(1);
    expect(addedChapter?.content).toBe("Saved");
  });

  it("restores Codex entry onto unmigrated legacy story preserving legacy characterCards via getEffectiveCodexEntries", async () => {
    const legacyStory = createDefaultStoryState("Legacy");
    legacyStory.storyBible = {
      ...legacyStory.storyBible,
      codexMigrated: false,
      codexEntries: undefined,
      characterCards: [
        {
          id: "legacy-char-1",
          name: "Minh",
          role: "Hero",
          traits: "Brave",
          visibleToAI: true,
        },
      ],
      worldElements: [],
    };
    hoisted.getStoryStateMock.mockResolvedValueOnce(legacyStory);
    hoisted.saveStoryStateMock.mockImplementationOnce(
      async (_u: string, _c: string, next: typeof legacyStory) => next
    );
    const trashedCodex = {
      id: "codex-restored",
      category: "location" as const,
      name: "Đình Cổ",
      role: "Temple",
      summary: "Old shrine",
      description: "",
      visibleToAI: true,
    };
    hoisted.decryptTextMock.mockReturnValueOnce(JSON.stringify(trashedCodex));
    hoisted.fromMock.mockReturnValueOnce({
      delete: () => ({
        eq: () => ({
          eq: () => ({
            eq: () => ({
              gt: () => ({
                select: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: makeBaseTrashRow({
                      item_type: "codex",
                      original_item_id: "codex-restored",
                    }),
                    error: null,
                  }),
                }),
              }),
            }),
          }),
        }),
      }),
    });

    const restored = await restoreTrashItemToStory("writer@vikini.net", CONVO_ID, TRASH_ID);
    expect(restored.state.storyBible.codexMigrated).toBe(true);
    expect(restored.state.storyBible.codexEntries?.map((e) => e.name)).toContain("Minh");
    expect(restored.state.storyBible.codexEntries?.map((e) => e.name)).toContain("Đình Cổ");
  });

  it("cleanupExpiredNovelcrafterTrash deletes expired rows and returns deleted count", async () => {
    hoisted.fromMock.mockReturnValueOnce({
      delete: () => ({
        lte: () => ({
          select: vi.fn().mockResolvedValue({ data: [{ id: "1" }, { id: "2" }], error: null }),
        }),
      }),
    });
    expect(await cleanupExpiredNovelcrafterTrash()).toBe(2);
  });
});
