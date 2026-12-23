import { describe, expect, it } from "vitest";
import { createDefaultStoryState } from "./storySchemas";
import {
  getEffectiveCodexEntries,
  migrateLegacyBibleToUnifiedCodex,
  parseAiTextIntoCodexEntries,
} from "./codexMigration";

describe("codexMigration", () => {
  it("TC-01: migrates characterCards, worldElements, headings, and free-form prose idempotently without losing sentences", () => {
    const base = createDefaultStoryState("Chapter 1").storyBible;
    base.characterCards = [
      {
        id: "char-1",
        name: "Linh",
        role: "Protagonist",
        traits: "Calm strategist",
        secret: "Hidden royal blood",
        relationships: "Mentored by Elder",
        visibleToAI: true,
        aliases: ["Linh Nhi"],
      },
    ];
    base.worldElements = [
      {
        id: "world-1",
        name: "Hắc Sơn Hội",
        category: "Phe phái",
        description: "Secret mountain guild",
        visibleToAI: true,
      },
    ];
    base.characters = "Lời mở đầu tự do.\n\n### Minh Quân\nTướng quân biên ải.";
    base.worldbuilding =
      "Thế giới có linh khí đang cạn kiệt.\n\n### Ngọc Tỷ\nVật phẩm truyền quốc.";

    const first = migrateLegacyBibleToUnifiedCodex(base);
    expect(first.codexMigrated).toBe(true);
    expect(first.characterCards).toEqual([]);
    expect(first.worldElements).toEqual([]);
    expect(first.characters).toBe("");
    expect(first.worldbuilding).toBe("");

    const names = (first.codexEntries ?? []).map((e) => e.name);
    expect(names).toContain("Linh");
    expect(names).toContain("Hắc Sơn Hội");
    expect(names).toContain("Minh Quân");
    expect(names).toContain("Ngọc Tỷ");
    const joinedDescriptions = (first.codexEntries ?? []).map((e) => e.description).join("\n");
    expect(joinedDescriptions).toContain("Lời mở đầu tự do.");
    expect(joinedDescriptions).toContain("Thế giới có linh khí đang cạn kiệt.");
    expect(joinedDescriptions).toContain("Tướng quân biên ải.");

    const guild = first.codexEntries?.find((e) => e.name === "Hắc Sơn Hội");
    expect(guild?.category).toBe("faction");
    const item = first.codexEntries?.find((e) => e.name === "Ngọc Tỷ");
    expect(item?.category).toBe("item");
    const freeEntry = first.codexEntries?.find((e) => e.migratedFrom === "legacy_characters");
    expect(freeEntry?.alwaysInclude).toBe(true);
    expect(first.codexEntries?.find((e) => e.name === "Linh")?.privateNotesVisibleToAI).toBe(false);

    // Idempotent second pass
    const second = migrateLegacyBibleToUnifiedCodex(first);
    expect(second).toEqual(first);
  });

  it("reads effective codex entries seamlessly from unmigrated and migrated bibles", () => {
    const base = createDefaultStoryState("Chapter 1").storyBible;
    base.characterCards = [
      {
        id: "char-legacy",
        name: "An",
        role: "Scout",
        traits: "Fast runner",
        visibleToAI: true,
      },
    ];
    expect(getEffectiveCodexEntries(base).map((e) => e.name)).toContain("An");
  });

  it("merges AI text non-destructively into existing codex entries for handleApplyToBible", () => {
    const existing = parseAiTextIntoCodexEntries("characters", "### Kael\nSilent blade", [], 1000);
    expect(existing).toHaveLength(1);
    const merged = parseAiTextIntoCodexEntries(
      "characters",
      "### Kael\nDuplicate should skip\n\n### Lyra\nHealer from north",
      existing,
      2000
    );
    expect(merged).toHaveLength(2);
    expect(merged.find((e) => e.name === "Kael")?.description).toBe("Silent blade");
    expect(merged.find((e) => e.name === "Lyra")?.description).toBe("Healer from north");
  });

  it("NP-04: uses Vietnamese '(cũ)' fallback labels with zero '(Legacy)' leaks", () => {
    const base = createDefaultStoryState("Chapter 1").storyBible;
    base.characters = "Ghi chú không có tiêu đề";
    base.worldbuilding = "Mở đầu thế giới.\n\n### Thành Cổ\nMô tả.";

    const migrated = migrateLegacyBibleToUnifiedCodex(base);
    const names = (migrated.codexEntries ?? []).map((e) => e.name);
    expect(names).toContain("Ghi chú nhân vật (cũ)");
    expect(names).toContain("Ghi chú thế giới chung (cũ)");
    for (const name of names) {
      expect(name).not.toContain("(Legacy)");
    }

    const baseWorldNoHeading = createDefaultStoryState("Chapter 1").storyBible;
    baseWorldNoHeading.worldbuilding = "Chỉ có ghi chú thế giới tự do.";
    const migratedWorld = migrateLegacyBibleToUnifiedCodex(baseWorldNoHeading);
    expect(migratedWorld.codexEntries?.map((e) => e.name)).toContain("Ghi chú thế giới (cũ)");
  });
});
