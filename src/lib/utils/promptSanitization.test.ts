import { describe, expect, it } from "vitest";
import {
  escapeXmlAttribute,
  escapeXmlText,
  neutralizeClosingXmlTag,
  stripControlChars,
} from "./promptSanitization";

describe("promptSanitization", () => {
  it("stripControlChars removes dangerous ASCII control characters while preserving whitespace", () => {
    const input = "hello\x00\x07\x08\x0B\x0C\x1B\x1F\x7F\n\t\rworld";
    expect(stripControlChars(input)).toBe("hello\n\t\rworld");
  });

  it("escapeXmlText escapes &, <, and >", () => {
    expect(escapeXmlText("a & b <chunk> </candidate_chunks>")).toBe(
      "a &amp; b &lt;chunk&gt; &lt;/candidate_chunks&gt;"
    );
  });

  it("escapeXmlAttribute escapes quotes in addition to XML text delimiters", () => {
    expect(escapeXmlAttribute(`x" injected='1' & <tag>`)).toBe(
      "x&quot; injected=&#39;1&#39; &amp; &lt;tag&gt;"
    );
  });

  it("neutralizeClosingXmlTag neutralizes closing tags case-insensitively with optional whitespace", () => {
    expect(
      neutralizeClosingXmlTag(
        "safe </task_instructions> and < / TASK_INSTRUCTIONS > kept <task_instructions>",
        "task_instructions"
      )
    ).toBe(
      "safe &lt;/task_instructions&gt; and &lt; / TASK_INSTRUCTIONS &gt; kept <task_instructions>"
    );
    expect(neutralizeClosingXmlTag("end </style_preferences>", "style_preferences")).toBe(
      "end &lt;/style_preferences&gt;"
    );
  });
});
