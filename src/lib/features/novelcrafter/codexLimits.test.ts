import { describe, expect, it } from "vitest";
import {
  normalizeCodexEntries,
  normalizePlotMatrixData,
  normalizeWorkshopChatMessages,
} from "./codexLimits";
import { MAX_CODEX_ENTRIES, MAX_WORKSHOP_MESSAGES } from "./codexSchemas";

describe("codexLimits", () => {
  it("clamps codex entries and deduplicates aliases/tags NFC case-insensitively", () => {
    const entries = normalizeCodexEntries([
      {
        id: "c-1",
        category: "character",
        name: "Hồ Gươm",
        aliases: ["Ho\u0302\u0300 Gu\u031Bo\u031Bm", "ho\u0302\u0300 gu\u031Bo\u031Bm", "Tháp Rùa"],
        tags: ["Main", "main", "Ally"],
        progressions: [
          { id: "p1", chapterId: "ch-1", note: "First note", createdAt: 10 },
          { id: "p2", chapterId: "", note: "Ignored", createdAt: 10 },
        ],
        visibleToAI: true,
      },
    ]);
    expect(entries).toHaveLength(1);
    expect(entries[0].aliases).toEqual(["Ho\u0302\u0300 Gu\u031Bo\u031Bm", "Tháp Rùa"]);
    expect(entries[0].tags).toEqual(["Main", "Ally"]);
    expect(entries[0].progressions).toHaveLength(1);
    expect(entries[0].privateNotesVisibleToAI).toBeUndefined();
  });

  it("caps codex entries at MAX_CODEX_ENTRIES", () => {
    const raw = Array.from({ length: MAX_CODEX_ENTRIES + 20 }, (_, i) => ({
      id: `e-${i}`,
      category: "lore",
      name: `Entry ${i}`,
    }));
    expect(normalizeCodexEntries(raw)).toHaveLength(MAX_CODEX_ENTRIES);
  });

  it("keeps the latest MAX_WORKSHOP_MESSAGES messages chronologically", () => {
    const raw = Array.from({ length: MAX_WORKSHOP_MESSAGES + 10 }, (_, i) => ({
      id: `m-${i}`,
      role: i % 2 === 0 ? "user" : "assistant",
      content: `msg ${i}`,
      createdAt: i,
    }));
    const normalized = normalizeWorkshopChatMessages(raw);
    expect(normalized).toHaveLength(MAX_WORKSHOP_MESSAGES);
    expect(normalized[0].id).toBe("m-10");
  });

  it("drops empty or malformed plot matrix cells", () => {
    const matrix = normalizePlotMatrixData({
      cells: {
        badkey: { tagged: true },
        "ch-1::c-1": { tagged: false, isPov: false, note: "   " },
        "ch-1::c-2": { tagged: true, isPov: true, note: "  POV note  " },
      },
    });
    expect(Object.keys(matrix.cells)).toEqual(["ch-1::c-2"]);
    expect(matrix.cells["ch-1::c-2"]).toEqual({
      tagged: true,
      isPov: true,
      note: "POV note",
    });
  });

  it("TC-W2-08: deduplicates colliding IDs including suffix collisions across entries, relations, progressions, and workshop messages", () => {
    const entries = normalizeCodexEntries([
      {
        id: "dup",
        category: "character",
        name: "A",
        relations: [
          { id: "r", targetId: "t1", label: "ally" },
          { id: "r", targetId: "t2", label: "rival" },
          { id: "r-2", targetId: "t3", label: "kin" },
        ],
        progressions: [
          { id: "p", chapterId: "ch-1", note: "n1", createdAt: 1 },
          { id: "p", chapterId: "ch-1", note: "n2", createdAt: 2 },
          { id: "p-2", chapterId: "ch-1", note: "n3", createdAt: 3 },
        ],
      },
      { id: "dup", category: "location", name: "B" },
      { id: "dup-2", category: "item", name: "C" },
    ]);
    expect(new Set(entries.map((e) => e.id)).size).toBe(3);
    expect(entries.every((e) => e.id.length <= 100)).toBe(true);
    expect(entries[0].id).toBe("dup");
    expect(new Set(entries[0].relations?.map((r) => r.id)).size).toBe(3);
    expect(new Set(entries[0].progressions?.map((p) => p.id)).size).toBe(3);

    const msgs = normalizeWorkshopChatMessages([
      { id: "m", role: "user", content: "1", createdAt: 1 },
      { id: "m", role: "assistant", content: "2", createdAt: 2 },
      { id: "m-2", role: "user", content: "3", createdAt: 3 },
    ]);
    expect(new Set(msgs.map((m) => m.id)).size).toBe(3);
  });
});
