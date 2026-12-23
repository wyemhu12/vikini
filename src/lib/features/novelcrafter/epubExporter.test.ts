// /lib/features/novelcrafter/epubExporter.test.ts
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { buildManuscriptEpubBlob } from "./epubExporter";
import { createDefaultStoryState } from "./types";

describe("epubExporter (TC-09)", () => {
  it("builds a valid EPUB3 package with STORE mimetype first, XML escaping, and stripped nc-beat blocks", async () => {
    const state = createDefaultStoryState("<Chiến & Hòa>");
    state.storyBible.synopsis = "Thế giới cổ đại & phép thuật.";
    state.chapters[0].actTitle = "Hồi 1";
    state.chapters[0].summary = "Tóm tắt <quan trọng>";
    state.chapters[0].content = [
      ':::nc-beat{"id":"b1","label":"B1"}',
      "Nội dung beat ẩn",
      ":::",
      "",
      "Đoạn **đậm** *nghiêng*.",
      "> Lời thoại & ghi chú",
      "***",
    ].join("\n");

    const result = await buildManuscriptEpubBlob({
      storyTitle: "<Chiến & Hòa>",
      storyState: state,
      includeStoryBible: true,
      includeChapterSummaries: true,
      language: "vi",
    });

    expect(result.filename).toBe("Chiến-&-Hòa.epub");
    expect(result.blob.size).toBeGreaterThan(0);

    const bytes = new Uint8Array(await result.blob.arrayBuffer());
    const zip = await JSZip.loadAsync(bytes);
    const entryNames = Object.keys(zip.files);
    expect(entryNames[0]).toBe("mimetype");
    expect(await zip.file("mimetype")?.async("string")).toBe("application/epub+zip");
    expect(zip.file("META-INF/container.xml")).not.toBeNull();
    expect(zip.file("OEBPS/content.opf")).not.toBeNull();
    expect(zip.file("OEBPS/nav.xhtml")).not.toBeNull();

    const chXhtml = await zip.file("OEBPS/chapter-1.xhtml")?.async("string");
    expect(chXhtml).toBeDefined();
    expect(chXhtml).toContain("&lt;Chiến &amp; Hòa&gt;");
    expect(chXhtml).toContain("&lt;quan trọng&gt;");
    expect(chXhtml).not.toContain("nc-beat");
    expect(chXhtml).not.toContain("Nội dung beat ẩn");
  });

  it("TC-A2-12: forwards chapterIdsOrder and renders <del>, <ul>, <ol> in chapter XHTML", async () => {
    const state = createDefaultStoryState("Kiểm thử EPUB");
    state.storyBible.codexEntries = [
      {
        id: "codex-1",
        name: "Nhân vật A",
        category: "character",
        role: "",
        summary: "",
        aliases: [],
        description: "Mô tả",
        visibleToAI: true,
        progressions: [
          { id: "p-1", chapterId: state.chapters[0].id, note: "Tiến trình chuẩn", createdAt: 1 },
        ],
      },
    ];
    state.chapters[0].content = [
      "- Ý một",
      "- Ý hai",
      "1. Bước một",
      "2. Bước hai",
      "Đoạn ~~đã xóa~~ hoàn tất.",
    ].join("\n");

    const result = await buildManuscriptEpubBlob({
      storyTitle: "Kiểm thử EPUB",
      storyState: state,
      includeStoryBible: true,
      includeChapterSummaries: false,
      language: "en",
    });

    const zip = await JSZip.loadAsync(new Uint8Array(await result.blob.arrayBuffer()));
    const bibleXhtml = await zip.file("OEBPS/bible.xhtml")?.async("string");
    const chXhtml = await zip.file("OEBPS/chapter-1.xhtml")?.async("string");
    expect(bibleXhtml).not.toContain(`[${state.chapters[0].id}]`);
    expect(chXhtml).toContain("<del>đã xóa</del>");
    expect(chXhtml).toContain("<ul>");
    expect(chXhtml).toContain("<li>Ý một</li>");
    expect(chXhtml).toContain("<ol>");
    expect(chXhtml).toContain("<li>Bước một</li>");
  });

  it("Phase 8A: embeds dc:creator, dedication page, and filters selected chapters in EPUB3", async () => {
    const state = createDefaultStoryState("Chương 1");
    state.chapters[0].content = "Giữ chương đầu.";
    state.chapters.push({
      id: "ch-2",
      title: "Chương 2",
      scenes: "",
      summary: "",
      extraInstructions: "",
      feedbackItems: [],
      updatedAt: 2,
      content: "Bỏ chương hai.",
    });

    const res = await buildManuscriptEpubBlob({
      storyTitle: "Sách Điện Tử",
      storyState: state,
      includeStoryBible: false,
      includeChapterSummaries: false,
      language: "vi",
      authorName: "Bút Danh",
      dedication: "Dành tặng bạn đọc.",
      selectedChapterIds: [state.chapters[0].id],
    });

    const zip = await JSZip.loadAsync(new Uint8Array(await res.blob.arrayBuffer()));
    const opf = await zip.file("OEBPS/content.opf")?.async("string");
    const ded = await zip.file("OEBPS/dedication.xhtml")?.async("string");
    expect(opf).toContain("<dc:creator>Bút Danh</dc:creator>");
    expect(ded).toContain("Dành tặng bạn đọc.");
    expect(zip.file("OEBPS/chapter-2.xhtml")).toBeNull();
  });
});
