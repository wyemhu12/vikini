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
});
