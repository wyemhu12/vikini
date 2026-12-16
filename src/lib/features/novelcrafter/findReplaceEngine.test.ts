import { describe, expect, it } from "vitest";
import {
  findMatchesAcrossChapters,
  findMatchesInText,
  MAX_SEARCH_MATCHES,
  replaceAllAcrossChapters,
  replaceMatchesInTiptapMarkdown,
} from "./findReplaceEngine";

describe("findReplaceEngine (TC-P3-07)", () => {
  it("finds case-insensitive and whole-word Unicode matches cleanly and enforces MAX_SEARCH_MATCHES cap", () => {
    const text = "Linh nhìn LinhChi. Linh bước đi.";
    expect(
      findMatchesInText(text, "linh", { caseSensitive: false, wholeWord: false })
    ).toHaveLength(3);
    expect(findMatchesInText(text, "linh", { caseSensitive: false, wholeWord: true })).toHaveLength(
      2
    );
    expect(findMatchesInText(text, "linh", { caseSensitive: true, wholeWord: false })).toEqual([]);
    expect(findMatchesInText(text, "", { caseSensitive: false, wholeWord: false })).toEqual([]);

    const massive = "a ".repeat(6_000);
    expect(findMatchesInText(massive, "a", { caseSensitive: true, wholeWord: true })).toHaveLength(
      MAX_SEARCH_MATCHES
    );
  });

  it("preserves bold/italic marks and :::nc-beat blocks when replacing in-chapter and across chapters", () => {
    const chapters = [
      {
        id: "ch-1",
        title: "Chương 1",
        content: "**Linh** bước vào phòng.\n\n:::nc-beat\n- Nhắc đến Linh trong ghi chú\n:::",
      },
      {
        id: "ch-2",
        title: "Chương 2",
        content: "Không có nhân vật nào.",
      },
      {
        id: "ch-3",
        title: "Chương 3",
        content: "*Linh* mỉm cười.",
      },
    ];

    const groups = findMatchesAcrossChapters(chapters, "Linh", {
      caseSensitive: true,
      wholeWord: true,
    });
    expect(groups.map((g) => g.chapterId)).toEqual(["ch-1", "ch-3"]);

    const single = replaceMatchesInTiptapMarkdown(chapters[0].content, "Linh", "Lan", {
      caseSensitive: true,
      wholeWord: true,
      targetMatchIndex: 0,
    });
    expect(single.replacements).toBe(1);
    expect(single.markdown).toContain("**Lan** bước vào phòng.");
    expect(single.markdown).toContain("- Nhắc đến Linh trong ghi chú");

    const all = replaceAllAcrossChapters(chapters, "Linh", "Lan", {
      caseSensitive: true,
      wholeWord: true,
    });
    expect(all.changedChapterIds).toEqual(["ch-1", "ch-3"]);
    expect(all.totalReplacements).toBe(2);
    expect(all.updates["ch-1"]).toContain("**Lan** bước vào phòng.");
    expect(all.updates["ch-3"]).toContain("*Lan* mỉm cười.");
  });
});
