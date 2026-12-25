// /lib/features/novelcrafter/chapterDirectorPrompts.test.ts
import { describe, expect, it } from "vitest";
import {
  applyAllPolishEdits,
  applyPolishEditToProse,
  buildChapterPolishDirective,
  buildNextBeatChoicesDirective,
  parseChapterPolishOutput,
  parseNextBeatChoicesOutput,
} from "./chapterDirectorPrompts";

describe("chapterDirectorPrompts", () => {
  it("builds and parses 3 next-beat choices cleanly", () => {
    const dir = buildNextBeatChoicesDirective({
      styleRules: "Taut noir",
      customInstruction: "Keep & focus",
    });
    expect(dir).toContain("<next_choice>");
    expect(dir).toContain("Keep &amp; focus");

    const parsed = parseNextBeatChoicesOutput(
      [
        "```xml",
        "<next_choice><kind>tension</kind><title>Tiếng súng ngoài ngõ</title><summary>Kẻ lạ áp sát.</summary><beat>Cửa bật mở, Lâm lăn vào góc tối.</beat></next_choice>",
        "<next_choice><kind>twist</kind><title>Người quen cũ</title><summary>Nghi phạm chính là người thân.</summary><beat>Tấm ảnh lộ rõ khuôn mặt người chủ quán.</beat></next_choice>",
        "<next_choice><kind>emotion</kind><title>Lời xin lỗi muộn</title><summary>Nỗi dằn vặt quay lại.</summary><beat>Cô đặt tách trà lạnh xuống và nói thật.</beat></next_choice>",
        "```",
      ].join("\n")
    );
    expect(parsed).toHaveLength(3);
    expect(parsed.map((c) => c.kind)).toEqual(["tension", "twist", "emotion"]);
    expect(parsed[1].title).toBe("Người quen cũ");
  });

  it("parses polish edits, filters hallucinated/duplicate/no-op quotes, and handles polish_ok", () => {
    const prose = "Tim anh đập thình thịch đầy lo âu. Ngoài trời mưa rơi.";
    const dir = buildChapterPolishDirective({ layers: ["anti_slop", "dialogue_show"] });
    expect(dir).toContain("anti_slop");
    expect(dir).toContain("CJK/Hanzi");
    expect(dir).toContain("dialogue_show");
    expect(dir).not.toContain("pacing_emotion:");

    const parsed = parseChapterPolishOutput(
      [
        "<polish_edit><layer>anti_slop</layer><quote>Tim anh đập thình thịch đầy lo âu.</quote><reason>Loại sáo rỗng AI</reason><replacement>Ngón tay anh siết chặt quai cốc đến trắng bệch.</replacement></polish_edit>",
        "<polish_edit><layer>anti_slop</layer><quote>Tim anh đập thình thịch đầy lo âu.</quote><reason>Dup</reason><replacement>Another</replacement></polish_edit>",
        "<polish_edit><layer>dialogue_show</layer><quote>Câu không tồn tại trong văn bản.</quote><reason>Hallucinated</reason><replacement>Fix</replacement></polish_edit>",
        "<polish_edit><layer>pacing_emotion</layer><quote>Ngoài trời mưa rơi.</quote><reason>Noop</reason><replacement>Ngoài trời mưa rơi.</replacement></polish_edit>",
      ].join("\n"),
      prose
    );
    expect(parsed.edits).toHaveLength(1);
    expect(parsed.edits[0].replacement).toContain("siết chặt quai cốc");

    const applied = applyPolishEditToProse(prose, parsed.edits[0]);
    expect(applied.applied).toBe(true);
    expect(applied.nextProse).toBe(
      "Ngón tay anh siết chặt quai cốc đến trắng bệch. Ngoài trời mưa rơi."
    );

    const bulk = applyAllPolishEdits(prose, [
      parsed.edits[0],
      { quote: "Ngoài trời mưa rơi.", replacement: "Mưa quất xéo vào khung kính lạnh." },
    ]);
    expect(bulk.appliedCount).toBe(2);
    expect(bulk.nextProse).toContain("Mưa quất xéo");

    const ok = parseChapterPolishOutput(
      "<polish_ok>Bản thảo sạch và giàu hình ảnh.</polish_ok>",
      prose
    );
    expect(ok.edits).toHaveLength(0);
    expect(ok.okNote).toContain("sạch và giàu hình ảnh");
  });

  it("TC-02 & TC-10: handles off script rule neutrally and avoids double-unescaping in Polish/NextChoices", () => {
    const offChoices = buildNextBeatChoicesDirective({ aiOutputLanguage: "off" });
    expect(offChoices).not.toContain("Language:");
    expect(offChoices).toContain("<preceding_prose>");
    expect(offChoices).toContain("never mix stray characters");
    expect(offChoices.endsWith("\n")).toBe(false);

    const prose = "Hắn ghi <note>A & B</note> vào sổ tay.";
    const parsed = parseChapterPolishOutput(
      "<polish_edit><layer>anti_slop</layer><quote>Hắn ghi &lt;note&gt;A &amp; B&lt;/note&gt; vào sổ tay.</quote><reason>Ghi &amp;lt;literal&amp;gt;</reason><replacement>Hắn gạch một dòng &lt;note&gt;A &amp; B&lt;/note&gt;.</replacement></polish_edit>",
      prose
    );
    expect(parsed.edits).toHaveLength(1);
    expect(parsed.edits[0].quote).toBe(prose);
    expect(parsed.edits[0].reason).toBe("Ghi &lt;literal&gt;");
    expect(applyPolishEditToProse(prose, parsed.edits[0]).applied).toBe(true);
  });
});
