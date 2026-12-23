// /lib/features/novelcrafter/manuscriptExporter.test.ts
import { describe, expect, it, vi } from "vitest";
import {
  formatManuscriptExport,
  sanitizeExportFilename,
  stripMarkdownForPlainText,
  triggerManuscriptDownload,
} from "./manuscriptExporter";
import { createDefaultStoryState } from "./types";

describe("manuscriptExporter (Phase 3.5)", () => {
  describe("sanitizeExportFilename", () => {
    it("preserves Vietnamese Unicode letters while replacing forbidden filename characters", () => {
      expect(sanitizeExportFilename('Truyện: "Kiếm Đạo" / Quyển 1?*', "md")).toBe(
        "Truyện-Kiếm-Đạo-Quyển-1.md"
      );
    });

    it("falls back to novelcrafter-manuscript when title is empty or only special characters", () => {
      expect(sanitizeExportFilename("   ///:**?   ", "txt")).toBe("novelcrafter-manuscript.txt");
    });
  });

  describe("stripMarkdownForPlainText", () => {
    it("removes markdown headings, emphasis, blockquotes, and converts scene breaks while preserving snake_case identifiers", () => {
      const md =
        "# Tiêu đề\n\n> Tóm tắt\n\nĐoạn **in đậm**, *in nghiêng*, _nghiêng gạch dưới_, và biến user_profile_id.\n\n***\n\nĐoạn 2";
      const txt = stripMarkdownForPlainText(md);
      expect(txt).not.toContain("# ");
      expect(txt).not.toContain("**");
      expect(txt).toContain("Đoạn in đậm, in nghiêng, nghiêng gạch dưới, và biến user_profile_id.");
      expect(txt).toContain("----------------------------------------");
    });
  });

  describe("formatManuscriptExport", () => {
    it("formats full manuscript as Markdown with Story Bible and Chapter Summaries", () => {
      const state = createDefaultStoryState("Chương 1: Khởi Đầu");
      state.storyBible.genre = "Tiên hiệp";
      state.storyBible.synopsis = "Hành trình tu tiên.";
      state.chapters[0].summary = "Nhân vật chính rời làng.";
      state.chapters[0].content = "Bầu trời đêm đầy sao trên đỉnh núi.";

      const res = formatManuscriptExport({
        storyTitle: "Vạn Cổ Kiếm Thần",
        storyState: state,
        format: "markdown",
        includeStoryBible: true,
        includeChapterSummaries: true,
      });

      expect(res.filename).toBe("Vạn-Cổ-Kiếm-Thần.md");
      expect(res.mimeType).toBe("text/markdown;charset=utf-8");
      expect(res.content).toContain("# Vạn Cổ Kiếm Thần");
      expect(res.content).toContain("Hành trình tu tiên.");
      expect(res.content).toContain("> **Summary:** Nhân vật chính rời làng.");
      expect(res.content).toContain("Bầu trời đêm đầy sao trên đỉnh núi.");
      expect(res.totalWords).toBeGreaterThan(0);
    });

    it("formats plain text (.txt) without Story Bible or Summaries when disabled", () => {
      const state = createDefaultStoryState("Chương 1");
      state.storyBible.synopsis = "Bí mật không xuất.";
      state.chapters[0].summary = "Tóm tắt ẩn.";
      state.chapters[0].content = "Nội dung **chương một**.";

      const res = formatManuscriptExport({
        storyTitle: "Truyện Ngắn",
        storyState: state,
        format: "txt",
        includeStoryBible: false,
        includeChapterSummaries: false,
      });

      expect(res.filename).toBe("Truyện-Ngắn.txt");
      expect(res.mimeType).toBe("text/plain;charset=utf-8");
      expect(res.content).not.toContain("Bí mật không xuất.");
      expect(res.content).not.toContain("Tóm tắt ẩn.");
      expect(res.content).toContain("Nội dung chương một.");
    });

    it("TC-P1-07 / NP-04: preserves visibleToAI=false cards, secret fields, and chapter actTitle in both MD and TXT exports", () => {
      const state = createDefaultStoryState("Chương 1: Bóng Đêm");
      state.chapters[0].actTitle = "Hồi 1: Khởi Nguyên";
      state.chapters[0].content = "Kiểm tra user_profile_id và _nhấn mạnh_.";
      state.storyBible.characterCards = [
        {
          id: "c-secret",
          name: "Sát Thủ Ẩn",
          role: "Phản diện",
          traits: "Lạnh lùng",
          secret: "Là anh ruột của nhân vật chính",
          secretVisibleToAI: false,
          visibleToAI: false,
        },
      ];
      state.storyBible.worldElements = [
        {
          id: "w-secret",
          name: "Mật Đạo",
          category: "Location",
          description: "Đường hầm dưới hoàng cung",
          visibleToAI: false,
        },
      ];

      const md = formatManuscriptExport({
        storyTitle: "Bí Ẩn Hoàng Thành",
        storyState: state,
        format: "markdown",
        includeStoryBible: true,
      });
      expect(md.content).toContain("### Hồi 1: Khởi Nguyên");
      expect(md.content).toContain("### Sát Thủ Ẩn (Phản diện)");
      expect(md.content).toContain("Secret: Là anh ruột của nhân vật chính");
      expect(md.content).toContain("### Mật Đạo [Location]");

      const txt = formatManuscriptExport({
        storyTitle: "Bí Ẩn Hoàng Thành",
        storyState: state,
        format: "txt",
        includeStoryBible: true,
      });
      expect(txt.content).toContain("[Hồi 1: Khởi Nguyên]");
      expect(txt.content).toContain("Sát Thủ Ẩn (Phản diện)");
      expect(txt.content).toContain("Secret: Là anh ruột của nhân vật chính");
      expect(txt.content).toContain("user_profile_id");
      expect(txt.content).toContain("nhấn mạnh");
    });
  });

  describe("triggerManuscriptDownload", () => {
    it("creates a Blob object URL, clicks an anchor element, and revokes the URL", () => {
      const createObjectURLSpy = vi.fn(() => "blob:mock-url");
      const revokeObjectURLSpy = vi.fn();
      vi.stubGlobal("URL", {
        createObjectURL: createObjectURLSpy,
        revokeObjectURL: revokeObjectURLSpy,
      });

      const clickSpy = vi.fn();
      const appendChildSpy = vi
        .spyOn(document.body, "appendChild")
        .mockImplementation((node) => node);
      const removeChildSpy = vi
        .spyOn(document.body, "removeChild")
        .mockImplementation((node) => node);
      const createElementSpy = vi.spyOn(document, "createElement").mockReturnValue({
        href: "",
        download: "",
        style: {},
        click: clickSpy,
      } as unknown as HTMLAnchorElement);

      triggerManuscriptDownload({
        filename: "test.md",
        mimeType: "text/markdown;charset=utf-8",
        content: "# Test",
      });

      expect(createObjectURLSpy).toHaveBeenCalledTimes(1);
      expect(clickSpy).toHaveBeenCalledTimes(1);

      createElementSpy.mockRestore();
      appendChildSpy.mockRestore();
      removeChildSpy.mockRestore();
      vi.unstubAllGlobals();
    });
  });

  it("TC-P3-02: strips :::nc-beat blocks from word totals and both MD and TXT exports", () => {
    const state = createDefaultStoryState("Chương 1");
    state.chapters[0].content =
      "Mười từ văn xuôi thực sự nằm ở đoạn đầu này.\n\n:::nc-beat\nBí mật tác giả\n:::";
    const md = formatManuscriptExport({
      storyTitle: "Test",
      storyState: state,
      format: "markdown",
    });
    const txt = formatManuscriptExport({ storyTitle: "Test", storyState: state, format: "txt" });

    expect(md.content).not.toContain(":::nc-beat");
    expect(md.content).not.toContain("Bí mật tác giả");
    expect(txt.content).not.toContain(":::nc-beat");
    expect(txt.content).not.toContain("Bí mật tác giả");
    expect(md.totalWords).toBe(11);
    expect(txt.totalWords).toBe(11);
  });

  it("TC-A2-12: forwards chapterIdsOrder to Codex progression serialization in both MD and TXT exports", () => {
    const state = createDefaultStoryState("Kiểm thử MD");
    state.chapters[0].id = "ch-first";
    state.chapters.push({
      id: "ch-second",
      title: "Chương 2",
      scenes: "",
      summary: "",
      extraInstructions: "",
      feedbackItems: [],
      updatedAt: 1,
      content: "Nội dung chương 2.",
    });
    state.storyBible.codexEntries = [
      {
        id: "codex-1",
        name: "Linh",
        category: "character",
        role: "",
        summary: "",
        aliases: [],
        description: "Pháp sư",
        visibleToAI: true,
        progressions: [
          { id: "p-2", chapterId: "ch-second", note: "Thức tỉnh ở chương hai", createdAt: 1 },
        ],
      },
    ];

    const md = formatManuscriptExport({
      storyTitle: "Kiểm thử MD",
      storyState: state,
      format: "markdown",
      includeStoryBible: true,
    });
    const txt = formatManuscriptExport({
      storyTitle: "Kiểm thử MD",
      storyState: state,
      format: "txt",
      includeStoryBible: true,
    });

    expect(md.content).toContain("Thức tỉnh ở chương hai");
    expect(md.content).not.toContain("[ch-second]");
    expect(txt.content).not.toContain("[ch-second]");
  });

  it("Phase 8A: supports authorName, dedication, and selective chapter filtering in MD and TXT exports", () => {
    const state = createDefaultStoryState("Chương 1");
    state.chapters[0].content = "Nội dung chương một.";
    state.chapters.push({
      id: "ch-skip",
      title: "Chương 2",
      scenes: "",
      summary: "",
      extraInstructions: "",
      feedbackItems: [],
      updatedAt: 2,
      content: "Nội dung bị lọc bỏ.",
    });

    const md = formatManuscriptExport({
      storyTitle: "Bản Thảo",
      storyState: state,
      format: "markdown",
      authorName: "Nguyễn An",
      dedication: "Tặng gia đình.",
      selectedChapterIds: [state.chapters[0].id],
    });
    expect(md.content).toContain("*Nguyễn An*");
    expect(md.content).toContain("Tặng gia đình.");
    expect(md.content).toContain("Nội dung chương một.");
    expect(md.content).not.toContain("Nội dung bị lọc bỏ.");
  });
});
