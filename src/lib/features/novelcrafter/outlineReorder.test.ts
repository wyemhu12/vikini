// /lib/features/novelcrafter/outlineReorder.test.ts
import { describe, expect, it } from "vitest";
import type { NovelcrafterChapter } from "./types";
import { reorderActs, reorderChapters, reorderSceneBeats } from "./outlineReorder";

function makeChapter(id: string, title: string, actTitle?: string): NovelcrafterChapter {
  return {
    id,
    title,
    ...(actTitle ? { actTitle } : {}),
    scenes: "",
    extraInstructions: "",
    content: "",
    feedbackItems: [],
    updatedAt: 1000,
  };
}

describe("outlineReorder (TC-07a-d)", () => {
  it("reorders chapters within the same act and across acts while updating actTitle", () => {
    const chapters = [
      makeChapter("c1", "Ch.1", "Hồi 1"),
      makeChapter("c2", "Ch.2", "Hồi 1"),
      makeChapter("c3", "Ch.3", "Hồi 1"),
      makeChapter("c4", "Ch.4", "Hồi 2"),
    ];

    const sameAct = reorderChapters(chapters, "c3", "c1");
    expect(sameAct.map((c) => c.id)).toEqual(["c3", "c1", "c2", "c4"]);
    expect(sameAct[0].actTitle).toBe("Hồi 1");

    const crossAct = reorderChapters(chapters, "c1", "c4", "Hồi 2");
    expect(crossAct.map((c) => c.id)).toEqual(["c2", "c3", "c4", "c1"]);
    expect(crossAct.find((c) => c.id === "c1")?.actTitle).toBe("Hồi 2");
    expect(chapters.map((c) => c.id)).toEqual(["c1", "c2", "c3", "c4"]);
  });

  it("reorders entire act groups while preserving internal chapter order in each act", () => {
    const chapters = [
      makeChapter("c1", "Ch.1", "Hồi 1"),
      makeChapter("c2", "Ch.2", "Hồi 1"),
      makeChapter("c3", "Ch.3", "Hồi 2"),
      makeChapter("c4", "Ch.4", "Hồi 2"),
    ];

    const swapped = reorderActs(chapters, "1-Hồi 2", "0-Hồi 1");
    expect(swapped.map((c) => c.id)).toEqual(["c3", "c4", "c1", "c2"]);
  });

  it("reorders scene beats and formats valid Markdown bullets", () => {
    const raw = "- Beat một\n- Beat hai\n- Beat ba";
    const moved = reorderSceneBeats(raw, 2, 0);
    expect(moved).toBe("- Beat ba\n- Beat một\n- Beat hai");
    expect(reorderSceneBeats(raw, 5, 0)).toBe(raw);
  });
});
