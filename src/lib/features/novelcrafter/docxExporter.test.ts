// /lib/features/novelcrafter/docxExporter.test.ts
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { buildManuscriptDocxBlob } from "./docxExporter";
import { createDefaultStoryState } from "./types";

describe("docxExporter (TC-09)", () => {
  it("generates a valid zipped .docx archive stripping :::nc-beat blocks and preserving Vietnamese prose", async () => {
    const state = createDefaultStoryState("<Chiến & Hòa>");
    state.storyBible.synopsis = "Bản tóm tắt ngắn.";
    state.chapters[0].actTitle = "Hồi 1";
    state.chapters[0].summary = "Tóm tắt chương một";
    state.chapters[0].content = [
      ':::nc-beat{"id":"b1","label":"B1"}',
      "Ghi chú ẩn cần bị loại bỏ",
      ":::",
      "",
      "Đoạn văn **đậm** và *nghiêng*.",
      "> Trích dẫn cổ",
      "***",
      "Tiếp tục hành trình.",
    ].join("\n");

    const result = await buildManuscriptDocxBlob({
      storyTitle: "<Chiến & Hòa>",
      storyState: state,
      includeStoryBible: true,
      includeChapterSummaries: true,
      language: "vi",
    });

    expect(result.filename).toBe("Chiến-&-Hòa.docx");
    expect(result.blob.size).toBeGreaterThan(0);

    const bytes = new Uint8Array(await result.blob.arrayBuffer());
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);

    const zip = await JSZip.loadAsync(bytes);
    const documentXml = await zip.file("word/document.xml")?.async("string");
    expect(documentXml).toBeDefined();
    expect(documentXml).not.toContain("nc-beat");
    expect(documentXml).not.toContain("Ghi chú ẩn cần bị loại bỏ");
    expect(documentXml).toContain("Tiếp tục hành trình.");
  });
});
