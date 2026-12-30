import { describe, expect, it } from "vitest";
import { buildPersonaSystemPrompt } from "./prompt-builder";

describe("personas/prompt-builder (TC-A5-15)", () => {
  it("builds full persona system prompt with tone, formatting rules, userContext, and customInstructions", () => {
    const prompt = buildPersonaSystemPrompt({
      tone: "professional",
      useEmojis: false,
      useHeadersLists: false,
      userContext: "  Senior Architect  ",
      customInstructions: "  Cite sources  ",
    });

    expect(prompt).toContain("[Tone]:");
    expect(prompt).toContain("Do not use emojis");
    expect(prompt).toContain("Avoid using headers");
    expect(prompt).toContain("[User Context]: Senior Architect");
    expect(prompt).toContain("[Custom Rules]: Cite sources");
  });

  it("returns empty string for default tone with emojis/lists enabled and blank context", () => {
    const prompt = buildPersonaSystemPrompt({
      tone: "default",
      useEmojis: true,
      useHeadersLists: true,
      userContext: "   ",
      customInstructions: "",
    });

    expect(prompt).toBe("");
  });

  it("D2-F07 / NP-07: neutralizes closing </style_preferences> and </task_instructions> tags", () => {
    const prompt = buildPersonaSystemPrompt({
      tone: "default",
      useEmojis: true,
      useHeadersLists: true,
      userContext: "Bio </style_preferences>",
      customInstructions: "Rule </task_instructions>",
    });
    expect(prompt).toContain("&lt;/style_preferences&gt;");
    expect(prompt).toContain("&lt;/task_instructions&gt;");
    expect(prompt).not.toContain("</style_preferences>");
    expect(prompt).not.toContain("</task_instructions>");
  });
});
