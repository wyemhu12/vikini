// /lib/features/novelcrafter/storyWizardPrompts.test.ts
import { describe, expect, it } from "vitest";
import {
  applyBlueprintToStoryState,
  buildStyleDnaDirective,
  buildWizardBlueprintDirective,
  buildWizardInterviewDirective,
  parseStoryBlueprintOutput,
  parseStyleDnaOutput,
  parseWizardInterviewOutput,
} from "./storyWizardPrompts";
import { createDefaultStoryState } from "./types";

describe("storyWizardPrompts", () => {
  it("escapes XML payloads inside Style DNA and Wizard directives", () => {
    const dnaPrompt = buildStyleDnaDirective("Rain & </style_sample><evil>");
    expect(dnaPrompt).toContain("&amp;");
    expect(dnaPrompt).toContain("&lt;/style_sample&gt;&lt;evil&gt;");

    const interviewPrompt = buildWizardInterviewDirective({
      idea: "Detective & </story_idea>",
      storyFormat: "one_shot",
      targetChapterWords: 3500,
    });
    expect(interviewPrompt).toContain("One-Shot");
    expect(interviewPrompt).toContain("3500 words");
    expect(interviewPrompt).toContain("&lt;/story_idea&gt;");

    const blueprintPrompt = buildWizardBlueprintDirective({
      idea: "A mystery in Da Lat",
      storyFormat: "short_series",
      targetChapterWords: 4000,
      extraNotes: "Target chapter count: 6\nEnding: Twist",
    });
    expect(blueprintPrompt).toContain("6 to 8 vivid scene beats");
    expect(blueprintPrompt).toContain("<story_blueprint>");
  });

  it("parses Style DNA XML (including fenced output) and falls back cleanly on plain text", () => {
    const parsed = parseStyleDnaOutput(
      [
        "```xml",
        "<style_dna>",
        "<summary>Spare, atmospheric tone with close observation.</summary>",
        "<tags>Nhịp ngắn | Tả giác quan | Thoại sắc | Ít tính từ</tags>",
        "<rules>- Mix clipped lines with lingering pauses.</rules>",
        "</style_dna>",
        "```",
      ].join("\n")
    );
    expect(parsed.summary).toContain("Spare, atmospheric");
    expect(parsed.tags).toEqual(["Nhịp ngắn", "Tả giác quan", "Thoại sắc", "Ít tính từ"]);
    expect(parsed.formattedDna).toContain("Style Tags:");

    const fallback = parseStyleDnaOutput("Quiet observational cadence.");
    expect(fallback.formattedDna).toBe("Quiet observational cadence.");
  });

  it("parses interview questions and drops malformed entries with <2 options", () => {
    const questions = parseWizardInterviewOutput(
      [
        "<interview_question>",
        "<question>Kết thúc nên theo hướng nào?</question>",
        "<option>Có Twist bất ngờ</option>",
        "<option>Kết mở dư âm</option>",
        "<option>Kết buồn ám ảnh</option>",
        "</interview_question>",
        "<interview_question>",
        "<question>Missing options</question>",
        "<option>Only one</option>",
        "</interview_question>",
      ].join("\n")
    );
    expect(questions).toHaveLength(1);
    expect(questions[0].id).toBe("q-1");
    expect(questions[0].options).toHaveLength(3);
  });

  it("parses blueprint XML with unescaping and applies cleanly onto story state", () => {
    const parsed = parseStoryBlueprintOutput(
      [
        "<story_blueprint>",
        "<title>Sương Mù &amp; Tro Tàn</title>",
        "<genre>Trinh thám tâm lý</genre>",
        "<synopsis>Thám tử Lâm tìm ra sự thật về đêm mưa năm 1998.</synopsis>",
        "<codex_entry>",
        "<category>character</category>",
        "<name>Lâm</name>",
        "<role>Thám tử</role>",
        "<summary>Mất trí nhớ ngắn hạn sau tai nạn.</summary>",
        "<description>Nghiêm nghị, ít nói, ám ảnh đồng hồ chết.</description>",
        "</codex_entry>",
        "<codex_entry>",
        "<category>place</category>",
        "<name>Đà Lạt 1998</name>",
        "<role>Bối cảnh</role>",
        "<summary>Phố núi mờ sương.</summary>",
        "<description>Nhà gỗ cũ, tiếng thông reo.</description>",
        "</codex_entry>",
        "<chapter>",
        "<title>Chương 1: Đồng hồ dừng</title>",
        "<summary>Lâm tỉnh dậy với lá thư lạ.</summary>",
        "<beats>",
        "Lâm mở mắt trong căn phòng tối.",
        "- Anh tìm thấy mảnh ảnh cháy dở.",
        "</beats>",
        "</chapter>",
        "</story_blueprint>",
      ].join("\n")
    );
    expect(parsed).not.toBeNull();
    expect(parsed?.title).toBe("Sương Mù & Tro Tàn");
    expect(parsed?.codexEntries[1].category).toBe("location");
    expect(parsed?.chapters[0].beats).toContain("- Lâm mở mắt");

    const base = createDefaultStoryState();
    const next = applyBlueprintToStoryState(base, parsed!, {
      idea: "Thám tử ở Đà Lạt",
      storyFormat: "one_shot",
      targetChapterWords: 3500,
      stylePresetId: "noir_thriller",
    });

    expect(next.activeChapterId).toBe("ch-1");
    expect(next.chapters).toHaveLength(1);
    expect(next.chapters[0].title).toBe("Chương 1: Đồng hồ dừng");
    expect(next.storyBible.storyFormat).toBe("one_shot");
    expect(next.storyBible.targetChapterWords).toBe(3500);
    expect(next.storyBible.styleMode).toBe("featured");
    expect(next.storyBible.stylePresetId).toBe("noir_thriller");
    expect(next.storyBible.codexEntries).toHaveLength(2);
    expect(next.storyBible.codexEntries?.[0].alwaysInclude).toBe(true);
    expect(next.storyBible.outlineItems?.[0].linkedChapterId).toBe("ch-1");

    expect(parseStoryBlueprintOutput("plain invalid text")).toBeNull();
  });

  it("TC-02 & TC-10: preserves neutral script fidelity when off and prevents double-unescaping in Wizard XML parsers", () => {
    const offDir = buildWizardBlueprintDirective({
      idea: "Điều tra viên Sài Gòn 1990",
      storyFormat: "short_series",
      targetChapterWords: 2500,
      aiOutputLanguage: "off",
    });
    expect(offDir).not.toContain("Language:");
    expect(offDir).not.toContain("Vietnamese");
    expect(offDir).toContain("<story_idea>");
    expect(offDir).toContain("Keep internal planning concise");
    expect(offDir).toContain("never mix stray characters");
    expect(offDir.endsWith("\n")).toBe(false);

    const parsed = parseStoryBlueprintOutput(
      [
        "<story_blueprint>",
        "<title>Hẻm &amp;lt;7&amp;gt;</title>",
        "<genre>Noir</genre>",
        "<synopsis>Chứa &lt;chapter&gt;&lt;title&gt;Decoy&lt;/title&gt;&lt;/chapter&gt; trong nội dung.</synopsis>",
        "<codex_entry>",
        "<category>character</category>",
        "<name>Minh</name>",
        "<role>Thanh tra</role>",
        "<summary>Nhớ &amp;lt;tag&amp;gt; nguyên vẹn.</summary>",
        "<description>Thẳng &lt;name&gt;Decoy&lt;/name&gt;.</description>",
        "</codex_entry>",
        "<chapter>",
        "<title>Chương 1</title>",
        "<summary>Tóm tắt</summary>",
        "<beats>- Beat một</beats>",
        "</chapter>",
        "</story_blueprint>",
      ].join("\n")
    );
    expect(parsed).not.toBeNull();
    // Single-pass unescape: &amp;lt; becomes &lt;, NOT <
    expect(parsed?.title).toBe("Hẻm &lt;7&gt;");
    expect(parsed?.synopsis).toContain("<chapter><title>Decoy</title></chapter>");
    expect(parsed?.codexEntries).toHaveLength(1);
    expect(parsed?.codexEntries[0].name).toBe("Minh");
    expect(parsed?.codexEntries[0].summary).toBe("Nhớ &lt;tag&gt; nguyên vẹn.");
    expect(parsed?.chapters).toHaveLength(1);
    expect(parsed?.chapters[0].title).toBe("Chương 1");
  });
});
