import { describe, expect, it } from "vitest";
import {
  CODEX_CATEGORIES,
  CodexEntrySchema,
  MAX_PLOT_MATRIX_CELLS,
  PlotMatrixDataSchema,
  WorkshopChatMessageSchema,
  createEmptyPlotMatrixData,
} from "./codexSchemas";

describe("codexSchemas", () => {
  it("supports all 6 canonical codex categories", () => {
    expect(CODEX_CATEGORIES).toEqual([
      "character",
      "location",
      "faction",
      "item",
      "lore",
      "subplot",
    ]);
  });

  it("validates CodexEntry with progressions, relations, aliases, tags, and privateNotes", () => {
    const parsed = CodexEntrySchema.safeParse({
      id: "codex-1",
      category: "character",
      name: "Minh Anh",
      role: "Protagonist",
      summary: "Young archivist",
      description: "Works at the night archive.",
      aliases: ["Minh"],
      tags: ["POV", "Archivist"],
      relations: [{ id: "rel-1", targetId: "codex-2", label: "ally" }],
      progressions: [{ id: "prog-1", chapterId: "ch-2", note: "Lost her key", createdAt: 100 }],
      privateNotes: "Actually the heir",
      visibleToAI: true,
      alwaysInclude: false,
      isPovCharacter: true,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.privateNotesVisibleToAI).toBeUndefined();
    }
  });

  it("rejects invalid category or oversized progression note", () => {
    const badCat = CodexEntrySchema.safeParse({
      id: "codex-1",
      category: "invalid_type",
      name: "Test",
    });
    expect(badCat.success).toBe(false);

    const badNote = CodexEntrySchema.safeParse({
      id: "codex-1",
      category: "lore",
      name: "Rule",
      progressions: [{ id: "p-1", chapterId: "ch-1", note: "x".repeat(1_001), createdAt: 1 }],
    });
    expect(badNote.success).toBe(false);
  });

  it("validates WorkshopChatMessageSchema and rejects invalid role", () => {
    expect(
      WorkshopChatMessageSchema.safeParse({
        id: "msg-1",
        role: "assistant",
        content: "Here is an idea",
        contextSummary: ["Chapter 1"],
        createdAt: 1000,
      }).success
    ).toBe(true);

    expect(
      WorkshopChatMessageSchema.safeParse({
        id: "msg-2",
        role: "system",
        content: "nope",
        createdAt: 1000,
      }).success
    ).toBe(false);
  });

  it("validates PlotMatrixDataSchema and enforces max cell count", () => {
    expect(createEmptyPlotMatrixData()).toEqual({ cells: {} });
    const cells: Record<string, { tagged: boolean }> = {};
    for (let i = 0; i <= MAX_PLOT_MATRIX_CELLS; i += 1) {
      cells[`ch-${i}::c-1`] = { tagged: true };
    }
    const overLimit = PlotMatrixDataSchema.safeParse({ cells });
    expect(overLimit.success).toBe(false);
  });
});
