// /lib/features/novelcrafter/pdfExporter.test.ts
import { describe, expect, it } from "vitest";
import { buildPrintableManuscriptHtml } from "./pdfExporter";
import { createDefaultStoryState } from "./types";

describe("pdfExporter (Phase 8A)", () => {
  it("builds print-ready HTML with escaped metadata, dedication, filtered chapters, and stripped nc-beat blocks", () => {
    const state = createDefaultStoryState("Chương 1: Khởi Đầu");
    state.storyBible.genre = "Kỳ ảo";
    state.storyBible.synopsis = "Hành trình tìm kiếm ánh sáng.";
    state.chapters[0].content =
      ':::nc-beat{"id":"b1"}\nGhi chú ẩn\n:::\n\nGió **mạnh** thổi qua <rừng>.';
    state.chapters.push({
      id: "ch-2",
      title: "Chương 2: Ẩn",
      scenes: "",
      extraInstructions: "",
      summary: "",
      content: "Nội dung chương bị bỏ chọn.",
      feedbackItems: [],
      updatedAt: 2,
    });

    const res = buildPrintableManuscriptHtml({
      storyTitle: "Bình Minh <Đỏ>",
      storyState: state,
      includeStoryBible: true,
      includeChapterSummaries: true,
      language: "vi",
      authorName: "Tác giả A & B",
      dedication: "Tặng những người yêu truyện.",
      selectedChapterIds: [state.chapters[0].id],
    });

    expect(res.chapterCount).toBe(1);
    expect(res.filename).toBe("Bình-Minh-Đỏ.pdf");
    expect(res.html).toContain("@page");
    expect(res.html).toContain("Bình Minh &lt;Đỏ&gt;");
    expect(res.html).toContain("Tác giả A &amp; B");
    expect(res.html).toContain("Tặng những người yêu truyện.");
    expect(res.html).toContain("<strong>mạnh</strong>");
    expect(res.html).toContain("&lt;rừng&gt;");
    expect(res.html).not.toContain("nc-beat");
    expect(res.html).not.toContain("Ghi chú ẩn");
    expect(res.html).not.toContain("Nội dung chương bị bỏ chọn.");
  });
});
