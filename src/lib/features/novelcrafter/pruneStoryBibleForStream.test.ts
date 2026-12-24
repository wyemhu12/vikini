// /lib/features/novelcrafter/pruneStoryBibleForStream.test.ts
import { describe, expect, it } from "vitest";
import { needsBraindumpForStream, pruneStoryBibleForStream } from "./pruneStoryBibleForStream";
import { createDefaultStoryState, type StoryBible } from "./types";

describe("pruneStoryBibleForStream", () => {
  const sampleBible: StoryBible = {
    ...createDefaultStoryState().storyBible,
    braindump: "Raw braindump notes",
    synopsis: "Main synopsis",
    characters: "Freeform character notes",
    charactersVisibleToAI: true,
    characterCards: [
      { id: "c1", name: "Visible Hero", role: "Lead", traits: "Brave", visibleToAI: true },
      { id: "c2", name: "Hidden NPC", role: "Side", traits: "Secret", visibleToAI: false },
    ],
    worldbuilding: "Freeform world lore",
    worldbuildingVisibleToAI: true,
    worldElements: [
      {
        id: "w1",
        name: "Citadel",
        category: "Location",
        description: "High tower",
        visibleToAI: true,
      },
      {
        id: "w2",
        name: "Hidden Vault",
        category: "Secret",
        description: "Locked",
        visibleToAI: false,
      },
    ],
  };

  it("retains braindump only when feature is bible and target is synopsis or outline", () => {
    const forSynopsis = pruneStoryBibleForStream(sampleBible, "bible", "synopsis");
    const forOutline = pruneStoryBibleForStream(sampleBible, "bible", "outline");
    const forWrite = pruneStoryBibleForStream(sampleBible, "write");

    expect(forSynopsis.braindump).toBe("Raw braindump notes");
    expect(forOutline.braindump).toBe("Raw braindump notes");
    expect(forWrite.braindump).toBe("");
  });

  it("TC-B1-04 & TC-B1-05: retains braindump fallback only when synopsis is empty for writeMode='first_draft_rough'", () => {
    const emptySynopsisBible: StoryBible = {
      ...sampleBible,
      synopsis: "   ",
      braindump: "Seed idea",
    };

    // TC-B1-04: first_draft_rough with empty synopsis keeps braindump
    const roughEmptySynopsis = pruneStoryBibleForStream(
      emptySynopsisBible,
      "write",
      undefined,
      "",
      "first_draft_rough"
    );
    expect(roughEmptySynopsis.braindump).toBe("Seed idea");
    expect(needsBraindumpForStream("write", undefined, "first_draft_rough", "   ")).toBe(true);

    // TC-B1-05 (negative): first_draft_rough with non-empty synopsis, auto mode, or rewrite strips braindump
    const roughWithSynopsis = pruneStoryBibleForStream(
      sampleBible,
      "write",
      undefined,
      "",
      "first_draft_rough"
    );
    expect(roughWithSynopsis.braindump).toBe("");

    const autoEmptySynopsis = pruneStoryBibleForStream(
      emptySynopsisBible,
      "write",
      undefined,
      "",
      "auto"
    );
    expect(autoEmptySynopsis.braindump).toBe("");

    const rewriteEmptySynopsis = pruneStoryBibleForStream(emptySynopsisBible, "rewrite");
    expect(rewriteEmptySynopsis.braindump).toBe("");
  });

  it("filters out individual cards with visibleToAI === false while keeping visible ones", () => {
    const pruned = pruneStoryBibleForStream(sampleBible, "write");

    expect(pruned.characters).toBe("Freeform character notes");
    expect(pruned.characterCards).toHaveLength(1);
    expect(pruned.characterCards[0]?.name).toBe("Visible Hero");
    expect(pruned.worldbuilding).toBe("Freeform world lore");
    expect(pruned.worldElements).toHaveLength(1);
    expect(pruned.worldElements[0]?.name).toBe("Citadel");
  });

  it("strips all characters and worldbuilding when section visibility toggles are false", () => {
    const hiddenSectionsBible: StoryBible = {
      ...sampleBible,
      charactersVisibleToAI: false,
      worldbuildingVisibleToAI: false,
    };

    const pruned = pruneStoryBibleForStream(hiddenSectionsBible, "write");

    expect(pruned.characters).toBe("");
    expect(pruned.characterCards).toEqual([]);
    expect(pruned.worldbuilding).toBe("");
    expect(pruned.worldElements).toEqual([]);
  });

  it("PR-02..PR-05: respects bible:draft braindump fallback, custom contextNodes pruning, and preserves target field during bible rewrite", () => {
    const emptySynopsisBible: StoryBible = {
      ...sampleBible,
      synopsis: "   ",
      braindump: "Draft fallback seed",
      outline: "Full outline",
    };

    // PR-02: bibleTarget='draft' retains braindump when synopsis is empty
    const draftPruned = pruneStoryBibleForStream(emptySynopsisBible, "bible", "draft");
    expect(draftPruned.braindump).toBe("Draft fallback seed");

    // PR-03: write with contextNodes=['synopsis','outline'] retains braindump when synopsis is empty
    const writeWithSynopsisNode = pruneStoryBibleForStream(
      emptySynopsisBible,
      "write",
      undefined,
      "",
      "auto",
      ["synopsis", "outline"]
    );
    expect(writeWithSynopsisNode.braindump).toBe("Draft fallback seed");
    expect(writeWithSynopsisNode.outline).toBe("Full outline");
    expect(writeWithSynopsisNode.characters).toBe("");
    expect(writeWithSynopsisNode.characterCards).toEqual([]);

    // PR-04: write with contextNodes=['style','scenes'] strips characters, worldbuilding, synopsis, outline
    const leanPruned = pruneStoryBibleForStream(sampleBible, "write", undefined, "", "auto", [
      "style",
      "scenes",
    ]);
    expect(leanPruned.characters).toBe("");
    expect(leanPruned.characterCards).toEqual([]);
    expect(leanPruned.worldbuilding).toBe("");
    expect(leanPruned.worldElements).toEqual([]);
    expect(leanPruned.synopsis).toBe("");

    // PR-05: bible rewrite target field is preserved even when omitted from contextNodes
    const rewriteCharactersPruned = pruneStoryBibleForStream(
      sampleBible,
      "bible",
      "characters",
      "",
      undefined,
      ["synopsis"]
    );
    expect(rewriteCharactersPruned.characters).toBe("Freeform character notes");
    expect(rewriteCharactersPruned.characterCards).toHaveLength(1);
  });

  it("5C TC-03: strips hidden sections and hidden character fields from stream payload while keeping direct bible rewrite target", () => {
    const hiddenBible: StoryBible = {
      ...sampleBible,
      braindumpVisibleToAI: false,
      genre: "Hiện thực",
      genreVisibleToAI: false,
      style: "Câu ngắn",
      styleVisibleToAI: false,
      synopsisVisibleToAI: false,
      outline: "Hồi 1",
      outlineItems: [{ id: "o1", type: "act", title: "Hồi 1", summary: "Mở đầu" }],
      outlineVisibleToAI: false,
      characterCards: [
        {
          id: "c1",
          name: "Ông Tư",
          role: "Lái đò",
          appearance: "Gầy, da sạm",
          traits: "Ít nói",
          traitsVisibleToAI: false,
          relationships: "Cứu Lam",
          secret: "Người gửi thư",
          visibleToAI: true,
          alwaysInclude: true,
        },
      ],
    };

    const writePruned = pruneStoryBibleForStream(
      hiddenBible,
      "write",
      undefined,
      "",
      "first_draft_rough"
    );
    expect(writePruned.braindump).toBe("");
    expect(writePruned.genre).toBe("");
    expect(writePruned.style).toBe("");
    expect(writePruned.synopsis).toBe("");
    expect(writePruned.outline).toBe("");
    expect(writePruned.outlineItems).toEqual([]);
    expect(writePruned.characterCards).toHaveLength(1);
    expect(writePruned.characterCards[0]?.appearance).toBe("Gầy, da sạm");
    expect(writePruned.characterCards[0]?.traits).toBe("");
    expect(writePruned.characterCards[0]?.secret).toBeUndefined();

    // Direct rewrite on hidden synopsis keeps synopsis as <current_section> without leaking hidden outline/genre
    const directSynopsisRewrite = pruneStoryBibleForStream(hiddenBible, "bible", "synopsis");
    expect(directSynopsisRewrite.synopsis).toBe("Main synopsis");
    expect(directSynopsisRewrite.braindump).toBe("");
    expect(directSynopsisRewrite.genre).toBe("");
    expect(directSynopsisRewrite.outline).toBe("");
  });

  it("NP-1 & NP-2: strips future progressions (> activeChapterId) and privateNotes before leaving client", () => {
    const codexBible: StoryBible = {
      ...sampleBible,
      codexEntries: [
        {
          id: "cx-1",
          category: "character",
          name: "Minh",
          role: "Hero",
          summary: "Lead",
          description: "Steadfast",
          privateNotes: "SECRET_PLOT_TWIST",
          visibleToAI: true,
          progressions: [
            { id: "p1", chapterId: "ch-1", note: "Ch.1 Past note", createdAt: 1 },
            { id: "p5", chapterId: "ch-5", note: "Ch.5 Future spoiler", createdAt: 2 },
          ],
        },
      ],
    };

    const pruned = pruneStoryBibleForStream(
      codexBible,
      "write",
      undefined,
      "Minh enters the hall.",
      "auto",
      undefined,
      "ch-2",
      ["ch-1", "ch-2", "ch-5"]
    );
    expect(pruned.codexEntries).toHaveLength(1);
    expect(pruned.codexEntries?.[0].privateNotes).toBeUndefined();
    expect(pruned.codexEntries?.[0].progressions?.map((p) => p.chapterId)).toEqual(["ch-1"]);
  });

  it("TC-A2-10: strips pruned or invisible relation targets from codexEntries and hides genre when genreVisibleToAI === false", () => {
    const codexBible: StoryBible = {
      ...sampleBible,
      genre: "Hidden Cosmic Horror",
      genreVisibleToAI: false,
      codexEntries: [
        {
          id: "cx-1",
          category: "character",
          name: "Minh",
          role: "Hero",
          summary: "Lead",
          description: "",
          visibleToAI: true,
          relations: [
            { id: "r-keep", targetId: "cx-2", label: "allied with" },
            { id: "r-drop", targetId: "cx-hidden", label: "fears" },
          ],
        },
        {
          id: "cx-2",
          category: "character",
          name: "Lan",
          role: "Ally",
          summary: "Friend",
          description: "",
          visibleToAI: true,
        },
        {
          id: "cx-hidden",
          category: "character",
          name: "Shadow Master",
          role: "Boss",
          summary: "Hidden",
          description: "",
          visibleToAI: false,
        },
      ],
    };

    const pruned = pruneStoryBibleForStream(
      codexBible,
      "write",
      undefined,
      "Minh looked at the door.",
      "auto",
      undefined,
      "ch-1",
      ["ch-1"]
    );
    expect(pruned.genre).toBe("");
    const minh = pruned.codexEntries?.find((e) => e.id === "cx-1");
    expect(minh?.relations?.map((r) => r.targetId)).toEqual(["cx-2"]);
  });

  it("TC-04 (Loại C): keeps capped styleSample excerpt (<= 600 chars) for match+prose, full for style_dna, undefined for whitespace/non-match/hidden", () => {
    const longSample = `${"Crisp noir rain hit the shutters. ".repeat(30)}Trailing end.`;
    const styledBible: StoryBible = {
      ...sampleBible,
      styleMode: "match",
      stylePresetId: "noir_thriller",
      styleSample: longSample,
      styleDna: "Short punchy sentences.",
      storyFormat: "one_shot",
      targetChapterWords: 3500,
      antiAiSlop: true,
    };

    const normalWrite = pruneStoryBibleForStream(styledBible, "write");
    expect(normalWrite.styleSample).toBeDefined();
    expect(normalWrite.styleSample!.length).toBeLessThanOrEqual(600);
    expect(normalWrite.stylePresetId).toBe("noir_thriller");
    expect(normalWrite.styleDna).toBe("Short punchy sentences.");
    expect(normalWrite.storyFormat).toBe("one_shot");
    expect(normalWrite.targetChapterWords).toBe(3500);
    expect(normalWrite.antiAiSlop).toBe(true);

    const whitespaceWrite = pruneStoryBibleForStream(
      { ...styledBible, styleSample: "   \n\t  " },
      "write"
    );
    expect(whitespaceWrite.styleSample).toBeUndefined();

    const nonProse = pruneStoryBibleForStream(styledBible, "brainstorm");
    expect(nonProse.styleSample).toBeUndefined();

    const staleDraftWithWizard = pruneStoryBibleForStream(
      styledBible,
      "bible",
      "draft",
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      "blueprint"
    );
    expect(staleDraftWithWizard.styleSample).toBeUndefined();

    const dnaTask = pruneStoryBibleForStream(
      styledBible,
      "bible",
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      "style_dna"
    );
    expect(dnaTask.styleSample).toBe(longSample);

    const hiddenStyle = pruneStoryBibleForStream(
      { ...styledBible, styleVisibleToAI: false },
      "write"
    );
    expect(hiddenStyle.stylePresetId).toBeUndefined();
    expect(hiddenStyle.styleDna).toBeUndefined();
    expect(hiddenStyle.styleSample).toBeUndefined();
  });

  it("retains braindump for wizardTask='interview' and 'blueprint' even when synopsis exists, visibility is off, or contextNodes are set", () => {
    const restrictedBible: StoryBible = {
      ...sampleBible,
      braindump: "Một thám tử mất trí nhớ ở Đà Lạt.",
      braindumpVisibleToAI: false,
      synopsis: "Old synopsis",
      synopsisVisibleToAI: false,
      stylePresetId: "noir_thriller",
      styleVisibleToAI: false,
    };

    expect(
      needsBraindumpForStream(
        "bible",
        undefined,
        undefined,
        "Old synopsis",
        ["outline"],
        "interview"
      )
    ).toBe(true);
    expect(
      needsBraindumpForStream(
        "bible",
        undefined,
        undefined,
        "Old synopsis",
        ["outline"],
        "blueprint"
      )
    ).toBe(true);

    const interviewPruned = pruneStoryBibleForStream(
      restrictedBible,
      "bible",
      undefined,
      undefined,
      undefined,
      ["outline"],
      undefined,
      undefined,
      "interview"
    );
    expect(interviewPruned.braindump).toBe("Một thám tử mất trí nhớ ở Đà Lạt.");

    const blueprintPruned = pruneStoryBibleForStream(
      restrictedBible,
      "bible",
      undefined,
      undefined,
      undefined,
      ["outline"],
      undefined,
      undefined,
      "blueprint"
    );
    expect(blueprintPruned.braindump).toBe("Một thám tử mất trí nhớ ở Đà Lạt.");
    expect(blueprintPruned.stylePresetId).toBe("noir_thriller");
  });
});
