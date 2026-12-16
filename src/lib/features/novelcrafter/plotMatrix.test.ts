// /lib/features/novelcrafter/plotMatrix.test.ts
import { describe, expect, it } from "vitest";
import { createDefaultStoryState, type NovelcrafterChapter } from "./types";
import { buildPlotMatrixKey, computePlotMatrixSnapshot } from "./plotMatrix";

function makeChapter(id: string, title: string, content: string, scenes = ""): NovelcrafterChapter {
  return {
    id,
    title,
    scenes,
    extraInstructions: "",
    content,
    feedbackItems: [],
    updatedAt: 1000,
  };
}

describe("plotMatrix (TC-08)", () => {
  it("detects >= 3 consecutive chapter absences, > 65% POV imbalance, and preserves manual tags + notes", () => {
    const state = createDefaultStoryState("Chương 1");
    state.storyBible.codexEntries = [
      {
        id: "char-a",
        category: "character",
        name: "Minh Anh",
        role: "Chính",
        summary: "",
        description: "",
        visibleToAI: true,
        isPovCharacter: true,
      },
      {
        id: "char-b",
        category: "character",
        name: "Hoàng Long",
        role: "Phụ",
        summary: "",
        description: "",
        visibleToAI: true,
        isPovCharacter: true,
      },
      {
        id: "sub-1",
        category: "subplot",
        name: "Lời nguyền Cổ Thư",
        role: "",
        summary: "",
        description: "",
        visibleToAI: true,
      },
    ];

    const chapters: NovelcrafterChapter[] = [
      makeChapter("ch-1", "Ch 1", "Minh Anh bước vào thư viện."),
      makeChapter("ch-2", "Ch 2", "Hoàng Long đọc bản đồ."),
      makeChapter("ch-3", "Ch 3", "Hoàng Long tìm thấy chìa khóa.", "- Mở rương bí mật"),
      makeChapter("ch-4", "Ch 4", "Hoàng Long rời thành cổ."),
      makeChapter("ch-5", "Ch 5", "Hoàng Long đối đầu sát thủ."),
      makeChapter("ch-6", "Ch 6", "Minh Anh và Hoàng Long gặp lại."),
    ];

    const plotMatrix = {
      cells: {
        [buildPlotMatrixKey("ch-1", "char-b")]: { isPov: true },
        [buildPlotMatrixKey("ch-2", "char-b")]: { isPov: true },
        [buildPlotMatrixKey("ch-3", "char-b")]: { isPov: true },
        [buildPlotMatrixKey("ch-4", "char-b")]: { isPov: true },
        [buildPlotMatrixKey("ch-5", "char-b")]: { isPov: true },
        [buildPlotMatrixKey("ch-6", "char-a")]: { isPov: true },
        [buildPlotMatrixKey("ch-3", "sub-1")]: { tagged: true, note: "Khởi phát" },
      },
    };

    const charSnap = computePlotMatrixSnapshot({
      chapters,
      storyBible: state.storyBible,
      plotMatrix,
      columnMode: "characters",
      rowMode: "chapters",
    });

    expect(charSnap.statsByEntity["char-a"].longestAbsenceStreak).toBe(4);
    expect(charSnap.statsByEntity["char-a"].hasAbsenceWarning).toBe(true);
    expect(charSnap.statsByEntity["char-b"].chaptersAppeared).toBe(6);

    const povSnap = computePlotMatrixSnapshot({
      chapters,
      storyBible: state.storyBible,
      plotMatrix,
      columnMode: "pov",
      rowMode: "chapters",
    });
    expect(povSnap.statsByEntity["char-b"].povShareRatio).toBeCloseTo(5 / 6, 4);
    expect(povSnap.statsByEntity["char-b"].hasPovImbalanceWarning).toBe(true);

    const subplotSnap = computePlotMatrixSnapshot({
      chapters,
      storyBible: state.storyBible,
      plotMatrix,
      columnMode: "subplots",
      rowMode: "chapters",
    });
    expect(subplotSnap.cellsByRowEntity["ch-3::sub-1"].cell).toEqual({
      tagged: true,
      note: "Khởi phát",
    });
    expect(subplotSnap.cellsByRowEntity["ch-3::sub-1"].active).toBe(true);

    // No false absence warnings when story has < 4 chapters
    const shortSnap = computePlotMatrixSnapshot({
      chapters: chapters.slice(0, 3),
      storyBible: state.storyBible,
      plotMatrix,
      columnMode: "characters",
      rowMode: "chapters",
    });
    expect(shortSnap.statsByEntity["char-a"].hasAbsenceWarning).toBe(false);
  });
});
