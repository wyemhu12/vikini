import { describe, expect, it } from "vitest";
import {
  findFeedbackQuoteInMarkdown,
  markdownToPlainText,
  markdownToTiptapDoc,
  stripInlineBeatBlocks,
  tiptapDocToMarkdown,
  type TiptapJsonDoc,
} from "./tiptapMarkdown";

describe("tiptapMarkdown (TC-P3-01 / TC-P3-02)", () => {
  it("TC-P3-01: preserves blocks, inline marks, Vietnamese NFC, and sceneBeat collapsed attribute on round-trip", () => {
    const sample = [
      "# Chương Một",
      "## Bến Đò Khuya",
      "Ánh trăng chiếu rọi **bến đò** quê hương — ă â đ ê ô ơ ư với *làn sương* và ***đậm nghiêng*** cùng ~~nỗi buồn~~.",
      "> Lời nhắn trên mảnh giấy ố vàng.",
      "- Ý cảnh một\n- Ý cảnh hai",
      "1. Bước thứ nhất\n2. Bước thứ hai",
      "---",
      ':::nc-beat{collapsed="true"}\n- Nhân vật bước vào phòng\n- Phát hiện bức thư\n:::',
    ].join("\n\n");

    const doc = markdownToTiptapDoc(sample);
    const serialized = tiptapDocToMarkdown(doc);
    const reparsed = markdownToTiptapDoc(serialized);

    expect(reparsed.content.map((n) => n.type)).toEqual([
      "heading",
      "heading",
      "paragraph",
      "blockquote",
      "bulletList",
      "orderedList",
      "horizontalRule",
      "sceneBeat",
    ]);

    const beatNode = reparsed.content.find((n) => n.type === "sceneBeat");
    expect(beatNode?.attrs?.collapsed).toBe(true);
    expect(beatNode?.attrs?.prompt).toBe("- Nhân vật bước vào phòng\n- Phát hiện bức thư");
    expect(serialized).toContain(':::nc-beat{collapsed="true"}');
    expect(serialized).toContain("ă â đ ê ô ơ ư");
  });

  it("handles empty string and lone unclosed asterisks cleanly", () => {
    expect(tiptapDocToMarkdown(markdownToTiptapDoc(""))).toBe("");
    const exprDoc = markdownToTiptapDoc("2 * 3 = 6 và snake_case_var");
    expect(tiptapDocToMarkdown(exprDoc)).toBe("2 * 3 = 6 và snake_case_var");
  });

  it("stripInlineBeatBlocks removes beat markers cleanly and findFeedbackQuoteInMarkdown matches across bold/italic marks", () => {
    const md = [
      "Đoạn mở **đầy kịch tính** dưới ánh đèn.",
      "",
      ":::nc-beat",
      "- Ghi chú nội bộ sáu từ ở đây",
      ":::",
      "",
      "Đoạn tiếp theo.",
    ].join("\n");

    const stripped = stripInlineBeatBlocks(md);
    expect(stripped).not.toContain(":::nc-beat");
    expect(stripped).not.toContain("Ghi chú nội bộ");
    expect(stripped).toContain("Đoạn mở **đầy kịch tính** dưới ánh đèn.");

    expect(markdownToPlainText(md)).toBe("Đoạn mở đầy kịch tính dưới ánh đèn.\n\nĐoạn tiếp theo.");
    expect(findFeedbackQuoteInMarkdown(md, "đầy kịch tính dưới ánh đèn")).not.toBeNull();
  });

  it("TC-A2-09: hoists leading/trailing spaces out of inline marks and parses nested bold inside italic", () => {
    const spacedBoldDoc: TiptapJsonDoc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Trước" },
            { type: "text", text: " chữ ", marks: [{ type: "bold" }] },
            { type: "text", text: "   ", marks: [{ type: "italic" }] },
            { type: "text", text: "sau" },
          ],
        },
      ],
    };
    const serialized = tiptapDocToMarkdown(spacedBoldDoc);
    expect(serialized).toBe("Trước **chữ**    sau");
    const reparsedSpaced = markdownToTiptapDoc(serialized);
    expect(reparsedSpaced.content[0].content).toEqual([
      { type: "text", text: "Trước " },
      { type: "text", text: "chữ", marks: [{ type: "bold" }] },
      { type: "text", text: "    sau" },
    ]);

    const nestedDoc = markdownToTiptapDoc("*italic **bold** italic* và *italic **bold***");
    const nestedRuns = nestedDoc.content[0].content;
    expect(nestedRuns).toEqual([
      { type: "text", text: "italic ", marks: [{ type: "italic" }] },
      { type: "text", text: "bold", marks: [{ type: "italic" }, { type: "bold" }] },
      { type: "text", text: " italic", marks: [{ type: "italic" }] },
      { type: "text", text: " và " },
      { type: "text", text: "italic ", marks: [{ type: "italic" }] },
      { type: "text", text: "bold", marks: [{ type: "italic" }, { type: "bold" }] },
    ]);
  });

  it("escapes/unescapes ::: lines inside sceneBeat prompts and preserves explicit non-auto id", () => {
    const doc: TiptapJsonDoc = {
      type: "doc",
      content: [
        {
          type: "sceneBeat",
          attrs: {
            id: "custom-beat-intro",
            collapsed: true,
            prompt: "Dòng mở đầu\n:::\nDòng tiếp theo",
          },
        },
        {
          type: "sceneBeat",
          attrs: {
            id: "beat-ab12cd",
            collapsed: true,
            prompt: "Auto id omitted",
          },
        },
      ],
    };

    const md = tiptapDocToMarkdown(doc);
    expect(md).toContain(':::nc-beat{collapsed="true" id="custom-beat-intro"}');
    expect(md).toContain("\\:::");
    expect(md).toContain(':::nc-beat{collapsed="true"}');
    expect(md).not.toContain("beat-ab12cd");

    const reparsed = markdownToTiptapDoc(md);
    expect(reparsed.content).toHaveLength(2);
    expect(reparsed.content[0].attrs?.id).toBe("custom-beat-intro");
    expect(reparsed.content[0].attrs?.collapsed).toBe(true);
    expect(reparsed.content[0].attrs?.prompt).toBe("Dòng mở đầu\n:::\nDòng tiếp theo");
  });
});
