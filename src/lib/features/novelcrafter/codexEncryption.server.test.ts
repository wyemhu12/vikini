// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.DATA_ENCRYPTION_KEY =
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
});

import { logger } from "@/lib/utils/logger";
import {
  computeUnifiedStoryContentChars,
  decryptCodexJsonField,
  decryptCodexRows,
  encryptCodexRowsForRpc,
} from "./codexEncryption.server";
import { encryptJsonField } from "./storyEncryption.server";
import { createDefaultStoryState } from "./types";

describe("codexEncryption.server (TC-11)", () => {
  it("encrypts and decrypts all 6 codex categories + outline items accurately", () => {
    const state = createDefaultStoryState("Chương 1");
    state.storyBible.codexEntries = [
      {
        id: "cx-1",
        category: "character",
        name: "Linh",
        role: "Lead",
        summary: "Archivist",
        description: "Quiet",
        visibleToAI: true,
        progressions: [{ id: "p1", chapterId: "ch-1", note: "Found map", createdAt: 1 }],
      },
      {
        id: "cx-2",
        category: "location",
        name: "Đài Thiên Văn",
        role: "Ruins",
        summary: "",
        description: "Stone tower",
        visibleToAI: true,
      },
      {
        id: "cx-3",
        category: "faction",
        name: "Áo Đen",
        role: "Order",
        summary: "",
        description: "Secretive",
        visibleToAI: true,
      },
      {
        id: "cx-4",
        category: "item",
        name: "La Bàn",
        role: "Relic",
        summary: "",
        description: "Points to anomalies",
        visibleToAI: true,
      },
      {
        id: "cx-5",
        category: "lore",
        name: "Chu Kỳ Trăng",
        role: "Rule",
        summary: "",
        description: "Every 12 years",
        visibleToAI: true,
      },
      {
        id: "cx-6",
        category: "subplot",
        name: "Vụ Mất Tích",
        role: "Mystery",
        summary: "",
        description: "Three missing scholars",
        visibleToAI: true,
      },
    ];
    state.storyBible.outlineItems = [
      { id: "out-1", type: "chapter", title: "Ch 1", summary: "Opening" },
    ];

    const rows = encryptCodexRowsForRpc(state.storyBible);
    expect(rows.map((r) => r.entry_type)).toEqual([
      "character",
      "location",
      "faction",
      "item",
      "lore",
      "subplot",
      "outline",
    ]);

    const restored = decryptCodexRows(rows);
    expect(restored.codexEntries).toHaveLength(6);
    expect(restored.codexEntries[0].progressions?.[0].note).toBe("Found map");
    expect(restored.outlineItems).toHaveLength(1);
  });

  it("distinguishes pre-Phase-4 legacy character/world rows on entry_type='character' and 'world'", () => {
    const legacyCharPayload = {
      id: "char-old",
      name: "Bá",
      role: "Guard",
      traits: "Loyal",
      relationships: "Serves king",
      secret: "Smuggles grain",
      visibleToAI: true,
      secretVisibleToAI: false,
    };
    const legacyWorldPayload = {
      id: "world-old",
      name: "Phủ Khai Phong",
      category: "Địa điểm",
      description: "Ancient court",
      visibleToAI: true,
    };
    const phase4CharPayload = {
      id: "char-new",
      category: "character",
      name: "Trà",
      role: "Detective",
      summary: "Sharp",
      description: "Works alone",
      visibleToAI: true,
    };

    const restored = decryptCodexRows([
      {
        client_entry_id: "char-old",
        entry_type: "character",
        sort_order: 0,
        visible_to_ai: true,
        always_include: false,
        linked_chapter_id: null,
        payload_encrypted: encryptJsonField(legacyCharPayload, "codex.character"),
      },
      {
        client_entry_id: "world-old",
        entry_type: "world",
        sort_order: 1,
        visible_to_ai: true,
        always_include: false,
        linked_chapter_id: null,
        payload_encrypted: encryptJsonField(legacyWorldPayload, "codex.world"),
      },
      {
        client_entry_id: "char-new",
        entry_type: "character",
        sort_order: 2,
        visible_to_ai: true,
        always_include: false,
        linked_chapter_id: null,
        payload_encrypted: encryptJsonField(phase4CharPayload, "codex.character"),
      },
    ]);

    expect(restored.codexEntries).toHaveLength(3);
    expect(restored.codexEntries[0]).toMatchObject({
      id: "char-old",
      category: "character",
      privateNotes: "Smuggles grain",
      privateNotesVisibleToAI: false,
      migratedFrom: "legacy_character_card",
    });
    expect(restored.codexEntries[1]).toMatchObject({
      id: "world-old",
      category: "location",
      migratedFrom: "legacy_world_element",
    });
    expect(restored.codexEntries[2]).toMatchObject({
      id: "char-new",
      category: "character",
      summary: "Sharp",
    });
  });

  it("excludes workshopMessages from computeUnifiedStoryContentChars", () => {
    const state = createDefaultStoryState("Chương 1");
    state.chapters[0].content = "Nội dung chính của chương.";
    const withoutChat = computeUnifiedStoryContentChars(state);

    state.workshopMessages = Array.from({ length: 20 }, (_, i) => ({
      id: `m-${i}`,
      role: "assistant" as const,
      content: "Rất nhiều chữ thảo luận ".repeat(50),
      createdAt: i,
    }));
    const withChat = computeUnifiedStoryContentChars(state);

    expect(withChat).toBe(withoutChat);
  });

  it("TC-MW-05: decryptCodexRows sorts by sort_order via toSorted without mutating input rows", () => {
    const rows = [
      {
        client_entry_id: "cx-2",
        entry_type: "character" as const,
        sort_order: 2,
        visible_to_ai: true,
        always_include: false,
        linked_chapter_id: null,
        payload_encrypted: encryptJsonField(
          {
            id: "cx-2",
            category: "character",
            name: "Second",
            role: "",
            summary: "",
            description: "",
            visibleToAI: true,
          },
          "codex.character"
        ),
      },
      {
        client_entry_id: "cx-0",
        entry_type: "character" as const,
        sort_order: 0,
        visible_to_ai: true,
        always_include: false,
        linked_chapter_id: null,
        payload_encrypted: encryptJsonField(
          {
            id: "cx-0",
            category: "character",
            name: "First",
            role: "",
            summary: "",
            description: "",
            visibleToAI: true,
          },
          "codex.character"
        ),
      },
    ];
    const snapshotOrder = rows.map((r) => r.client_entry_id);

    const decoded = decryptCodexRows(rows);
    expect(decoded.codexEntries.map((e) => e.id)).toEqual(["cx-0", "cx-2"]);
    expect(rows.map((r) => r.client_entry_id)).toEqual(snapshotOrder);
  });

  it("TC-W3-05: logs only safe metadata on decryption failure without leaking ciphertext or encryption key", () => {
    const warnSpy = vi.spyOn(logger, "warn").mockImplementation(() => {});
    const fakeCiphertext = `${"a".repeat(24)}:${"b".repeat(32)}:${"c".repeat(32)}`;
    const secretKey = process.env.DATA_ENCRYPTION_KEY!;

    try {
      expect(() => decryptCodexJsonField(fakeCiphertext, "codex.character")).toThrowError(
        expect.objectContaining({
          statusCode: 500,
          code: "STORY_STATE_CORRUPTED",
        })
      );
      expect(warnSpy).toHaveBeenCalledTimes(1);
      const serialized = JSON.stringify(warnSpy.mock.calls[0]);
      expect(serialized).toContain("codex.character");
      expect(serialized).not.toContain(fakeCiphertext);
      expect(serialized).not.toContain(secretKey);
    } finally {
      warnSpy.mockRestore();
    }
  });
});
