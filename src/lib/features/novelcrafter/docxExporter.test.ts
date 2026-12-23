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

  it("TC-A2-12: forwards chapterIdsOrder, puts pageBreakBefore on actTitle, and renders strike/lists/bold-in-blockquote", async () => {
    const state = createDefaultStoryState("Kiểm thử DOCX");
    state.storyBible.codexEntries = [
      {
        id: "codex-1",
        name: "Hàn Lập",
        category: "character",
        role: "",
        summary: "",
        aliases: [],
        description: "Nhân vật chính",
        visibleToAI: true,
        progressions: [
          {
            id: "prog-1",
            chapterId: state.chapters[0].id,
            note: "Ghi chú tiến trình chương đầu",
            createdAt: 1,
          },
        ],
      },
    ];
    state.chapters.push({
      id: "ch-2",
      title: "Chương 2",
      actTitle: "Hồi II",
      scenes: "",
      summary: "",
      extraInstructions: "",
      feedbackItems: [],
      updatedAt: 1,
      content: [
        "- Mục một",
        "1. Đánh số",
        "Chữ ~~gạch ngang~~",
        "> Trích **đậm** trong quote",
      ].join("\n"),
    });

    const result = await buildManuscriptDocxBlob({
      storyTitle: "Kiểm thử DOCX",
      storyState: state,
      includeStoryBible: true,
      includeChapterSummaries: false,
      language: "vi",
    });

    const zip = await JSZip.loadAsync(new Uint8Array(await result.blob.arrayBuffer()));
    const documentXml = await zip.file("word/document.xml")?.async("string");
    expect(documentXml).toBeDefined();
    expect(documentXml).not.toContain(`[${state.chapters[0].id}]`);
    expect(documentXml).toContain("w:pageBreakBefore");
    expect(documentXml).toContain("<w:strike");
    expect(documentXml).toContain("Mục một");
    expect(documentXml).toContain("Đánh số");
  });

  it("Phase 8A: includes authorName, dedication, and filters chapters when selectedChapterIds is set", async () => {
    const state = createDefaultStoryState("Chương 1");
    state.chapters[0].content = "Giữ lại chương một.";
    state.chapters.push({
      id: "ch-excluded",
      title: "Chương 2",
      scenes: "",
      summary: "",
      extraInstructions: "",
      feedbackItems: [],
      updatedAt: 2,
      content: "Loại bỏ chương hai.",
    });

    const res = await buildManuscriptDocxBlob({
      storyTitle: "Tập Truyện",
      storyState: state,
      includeStoryBible: false,
      includeChapterSummaries: false,
      language: "vi",
      authorName: "Tác giả Test",
      dedication: "Lời đề tặng ngắn.",
      selectedChapterIds: [state.chapters[0].id],
    });

    const zip = await JSZip.loadAsync(new Uint8Array(await res.blob.arrayBuffer()));
    const documentXml = await zip.file("word/document.xml")?.async("string");
    expect(documentXml).toContain("Tác giả Test");
    expect(documentXml).toContain("Lời đề tặng ngắn.");
    expect(documentXml).toContain("Giữ lại chương một.");
    expect(documentXml).not.toContain("Loại bỏ chương hai.");
  });
});
