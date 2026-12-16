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
});
