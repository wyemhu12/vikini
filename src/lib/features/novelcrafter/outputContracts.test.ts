// /lib/features/novelcrafter/outputContracts.test.ts
import { describe, expect, it } from "vitest";
import { parseSceneBeats } from "./chapterOutline";
import {
  BRAINSTORM_FORMAT_CONTRACT,
  OPENINGS_ONLY_CONTRACT,
  OUTPUT_LANGUAGE_RULE,
  OUTPUT_LANGUAGE_RULE_EN,
  OUTPUT_LANGUAGE_RULE_VI,
  PASSAGE_ONLY_CONTRACT,
  buildBibleSectionContract,
  buildDevelopmentalCategoryRule,
  buildFeedbackFormatContract,
  buildOutputLanguageRule,
  buildProseOnlyContract,
} from "./outputContracts";

const BIBLE_TARGETS = [
  "synopsis",
  "characters",
  "worldbuilding",
  "outline",
  "scenes",
  "chapter_summary",
] as const;

function allContracts(): string[] {
  return [
    OUTPUT_LANGUAGE_RULE,
    PASSAGE_ONLY_CONTRACT,
    BRAINSTORM_FORMAT_CONTRACT,
    OPENINGS_ONLY_CONTRACT,
    buildProseOnlyContract("continue"),
    buildProseOnlyContract("chapter_draft"),
    ...BIBLE_TARGETS.map((t) => buildBibleSectionContract(t)),
    buildFeedbackFormatContract({ maxItems: 6, selectionOnly: false }),
    buildFeedbackFormatContract({ maxItems: 10, selectionOnly: true }),
    buildDevelopmentalCategoryRule(["pacing", "clarity"]),
  ];
}

describe("outputContracts", () => {
  it("TC-P05: characters contract requires ## Name (Role) headings and forbids other heading levels", () => {
    const contract = buildBibleSectionContract("characters");
    expect(contract).toContain("`## Name (Role)`");
    expect(contract).toContain("never any other '#' heading");
    expect(contract).toContain("**Traits:**");
    expect(contract).toContain("**Motivation:**");
  });

  it("TC-P06: scenes contract matches parseSceneBeats (one beat per line)", () => {
    const contract = buildBibleSectionContract("scenes");
    expect(contract).toContain("`- `");
    const compliant = ["- Arrival", "- Argument", "- Escape", "- Aftermath"].join("\n");
    expect(parseSceneBeats(compliant)).toEqual(["Arrival", "Argument", "Escape", "Aftermath"]);
  });

  it("TC-P15: contracts never inject placeholders, structural closing tags, escaped entities, or context-node tags", () => {
    for (const contract of allContracts()) {
      expect(contract).not.toContain("{{");
      expect(contract).not.toContain("feature_instruction");
      expect(contract).not.toContain("</story_bible>");
      expect(contract).not.toContain("</chapter_context>");
      expect(contract).not.toMatch(/&(?:amp|lt|gt);/);
    }
    for (const kind of ["continue", "chapter_draft"] as const) {
      const prose = buildProseOnlyContract(kind);
      for (const tag of [
        "<preceding_prose>",
        "<story_so_far>",
        "<scenes>",
        "<previous_chapter_continuity>",
      ]) {
        expect(prose).not.toContain(tag);
      }
    }
  });

  it("TC-P16: the language rule forbids translating structural tokens", () => {
    expect(OUTPUT_LANGUAGE_RULE).toContain("=== OPENING n ===");
    expect(OUTPUT_LANGUAGE_RULE).toContain("XML tags");
    expect(OUTPUT_LANGUAGE_RULE).toContain("MAYA");
    expect(OUTPUT_LANGUAGE_RULE).toContain("PACING");
    expect(OUTPUT_LANGUAGE_RULE).toContain("NO_ISSUES");
    expect(OUTPUT_LANGUAGE_RULE).toContain("Never translate those tokens");
  });

  it("buildOutputLanguageRule returns empty string for off, strict VI/EN rules with script purity, and legacy default for undefined", () => {
    expect(buildOutputLanguageRule("off")).toBe("");
    expect(buildOutputLanguageRule(undefined)).toBe(OUTPUT_LANGUAGE_RULE);
    expect(OUTPUT_LANGUAGE_RULE).toContain("Hanzi/CJK");
    expect(buildOutputLanguageRule("vi")).toBe(OUTPUT_LANGUAGE_RULE_VI);
    expect(OUTPUT_LANGUAGE_RULE_VI).toContain("Vietnamese (Tiếng Việt)");
    expect(OUTPUT_LANGUAGE_RULE_VI).toContain("Hanzi/CJK");
    expect(OUTPUT_LANGUAGE_RULE_VI).toContain("Never translate those tokens");
    expect(buildOutputLanguageRule("en")).toBe(OUTPUT_LANGUAGE_RULE_EN);
    expect(OUTPUT_LANGUAGE_RULE_EN).toContain("natural English");
    expect(OUTPUT_LANGUAGE_RULE_EN).toContain("Hanzi/CJK");
    expect(OUTPUT_LANGUAGE_RULE_EN).toContain("Never translate those tokens");

    const proseContinue = buildProseOnlyContract("continue");
    expect(proseContinue).toContain("never copy placeholder lines verbatim");
    expect(proseContinue).toContain("without rushing");
  });

  it("builds feedback contracts with 0-to-max item range, abstain/anti-nitpick rules, and selection rule", () => {
    const whole = buildFeedbackFormatContract({ maxItems: 6, selectionOnly: false });
    expect(whole).toContain("Return 0 to 6");
    expect(whole).toContain("<feedback_ok>");
    expect(whole).toContain("Zero issues is a valid and preferred outcome");
    expect(whole).toContain("Output only <feedback_item> blocks");
    expect(whole).not.toContain("Only comment on <selected_text>");

    const selection = buildFeedbackFormatContract({ maxItems: 10, selectionOnly: true });
    expect(selection).toContain("Return 0 to 10");
    expect(selection).toContain("Only comment on <selected_text>");
  });
});
