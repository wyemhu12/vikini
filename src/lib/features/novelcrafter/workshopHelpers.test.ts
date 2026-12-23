// /lib/features/novelcrafter/workshopHelpers.test.ts
import { beforeEach, describe, expect, it } from "vitest";
import type { CodexEntry } from "./codexSchemas";
import {
  applyAtMentionSelection,
  extractCleanWorkshopExcerpt,
  extractMentionedCodexIds,
  findActiveAtMention,
  getWorkshopStarterPrompts,
  loadSideWorkshopThreads,
  MAX_SIDE_WORKSHOP_THREADS,
  saveSideWorkshopThreads,
} from "./workshopHelpers";

const SAMPLE_CODEX: CodexEntry[] = [
  {
    id: "cx-1",
    category: "character",
    name: "Minh Quân",
    role: "Thám tử",
    summary: "",
    description: "",
    aliases: ["Quân"],
    visibleToAI: true,
  },
  {
    id: "cx-2",
    category: "character",
    name: "Ẩn Danh",
    role: "Phản diện",
    summary: "",
    description: "",
    visibleToAI: false,
  },
];

describe("workshopHelpers (Workshop Chat 2.0)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("returns 4 starter prompts adapted to empty vs drafted chapters", () => {
    const emptyStarters = getWorkshopStarterPrompts({ hasProse: false, isOneShot: true });
    expect(emptyStarters).toHaveLength(4);
    expect(emptyStarters[0].id).toBe("hook");

    const draftedStarters = getWorkshopStarterPrompts({ hasProse: true, isOneShot: false });
    expect(draftedStarters).toHaveLength(4);
    expect(draftedStarters.map((s) => s.id)).toEqual(["unblock", "logic", "twist", "dialogue"]);
  });

  it("detects, inserts, and extracts @mention Codex references while ignoring hidden entries", () => {
    const mention = findActiveAtMention("Hỏi về @min", 11);
    expect(mention).toEqual({ start: 7, end: 11, query: "min" });
    expect(findActiveAtMention("email@example.com", 17)).toBeNull();

    const applied = applyAtMentionSelection("Hỏi về @min nhé", mention!, "Minh Quân");
    expect(applied.nextText).toBe("Hỏi về @Minh Quân  nhé");

    expect(extractMentionedCodexIds("@Quân và @Ẩn Danh nên làm gì?", SAMPLE_CODEX)).toEqual([
      "cx-1",
    ]);
  });

  it("strips conversational preambles/outros while keeping clean markdown/prose intact", () => {
    expect(extractCleanWorkshopExcerpt("## Kiếm Gãy\nMột thanh cổ kiếm mang lời nguyền.")).toBe(
      "## Kiếm Gãy\nMột thanh cổ kiếm mang lời nguyền."
    );

    const messy =
      "Chào bạn! Dưới đây là gợi ý cho cảnh tiếp theo:\nAnh xoay ngược tấm ảnh và sững người.\n\nBạn có muốn tôi viết tiếp không?";
    expect(extractCleanWorkshopExcerpt(messy)).toBe("Anh xoay ngược tấm ảnh và sững người.");
  });

  it("persists and caps per-story side threads safely in localStorage", () => {
    const many = Array.from({ length: MAX_SIDE_WORKSHOP_THREADS + 2 }, (_, i) => ({
      id: `side-${i}`,
      name: `Chủ đề ${i}`,
      messages: [{ id: `m-${i}`, role: "user" as const, content: "Hi", createdAt: i }],
      updatedAt: i,
    }));

    saveSideWorkshopThreads("story-99", many);
    const loaded = loadSideWorkshopThreads("story-99");
    expect(loaded).toHaveLength(MAX_SIDE_WORKSHOP_THREADS);
    expect(loaded[0].name).toBe("Chủ đề 0");
  });
});
