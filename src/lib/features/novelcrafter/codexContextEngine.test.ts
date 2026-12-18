import { describe, expect, it } from "vitest";
import { createDefaultStoryState } from "./storySchemas";
import {
  filterProgressionsByChapterOrder,
  resolveCodexContextForChapter,
  serializeUnifiedCodexEntries,
} from "./codexContextEngine";

describe("codexContextEngine (TC-02, NP-1, NP-2, NP-3)", () => {
  it("filters progressions <= K, expands 1-hop visible relations, and excludes privateNotes by default", () => {
    const bible = createDefaultStoryState("Chapter 1").storyBible;
    bible.codexEntries = [
      {
        id: "char-a",
        category: "character",
        name: "Minh",
        role: "Hero",
        summary: "Main protagonist",
        description: "Carries an iron seal.",
        relations: [
          { id: "r1", targetId: "loc-b", label: "guards" },
          { id: "r2", targetId: "fac-d", label: "hunted by" },
        ],
        privateNotes: "SECRET_TRAITOR_TWIST",
        visibleToAI: true,
        progressions: [
          { id: "p1", chapterId: "ch-1", note: "Arrived at harbor", createdAt: 1 },
          { id: "p3", chapterId: "ch-3", note: "Broken left wrist", createdAt: 2 },
          { id: "p5", chapterId: "ch-5", note: "Ch.5 Future Spoiler Event", createdAt: 3 },
        ],
      },
      {
        id: "loc-b",
        category: "location",
        name: "Bến Cảng Đỏ",
        role: "Harbor",
        summary: "Old stone pier",
        description: "Foggy dock.",
        relations: [
          { id: "r3", targetId: "item-c", label: "contains" },
          { id: "r4", targetId: "char-a", label: "cycle back" },
        ],
        visibleToAI: true,
      },
      {
        id: "item-c",
        category: "item",
        name: "Kiếm Gỉ Sét",
        role: "Weapon",
        summary: "2-hop target",
        description: "Hidden chest sword.",
        visibleToAI: true,
      },
      {
        id: "fac-d",
        category: "faction",
        name: "Bóng Tối Hội",
        role: "Cult",
        summary: "Hidden cult",
        description: "Must not leak when visibleToAI is false.",
        visibleToAI: false,
      },
    ];

    const chapterIdsOrder = ["ch-1", "ch-2", "ch-3", "ch-4", "ch-5"];
    const resolved = resolveCodexContextForChapter(bible, {
      activeContextText: "Minh walked across the pier alone.",
      activeChapterId: "ch-3",
      chapterIdsOrder,
      mode: "ai",
    });

    expect(resolved.directEntries.map((e) => e.id)).toEqual(["char-a"]);
    expect(resolved.oneHopEntries.map((e) => e.id)).toEqual(["loc-b"]);
    expect(resolved.filteredProgressionsByEntryId.get("char-a")?.map((p) => p.chapterId)).toEqual([
      "ch-1",
      "ch-3",
    ]);

    const serialized = serializeUnifiedCodexEntries(bible, {
      activeContextText: "Minh walked across the pier alone.",
      activeChapterId: "ch-3",
      chapterIdsOrder,
      mode: "ai",
    });

    expect(serialized.charactersText).toContain("Arrived at harbor");
    expect(serialized.charactersText).toContain("Broken left wrist");
    expect(serialized.charactersText).not.toContain("Ch.5 Future Spoiler Event");
    expect(serialized.charactersText).not.toContain("SECRET_TRAITOR_TWIST");
    expect(serialized.worldbuildingText).toContain("Bến Cảng Đỏ");
    expect(serialized.worldbuildingText).not.toContain("Kiếm Gỉ Sét");
    expect(serialized.worldbuildingText).not.toContain("Bóng Tối Hội");
  });

  it("caps 1-hop expansion at maxOneHopEntries (8)", () => {
    const bible = createDefaultStoryState("Chapter 1").storyBible;
    const targets = Array.from({ length: 12 }, (_, idx) => ({
      id: `t-${idx}`,
      category: "lore" as const,
      name: `Target Lore ${idx}`,
      role: "",
      summary: "Short note",
      description: "Details",
      visibleToAI: true,
    }));
    bible.codexEntries = [
      {
        id: "hub",
        category: "character",
        name: "Trung Tâm",
        role: "Hub",
        summary: "Hub character",
        description: "",
        visibleToAI: true,
        relations: targets.map((t, idx) => ({ id: `rel-${idx}`, targetId: t.id, label: "knows" })),
      },
      ...targets,
    ];

    const resolved = resolveCodexContextForChapter(bible, {
      activeContextText: "Trung Tâm looked around.",
      activeChapterId: "ch-1",
      chapterIdsOrder: ["ch-1"],
      mode: "ai",
    });

    expect(resolved.oneHopEntries).toHaveLength(8);
  });

  it("TC-A2-10: strips pruned or invisible relation targets from serialized codex output", () => {
    const bible = createDefaultStoryState("Chapter 1").storyBible;
    bible.codexEntries = [
      {
        id: "hero",
        category: "character",
        name: "Minh",
        role: "Lead",
        summary: "Hero",
        description: "",
        visibleToAI: true,
        relations: [
          { id: "rel-vis", targetId: "ally", label: "allied with" },
          { id: "rel-sec", targetId: "hidden-villain", label: "hunted by" },
        ],
      },
      {
        id: "ally",
        category: "character",
        name: "Lan",
        role: "Support",
        summary: "Ally",
        description: "",
        visibleToAI: true,
      },
      {
        id: "hidden-villain",
        category: "character",
        name: "Trùm Cuối",
        role: "Antagonist",
        summary: "Secret spoiler",
        description: "",
        visibleToAI: false,
      },
    ];

    const serialized = serializeUnifiedCodexEntries(bible, {
      activeContextText: "Minh entered the room.",
      activeChapterId: "ch-1",
      chapterIdsOrder: ["ch-1"],
      mode: "ai",
    });

    expect(serialized.charactersText).toContain("Lan (allied with)");
    expect(serialized.charactersText).not.toContain("hidden-villain");
    expect(serialized.charactersText).not.toContain("hunted by");
  });

  it("TC-MW-05: filterProgressionsByChapterOrder sorts via toSorted without mutating input array", () => {
    const progressions = [
      { id: "p-ch3", chapterId: "ch-3", note: "Third", createdAt: 30 },
      { id: "p-ch1-b", chapterId: "ch-1", note: "First B", createdAt: 20 },
      { id: "p-ch1-a", chapterId: "ch-1", note: "First A", createdAt: 10 },
    ];
    const snapshotIds = progressions.map((p) => p.id);
    const chapterOrderMap = new Map([
      ["ch-1", 0],
      ["ch-2", 1],
      ["ch-3", 2],
    ]);

    const sorted = filterProgressionsByChapterOrder(
      progressions,
      undefined,
      chapterOrderMap,
      "author_export"
    );

    expect(sorted.map((p) => p.id)).toEqual(["p-ch1-a", "p-ch1-b", "p-ch3"]);
    expect(progressions.map((p) => p.id)).toEqual(snapshotIds);
  });
});
