// /lib/features/novelcrafter/manuscriptImporter.test.ts
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import {
  applyImportedManuscriptToState,
  extractMarkdownFromDocxXml,
  MANUSCRIPT_DOCX_DOCUMENT_XML_MAX_BYTES,
  MANUSCRIPT_DOCX_MAX_COMPRESSION_RATIO,
  MANUSCRIPT_DOCX_MAX_ENTRIES,
  MANUSCRIPT_DOCX_MAX_UNCOMPRESSED_BYTES,
  MAX_MANUSCRIPT_IMPORT_BYTES,
  parseDocxArrayBuffer,
  parseManuscriptFile,
  splitManuscriptTextIntoChapters,
} from "./manuscriptImporter";
import { createDefaultStoryState } from "./types";

async function makeMockDocxFile(documentXml: string, name = "tieu-thuyet.docx") {
  const zip = new JSZip();
  zip.file("word/document.xml", documentXml);
  const bytes = await zip.generateAsync({ type: "arraybuffer" });
  return {
    name,
    size: bytes.byteLength,
    text: async () => "",
    arrayBuffer: async () => bytes,
  };
}

describe("manuscriptImporter (Phase 8A)", () => {
  it("splits Markdown with a single H1 title and H2 chapters cleanly", () => {
    const md = [
      "# Đêm Mưa Phố Cổ",
      "",
      "## Chương 1: Tiếng Gõ Cửa",
      "Mưa rơi lách tách trên mái ngói.",
      "",
      "## Chương 2: Bức Thư Cũ",
      "An mở phong bì đã ố vàng.",
    ].join("\n");

    const res = splitManuscriptTextIntoChapters(md, { fallbackTitle: "Fallback" });
    expect(res.storyTitle).toBe("Đêm Mưa Phố Cổ");
    expect(res.chapters).toHaveLength(2);
    expect(res.chapters[0].title).toBe("Chương 1: Tiếng Gõ Cửa");
    expect(res.chapters[1].content).toContain("phong bì đã ố vàng");
    expect(res.truncatedChapters).toBe(false);
  });

  it("splits plain text Vietnamese/English headings and falls back to One-Shot without headings", () => {
    const txt =
      "Chương 1: Khởi Đầu\nMột buổi sáng yên bình.\n\nChapter 2: The Storm\nThunder rolled.";
    const multi = splitManuscriptTextIntoChapters(txt, { fallbackTitle: "Draft" });
    expect(multi.chapters).toHaveLength(2);
    expect(multi.chapters[0].title).toBe("Chương 1: Khởi Đầu");
    expect(multi.chapters[1].title).toBe("Chapter 2: The Storm");

    const oneShot = splitManuscriptTextIntoChapters("Chỉ có một đoạn truyện ngắn duy nhất.", {
      fallbackTitle: "Truyện Một Chương",
    });
    expect(oneShot.chapters).toHaveLength(1);
    expect(oneShot.chapters[0].title).toBe("Truyện Một Chương");
  });

  it("extracts headings, bold, italic, and Vietnamese diacritics from DOCX XML", async () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>
          <w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>Kiếm Vũ</w:t></w:r></w:p>
          <w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>Chương 1: Đêm Trăng</w:t></w:r></w:p>
          <w:p>
            <w:r><w:t>Gió </w:t></w:r>
            <w:r><w:rPr><w:b/></w:rPr><w:t>lạnh</w:t></w:r>
            <w:r><w:t> và </w:t></w:r>
            <w:r><w:rPr><w:i/></w:rPr><w:t>buồn &amp; sâu</w:t></w:r>
            <w:r><w:t>.</w:t></w:r>
          </w:p>
        </w:body>
      </w:document>`;

    expect(extractMarkdownFromDocxXml(xml)).toContain("**lạnh**");
    expect(extractMarkdownFromDocxXml(xml)).toContain("*buồn & sâu*");

    const file = await makeMockDocxFile(xml);
    const parsed = await parseManuscriptFile(file);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.format).toBe("docx");
    expect(parsed.storyTitle).toBe("Kiếm Vũ");
    expect(parsed.chapters).toHaveLength(1);
    expect(parsed.chapters[0].content).toContain("**lạnh**");
    expect(parsed.chapters[0].content).toContain("*buồn & sâu*");
  });

  it("rejects unsupported, oversize, empty, and corrupted files", async () => {
    expect(
      await parseManuscriptFile({
        name: "notes.pdf",
        size: 100,
        text: async () => "hi",
        arrayBuffer: async () => new ArrayBuffer(0),
      })
    ).toEqual({ ok: false, code: "UNSUPPORTED_FORMAT" });

    expect(
      await parseManuscriptFile({
        name: "huge.txt",
        size: MAX_MANUSCRIPT_IMPORT_BYTES + 1,
        text: async () => "hi",
        arrayBuffer: async () => new ArrayBuffer(0),
      })
    ).toEqual({ ok: false, code: "FILE_TOO_LARGE" });

    expect(
      await parseManuscriptFile({
        name: "empty.md",
        size: 5,
        text: async () => "   \n  ",
        arrayBuffer: async () => new ArrayBuffer(0),
      })
    ).toEqual({ ok: false, code: "EMPTY_CONTENT" });

    expect(
      await parseManuscriptFile({
        name: "broken.docx",
        size: 10,
        text: async () => "",
        arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer,
      })
    ).toEqual({ ok: false, code: "PARSE_FAILED" });
  });

  it("applies imported chapters in both append and replace modes", () => {
    const base = createDefaultStoryState("Chương cũ");
    const imported = [
      { id: "i-1", title: "Chương Mới 1", content: "Nội dung 1", wordCount: 3 },
      { id: "i-2", title: "Chương Mới 2", content: "Nội dung 2", wordCount: 3 },
    ];

    const appended = applyImportedManuscriptToState(base, imported, "append", 5000);
    expect(appended.chapters).toHaveLength(3);
    expect(appended.activeChapterId).toBe("ch-5000-1");

    const replaced = applyImportedManuscriptToState(base, imported.slice(0, 1), "replace", 6000);
    expect(replaced.chapters).toHaveLength(1);
    expect(replaced.chapters[0].title).toBe("Chương Mới 1");
    expect(replaced.storyBible.storyFormat).toBe("one_shot");
  });

  it("D7-F05: enforces generous Zip-Bomb thresholds and post-decompression document.xml guard", async () => {
    expect(MANUSCRIPT_DOCX_MAX_UNCOMPRESSED_BYTES).toBe(150 * 1024 * 1024);
    expect(MANUSCRIPT_DOCX_DOCUMENT_XML_MAX_BYTES).toBe(64 * 1024 * 1024);
    expect(MANUSCRIPT_DOCX_MAX_ENTRIES).toBe(2_500);
    expect(MANUSCRIPT_DOCX_MAX_COMPRESSION_RATIO).toBe(200);

    // Oversize buffer even if file.size lies
    const bigBuf = new ArrayBuffer(MAX_MANUSCRIPT_IMPORT_BYTES + 1);
    expect(
      await parseManuscriptFile({
        name: "spoofed.docx",
        size: 128,
        text: async () => "",
        arrayBuffer: async () => bigBuf,
      })
    ).toEqual({ ok: false, code: "FILE_TOO_LARGE" });

    // Post-decompression guard blocks spoofed CD header exceeding maxDocumentXmlBytes
    const xml = `<w:document><w:body><w:p><w:r><w:t>${"a".repeat(200)}</w:t></w:r></w:p></w:body></w:document>`;
    const validDocx = await makeMockDocxFile(xml);
    const bytes = await validDocx.arrayBuffer();
    await expect(parseDocxArrayBuffer(bytes, { maxDocumentXmlBytes: 50 })).rejects.toThrow(
      /exceeds limit/i
    );
  });
});
