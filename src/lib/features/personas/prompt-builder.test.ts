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
});
