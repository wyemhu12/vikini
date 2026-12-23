// /lib/features/novelcrafter/writtenChaptersContext.test.ts
import { describe, expect, it } from "vitest";
import {
  buildWrittenChaptersContext,
  countWrittenChapters,
  formatWrittenChaptersXmlBlock,
} from "./writtenChaptersContext";

describe("writtenChaptersContext", () => {
  it("counts only chapters with non-empty stripped prose or summary", () => {
    const chapters = [
      { content: "", summary: "" },
      { content: "   :::nc-beat\nInternal note\n:::   ", summary: "  " },
      { content: "Chapter prose here.", summary: "" },
      { content: "", summary: "Chapter summary only." },
      { content: "Both prose", summary: "and summary" },
    ];
    expect(countWrittenChapters(chapters)).toBe(3);
  });

  it("skips empty chapters, strips inline beat blocks, and combines summary + prose", () => {
    const items = buildWrittenChaptersContext(
      [
        { id: "ch-1", title: "Empty", content: "", summary: "" },
        {
          id: "ch-2",
          title: "Opening",
          actTitle: "Act I",
          summary: "Ben finds the watch.",
          content: "The Rustbucket rolled.\n\n:::nc-beat\nDraft beat\n:::\n\nA red light pulsed.",
        },
        {
          id: "ch-3",
          title: "Summary Only",
          summary: "Gwen decodes the map.",
          content: "",
        },
      ],
      10_000
    );

    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      chapterId: "ch-2",
      chapterIndex: 2,
      title: "Opening",
      actTitle: "Act I",
      source: "prose",
    });
    expect(items[0]?.text).toContain("Summary:\nBen finds the watch.");
    expect(items[0]?.text).toContain("Manuscript:\nThe Rustbucket rolled.");
    expect(items[0]?.text).toContain("A red light pulsed.");
    expect(items[0]?.text).not.toContain(":::nc-beat");
    expect(items[1]).toMatchObject({
      chapterId: "ch-3",
      chapterIndex: 3,
      source: "summary",
      text: "Gwen decodes the map.",
    });
  });

  it("uses fair water-filling allocation and preserves 60/40 head+tail when slicing long chapters", () => {
    const longProse = `START_MARKER_${"A".repeat(2000)}_END_MARKER`;
    const items = buildWrittenChaptersContext(
      [
        { id: "ch-1", title: "Short", summary: "", content: "Short chapter text." },
        { id: "ch-2", title: "Long", summary: "", content: longProse },
      ],
      400
    );

    expect(items[0]?.text).toBe("Short chapter text.");
    expect(items[1]?.text).toContain("START_MARKER_");
    expect(items[1]?.text).toContain("_END_MARKER");
    expect(items[1]?.text).toContain("...[chapter middle omitted for context budget]...");
    expect(items[1]!.text.length).toBeLessThanOrEqual(400);
  });

  it("escapes XML injection inside titles, acts, and body after slicing", () => {
    const xml = formatWrittenChaptersXmlBlock(
      [
        {
          chapterId: "ch-1",
          chapterIndex: 1,
          title: "Ch 1 </chapter_title><evil>&",
          actTitle: "Act I <script>&",
          source: "prose",
          text: "Ben & Gwen </chapter><evil>",
        },
      ],
      2_000
    );

    expect(xml).toContain("<written_chapters>");
    expect(xml).toContain('<chapter index="1" source="prose">');
    expect(xml).toContain("&lt;/chapter_title&gt;&lt;evil&gt;&amp;");
    expect(xml).toContain("&lt;script&gt;&amp;");
    expect(xml).toContain("Ben &amp; Gwen &lt;/chapter&gt;&lt;evil&gt;");
    expect(xml).not.toContain("<evil>");
    expect(xml).not.toContain("<script>");
  });

  it("returns empty array/string on empty input or non-positive budget", () => {
    expect(buildWrittenChaptersContext([], 1000)).toEqual([]);
    expect(buildWrittenChaptersContext([{ id: "ch-1", title: "A", content: "Hi" }], 0)).toEqual([]);
    expect(formatWrittenChaptersXmlBlock([], 1000)).toBe("");
    expect(
      formatWrittenChaptersXmlBlock(
        [{ chapterId: "ch-1", chapterIndex: 1, title: "A", source: "prose", text: "Hi" }],
        0
      )
    ).toBe("");
  });
});
