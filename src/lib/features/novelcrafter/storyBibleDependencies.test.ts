// /lib/features/novelcrafter/storyBibleDependencies.test.ts
import { describe, expect, it } from "vitest";
import { selectStoryBibleDependencies } from "./storyBibleDependencies";
import { createDefaultStoryState, type StoryBible } from "./types";

const SAMPLE_BIBLE: StoryBible = {
  ...createDefaultStoryState().storyBible,
  braindump: "Seed idea from braindump",
  genre: "Dark Fantasy",
  style: "Gritty third-person",
  synopsis: "Full story synopsis",
  characters: "Hero notes",
  charactersVisibleToAI: true,
  worldbuilding: "World lore",
  worldbuildingVisibleToAI: true,
  outline: "Act I, Act II, Act III",
};

describe("storyBibleDependencies (PB-02..PB-05)", () => {
  it("PB-02: bibleTarget='draft' includes synopsis (or braindump fallback) and outline by default", () => {
    const deps = selectStoryBibleDependencies("bible", SAMPLE_BIBLE, "draft");
    expect(deps.synopsis).toBe("Full story synopsis");
    expect(deps.outline).toBe("Act I, Act II, Act III");
    expect(deps.style).toBe("Gritty third-person");
    expect(deps.genre).toBe("Dark Fantasy");
    expect(deps.characters).toBe("Hero notes");
    expect(deps.worldbuilding).toBe("World lore");

    const emptySynopsisBible: StoryBible = { ...SAMPLE_BIBLE, synopsis: "   " };
    const fallbackDeps = selectStoryBibleDependencies("bible", emptySynopsisBible, "draft");
    expect(fallbackDeps.synopsis).toBe("Seed idea from braindump");
    expect(fallbackDeps.synopsisIsBraindumpFallback).toBe(true);
  });

  it("PB-03 & PB-04: custom contextNodes overrides default Story Bible node selection", () => {
    const writeWithOutline = selectStoryBibleDependencies(
      "write",
      SAMPLE_BIBLE,
      undefined,
      "",
      "auto",
      ["outline", "synopsis"]
    );
    expect(writeWithOutline.outline).toBe("Act I, Act II, Act III");
    expect(writeWithOutline.synopsis).toBe("Full story synopsis");
    expect(writeWithOutline.characters).toBeUndefined();
    expect(writeWithOutline.worldbuilding).toBeUndefined();
    expect(writeWithOutline.style).toBeUndefined();
    expect(writeWithOutline.genre).toBeUndefined();
  });

  it("PB-05: charactersVisibleToAI=false and worldbuildingVisibleToAI=false take precedence over contextNodes", () => {
    const hiddenBible: StoryBible = {
      ...SAMPLE_BIBLE,
      charactersVisibleToAI: false,
      worldbuildingVisibleToAI: false,
    };
    const deps = selectStoryBibleDependencies("write", hiddenBible, undefined, "", "auto", [
      "characters",
      "worldbuilding",
      "style",
    ]);
    expect(deps.characters).toBeUndefined();
    expect(deps.worldbuilding).toBeUndefined();
    expect(deps.style).toBe("Gritty third-person");
  });

  it("5C TC-03: omits braindump, genre, style, synopsis, and outline when section *VisibleToAI flags are false", () => {
    const hiddenAll: StoryBible = {
      ...SAMPLE_BIBLE,
      braindumpVisibleToAI: false,
      genreVisibleToAI: false,
      styleVisibleToAI: false,
      synopsisVisibleToAI: false,
      outlineVisibleToAI: false,
    };

    const draftDeps = selectStoryBibleDependencies("bible", hiddenAll, "draft");
    expect(draftDeps.genre).toBeUndefined();
    expect(draftDeps.style).toBeUndefined();
    expect(draftDeps.synopsis).toBeUndefined();
    expect(draftDeps.outline).toBeUndefined();

    const synopsisDeps = selectStoryBibleDependencies("bible", hiddenAll, "synopsis");
    expect(synopsisDeps.braindump).toBeUndefined();
    expect(synopsisDeps.genre).toBeUndefined();

    const withNodes = selectStoryBibleDependencies("write", hiddenAll, undefined, "", "auto", [
      "genre",
      "style",
      "synopsis",
      "outline",
    ]);
    expect(withNodes.genre).toBeUndefined();
    expect(withNodes.style).toBeUndefined();
    expect(withNodes.synopsis).toBeUndefined();
    expect(withNodes.outline).toBeUndefined();
  });

  it("Phase 6: resolves styleMode='featured' and 'match' through resolveEffectiveStylePrompt while keeping bible:synopsis Case 4A clean", () => {
    const featuredBible: StoryBible = {
      ...SAMPLE_BIBLE,
      styleMode: "featured",
      stylePresetId: "noir_thriller",
      style: "Low light imagery.",
    };
    const featuredDeps = selectStoryBibleDependencies("write", featuredBible);
    expect(featuredDeps.style).toContain("Crisp noir thriller voice");
    expect(featuredDeps.style).toContain("Low light imagery.");

    const synopsisDeps = selectStoryBibleDependencies("bible", featuredBible, "synopsis");
    expect(synopsisDeps).toEqual({
      braindump: featuredBible.braindump,
      genre: featuredBible.genre,
    });

    const matchBible: StoryBible = {
      ...SAMPLE_BIBLE,
      styleMode: "match",
      styleDna: "Cadence: short-long-short.",
      style: "",
    };
    expect(selectStoryBibleDependencies("write", matchBible).style).toBe(
      "Cadence: short-long-short."
    );

    const hiddenMatch: StoryBible = { ...matchBible, styleVisibleToAI: false };
    expect(selectStoryBibleDependencies("write", hiddenMatch).style).toBeUndefined();
    expect(selectStoryBibleDependencies("write", hiddenMatch).styleExemplar).toBeUndefined();

    // TC-04: featured preset attaches language-matched exemplar on prose slots only
    const featuredVi = selectStoryBibleDependencies(
      "write",
      featuredBible,
      undefined,
      "Đêm mưa Đà Lạt.",
      undefined,
      undefined,
      undefined,
      undefined,
      "vi"
    );
    expect(featuredVi.styleExemplar).toBeDefined();
    expect(featuredVi.styleExemplar).toContain("quạt trần");
    expect(synopsisDeps.styleExemplar).toBeUndefined();

    const styleExcluded = selectStoryBibleDependencies(
      "write",
      featuredBible,
      undefined,
      "Rain.",
      undefined,
      ["preceding_prose"]
    );
    expect(styleExcluded.style).toBeUndefined();
    expect(styleExcluded.styleExemplar).toBeUndefined();
  });
});
