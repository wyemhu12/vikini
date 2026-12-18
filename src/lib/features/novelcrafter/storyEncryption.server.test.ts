// @vitest-environment node
// /lib/features/novelcrafter/storyEncryption.server.test.ts
import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.DATA_ENCRYPTION_KEY =
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
});

import {
  computeChapterContentDigest,
  decryptNormalizedBundleToStoryState,
  decryptOptionalJsonField,
  decryptRequiredJsonField,
  encryptJsonField,
  encryptStoryStateForAtomicRpc,
} from "./storyEncryption.server";
import { createDefaultStoryState } from "./types";

describe("storyEncryption.server (TC-P2-01 & NP-P2-01)", () => {
  it("TC-P2-01: encrypts required empty strings as 3-part GCM via JSON.stringify, keeps optional NULL, and preserves SSOT", () => {
    const base = createDefaultStoryState("Chương 1 — Mở đầu");
    const state = {
      ...base,
      storyBible: {
        ...base.storyBible,
        braindump: "Ý tưởng tiếng Việt NFC: sông nước miền Tây",
        characterCards: [
          {
            id: "char-1",
            name: "Lam",
            role: "Chính",
            traits: "Kiệm lời",
            secret: "Bí mật thư cũ",
            visibleToAI: true,
          },
        ],
        worldElements: [
          {
            id: "w-1",
            name: "Bến đò",
            category: "Địa điểm",
            description: "Mái lá",
            visibleToAI: true,
          },
        ],
        outlineItems: [{ id: "o-1", type: "chapter" as const, title: "Hồi 1", summary: "Gặp gỡ" }],
      },
      chapters: [
        {
          ...base.chapters[0],
          scenes: "",
          extraInstructions: "",
          content: "",
          snapshots: [{ id: "snap-1", content: "Nháp cũ", wordCount: 2, createdAt: 500 }],
        },
      ],
      historyCards: [
        {
          id: "hc-1",
          feature: "write" as const,
          content: "Đoạn văn gợi ý",
          model: "gemini-2.5-flash",
          createdAt: 900,
        },
      ],
    };

    const encoded = encryptStoryStateForAtomicRpc("user-1", "conv-1", state, {
      migratedFromMessages: true,
    });

    const gcmRegex = /^[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$/;
    expect(encoded.storyRow.story_bible_encrypted).toMatch(gcmRegex);
    expect(encoded.chapterRows[0].content_encrypted).toMatch(gcmRegex);
    expect(encoded.chapterRows[0].scenes_encrypted).toMatch(gcmRegex);
    expect(encoded.chapterRows[0].extra_instructions_encrypted).toMatch(gcmRegex);
    expect(encoded.chapterRows[0].act_title_encrypted).toBeNull();
    expect(encoded.chapterRows[0].summary_encrypted).toBeNull();
    expect(encoded.snapshotRows[0].label_encrypted).toBeNull();
    expect(encoded.historyRows[0].thinking_encrypted).toBeNull();

    // SSOT check: story_bible_encrypted does not duplicate structured codex arrays
    const decryptedBibleOnly = decryptRequiredJsonField<Record<string, unknown>>(
      encoded.storyRow.story_bible_encrypted,
      "storyBible"
    );
    expect(decryptedBibleOnly.characterCards).toBeUndefined();
    expect(decryptedBibleOnly.worldElements).toBeUndefined();
    expect(decryptedBibleOnly.outlineItems).toBeUndefined();
    expect(decryptedBibleOnly.codexEntries).toBeUndefined();

    // Round-trip 5-table decode matches original state (migrated to Unified Codex)
    const restored = decryptNormalizedBundleToStoryState({
      story: encoded.storyRow,
      chapters: encoded.chapterRows.map((c) => ({ ...c, version: 1 })),
      codexEntries: encoded.codexRows,
      snapshots: encoded.snapshotRows,
      historyCards: encoded.historyRows,
    });

    expect(restored.chapters[0].content).toBe("");
    expect(restored.chapters[0].snapshots).toHaveLength(1);
    expect(restored.storyBible.codexMigrated).toBe(true);
    expect(restored.storyBible.characterCards).toEqual([]);
    expect(restored.storyBible.worldElements).toEqual([]);
    expect(restored.storyBible.codexEntries?.find((e) => e.id === "char-1")?.privateNotes).toBe(
      "Bí mật thư cũ"
    );
    expect(restored.storyBible.codexEntries?.find((e) => e.id === "w-1")?.name).toBe("Bến đò");
    expect(restored.storyBible.outlineItems[0].title).toBe("Hồi 1");
    expect(restored.historyCards[0].content).toBe("Đoạn văn gợi ý");
    expect(computeChapterContentDigest(state.chapters[0])).toHaveLength(64);
  });

  it("TC-11: round-trips Phase 4 codexEntries, workshopMessages, and plotMatrix cleanly without double-encrypting", () => {
    const state = createDefaultStoryState("Chương 1");
    state.storyBible.codexEntries = [
      {
        id: "cx-loc",
        category: "location",
        name: "Đài Chuông",
        role: "Tháp cổ",
        summary: "Nơi hẹn",
        description: "Đỉnh đồi",
        visibleToAI: true,
        progressions: [{ id: "p1", chapterId: "ch-1", note: "Đổ chuông", createdAt: 5 }],
      },
    ];
    state.workshopMessages = [
      { id: "w1", role: "user", content: "Kiểm tra logic", createdAt: 100 },
      { id: "w2", role: "assistant", content: "Ổn áp", createdAt: 200 },
    ];
    state.plotMatrix = {
      cells: { "ch-1::cx-loc": { tagged: true, note: "Mở màn" } },
    };

    const encoded = encryptStoryStateForAtomicRpc("user-1", "conv-1", state);
    const decryptedBibleOnly = decryptRequiredJsonField<Record<string, unknown>>(
      encoded.storyRow.story_bible_encrypted,
      "storyBible"
    );
    expect(decryptedBibleOnly.codexEntries).toBeUndefined();
    expect(encoded.storyRow.workshop_chat_encrypted).toMatch(/^[0-9a-f]{24}:/);
    expect(encoded.storyRow.plot_matrix_encrypted).toMatch(/^[0-9a-f]{24}:/);

    const restored = decryptNormalizedBundleToStoryState({
      story: encoded.storyRow,
      chapters: encoded.chapterRows.map((c) => ({ ...c, version: 1 })),
      codexEntries: encoded.codexRows,
      snapshots: encoded.snapshotRows,
      historyCards: encoded.historyRows,
    });
    expect(restored.storyBible.codexEntries?.[0].name).toBe("Đài Chuông");
    expect(restored.storyBible.codexEntries?.[0].progressions?.[0].note).toBe("Đổ chuông");
    expect(restored.workshopMessages).toHaveLength(2);
    expect(restored.plotMatrix?.cells["ch-1::cx-loc"]).toEqual({ tagged: true, note: "Mở màn" });
  });

  it("NP-P2-01: fails closed with STORY_STATE_CORRUPTED on empty non-null strings, tampered authTag, or plaintext", () => {
    expect(() => decryptRequiredJsonField("", "chapter.content")).toThrow(
      /not valid GCM ciphertext/
    );
    expect(() => decryptRequiredJsonField("plain-unencrypted-text", "chapter.content")).toThrow(
      /not valid GCM ciphertext/
    );
    expect(() => decryptOptionalJsonField("", "chapter.summary")).toThrow(
      /not valid GCM ciphertext/
    );
    expect(decryptOptionalJsonField(null, "chapter.summary")).toBeUndefined();

    const validCipher = encryptJsonField("Secret prose", "test");
    const [iv, tag, cipher] = validCipher.split(":");
    const tamperedTag = `${tag.slice(0, -2)}${tag.endsWith("00") ? "ff" : "00"}`;
    expect(() => decryptRequiredJsonField(`${iv}:${tamperedTag}:${cipher}`, "test")).toThrow(
      /Failed to decrypt/
    );
  });

  it("TC-MW-05: decryptNormalizedBundleToStoryState sorts chapters, snapshots, and historyCards via toSorted without mutating input bundle", () => {
    const base = createDefaultStoryState("Ch 1");
    base.chapters = [
      {
        ...base.chapters[0],
        id: "ch-1",
        title: "Chapter 1",
        snapshots: [
          { id: "snap-1", content: "S1", wordCount: 1, createdAt: 10 },
          { id: "snap-2", content: "S2", wordCount: 1, createdAt: 20 },
        ],
      },
      { ...base.chapters[0], id: "ch-2", title: "Chapter 2" },
    ];
    base.historyCards = [
      { id: "hc-1", feature: "write", content: "H1", model: "gemini-3.8-flash", createdAt: 100 },
      { id: "hc-2", feature: "rewrite", content: "H2", model: "gemini-3.8-flash", createdAt: 200 },
    ];

    const encoded = encryptStoryStateForAtomicRpc("user-1", "conv-1", base);
    const reversedBundle = {
      story: encoded.storyRow,
      chapters: [encoded.chapterRows[1], encoded.chapterRows[0]].map((c) => ({ ...c, version: 1 })),
      codexEntries: encoded.codexRows,
      snapshots: [encoded.snapshotRows[1], encoded.snapshotRows[0]],
      historyCards: [encoded.historyRows[1], encoded.historyRows[0]],
    };
    const chapterSnap = reversedBundle.chapters.map((c) => c.client_chapter_id);
    const snapshotSnap = reversedBundle.snapshots.map((s) => s.client_snapshot_id);
    const historySnap = reversedBundle.historyCards.map((h) => h.client_card_id);

    const restored = decryptNormalizedBundleToStoryState(reversedBundle);
    expect(restored.chapters.map((c) => c.id)).toEqual(["ch-1", "ch-2"]);
    expect(restored.chapters[0].snapshots?.map((s) => s.id)).toEqual(["snap-1", "snap-2"]);
    expect(restored.historyCards.map((h) => h.id)).toEqual(["hc-1", "hc-2"]);

    expect(reversedBundle.chapters.map((c) => c.client_chapter_id)).toEqual(chapterSnap);
    expect(reversedBundle.snapshots.map((s) => s.client_snapshot_id)).toEqual(snapshotSnap);
    expect(reversedBundle.historyCards.map((h) => h.client_card_id)).toEqual(historySnap);
  });
});
