// /lib/features/novelcrafter/storyBibleLimits.test.ts
import { describe, expect, it } from "vitest";
import { StoryBibleSchema } from "./types";
import {
  CHARACTER_DETAIL_MAX_CHARS,
  CHARACTER_TRAITS_MAX_CHARS,
  normalizeStoryBible,
} from "./storyBibleLimits";

describe("storyBibleLimits (5C TC-04 & TC-P1-06)", () => {
  it("preserves section & per-field visibility booleans, allows 4,000 chars for traits, and clamps other detail fields to 2,000 chars", () => {
    const oversizedDetail = "K".repeat(CHARACTER_DETAIL_MAX_CHARS + 450);
    const validLongTraits = "T".repeat(3_500);
    const oversizedTraits = "M".repeat(CHARACTER_TRAITS_MAX_CHARS + 500);
    const normalized = normalizeStoryBible({
      braindump: "Ý tưởng gốc",
      braindumpVisibleToAI: false,
      genre: "Hiện thực",
      genreVisibleToAI: false,
      style: "Câu ngắn",
      styleVisibleToAI: true,
      synopsis: "Tóm tắt",
      synopsisVisibleToAI: false,
      outline: "Ba hồi",
      outlineVisibleToAI: false,
      charactersVisibleToAI: true,
      worldbuildingVisibleToAI: false,
      characterCards: [
        {
          id: "char-1",
          name: "Ông Tư",
          role: "Lái đò",
          appearance: oversizedDetail,
          appearanceVisibleToAI: true,
          traits: oversizedTraits,
          traitsVisibleToAI: false,
          relationships: oversizedDetail,
          relationshipsVisibleToAI: true,
          secret: oversizedDetail,
          secretVisibleToAI: true,
          visibleToAI: true,
        },
        {
          id: "legacy-char",
          name: "Lam",
          traits: validLongTraits,
        },
      ],
    });

    const parsed = StoryBibleSchema.parse(normalized);
    expect(parsed.braindumpVisibleToAI).toBe(false);
    expect(parsed.genreVisibleToAI).toBe(false);
    expect(parsed.styleVisibleToAI).toBe(true);
    expect(parsed.synopsisVisibleToAI).toBe(false);
    expect(parsed.outlineVisibleToAI).toBe(false);
    expect(parsed.worldbuildingVisibleToAI).toBe(false);

    expect(parsed.codexMigrated).toBe(true);
    expect(parsed.characterCards).toEqual([]);
    expect(parsed.worldElements).toEqual([]);

    const card = parsed.codexEntries?.find((entry) => entry.id === "char-1");
    expect(card?.category).toBe("character");
    expect(card?.appearance?.length).toBe(2_000);
    expect(card?.description.length).toBe(4_000);
    expect(card?.relationsText?.length).toBe(2_000);
    expect(card?.privateNotes?.length).toBe(2_000);
    expect(card?.descriptionVisibleToAI).toBe(false);
    expect(card?.privateNotesVisibleToAI).toBe(true);

    // Card with 3,500-char traits keeps full length without truncation and defaults privateNotesVisibleToAI to false
    const legacy = parsed.codexEntries?.find((entry) => entry.id === "legacy-char");
    expect(legacy?.name).toBe("Lam");
    expect(legacy?.description.length).toBe(3_500);
    expect(legacy?.visibleToAI).toBe(true);
    expect(legacy?.privateNotesVisibleToAI).toBe(false);
  });

  it("TC-W2-08: deduplicates colliding IDs in outlineItems, characterCards, and worldElements", () => {
    const normalized = normalizeStoryBible({
      outlineItems: [
        { id: "o", title: "One" },
        { id: "o", title: "Two" },
        { id: "o-2", title: "Three" },
      ],
      characterCards: [
        { id: "c", name: "C1" },
        { id: "c", name: "C2" },
        { id: "c-2", name: "C3" },
      ],
      worldElements: [
        { id: "w", name: "W1" },
        { id: "w", name: "W2" },
        { id: "w-2", name: "W3" },
      ],
    });
    expect(new Set(normalized.outlineItems?.map((x) => x.id)).size).toBe(3);
    expect(normalized.outlineItems?.[0].id).toBe("o");
    expect(new Set(normalized.codexEntries?.map((x) => x.id)).size).toBe(6);
  });

  it("Phase 6: preserves and clamps storyFormat, targetChapterWords, stylePresetId, styleSample, styleDna, and antiAiSlop", () => {
    const normalized = normalizeStoryBible({
      storyFormat: "one_shot",
      targetChapterWords: 99_999,
      stylePresetId: `  ${"p".repeat(120)}  `,
      styleSample: "S".repeat(9_000),
      styleDna: "D".repeat(4_000),
      antiAiSlop: false,
    });
    expect(normalized.storyFormat).toBe("one_shot");
    expect(normalized.targetChapterWords).toBe(6_000);
    expect(normalized.stylePresetId?.length).toBe(80);
    expect(normalized.styleSample?.length).toBe(8_000);
    expect(normalized.styleDna?.length).toBe(3_000);
    expect(normalized.antiAiSlop).toBe(false);

    const invalid = normalizeStoryBible({
      storyFormat: "invalid",
      targetChapterWords: 50,
      antiAiSlop: "yes",
    });
    expect(invalid.storyFormat).toBeUndefined();
    expect(invalid.targetChapterWords).toBe(500);
    expect(invalid.antiAiSlop).toBeUndefined();
  });
});
