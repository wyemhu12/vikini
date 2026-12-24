import { describe, expect, it } from "vitest";
import { MODEL_IDS } from "@/lib/utils/constants";
import {
  capBibleDependenciesToBudget,
  computeDynamicContextBudget,
  resolveMaxStoryContextBudget,
} from "./contextBudget";
import { createDefaultStoryState } from "./types";

describe("contextBudget (TC-P2-07 / NP-P2-07)", () => {
  it("scales budgets monotonically across Small (<=32K), Medium (<=200K), Large (<=600K), and XL (>600K) tiers", () => {
    const small = computeDynamicContextBudget(MODEL_IDS.STRATA_LOCAL);
    const medium = computeDynamicContextBudget(MODEL_IDS.GROQ_GPT_OSS_120B);
    const large = computeDynamicContextBudget(MODEL_IDS.GROK_47);
    const xl = computeDynamicContextBudget("gemini-4-neon");

    expect(small).toMatchObject({
      tier: "small",
      chapterProseChars: 8_000,
      previousChapterTailChars: 2_000,
      storySoFarChars: 6_000,
      crossChapterSummariesChars: 12_000,
      bibleMaxChars: 16_000,
    });
    expect(medium).toMatchObject({
      tier: "medium",
      chapterProseChars: 24_000,
      previousChapterTailChars: 6_000,
      storySoFarChars: 16_000,
      crossChapterSummariesChars: 36_000,
      bibleMaxChars: 36_000,
    });
    expect(large).toMatchObject({
      tier: "large",
      chapterProseChars: 48_000,
      previousChapterTailChars: 10_000,
      storySoFarChars: 28_000,
      crossChapterSummariesChars: 64_000,
      bibleMaxChars: 56_000,
    });
    expect(xl).toMatchObject({
      tier: "xl",
      chapterProseChars: 80_000,
      previousChapterTailChars: 12_000,
      storySoFarChars: 36_000,
      crossChapterSummariesChars: 100_000,
      bibleMaxChars: 80_000,
    });

    expect(xl.chapterProseChars).toBeGreaterThan(large.chapterProseChars);
    expect(large.chapterProseChars).toBeGreaterThan(medium.chapterProseChars);
    expect(medium.chapterProseChars).toBeGreaterThan(small.chapterProseChars);
  });

  it("resolveMaxStoryContextBudget picks largest window across selectedModel and per-feature overrides", () => {
    const baseRouting = createDefaultStoryState().routing;
    const routingWith1MWrite = {
      ...baseRouting,
      featureModels: {
        bible: "inherit",
        write: "gemini-4-neon",
        rewrite: "inherit",
        feedback: "inherit",
        expand: "inherit",
        brainstorm: "inherit",
      },
    };

    const resolved = resolveMaxStoryContextBudget(MODEL_IDS.STRATA_LOCAL, routingWith1MWrite);
    expect(resolved.tier).toBe("xl");
    expect(resolved.previousChapterTailChars).toBe(12_000);
    expect(resolved.storySoFarChars).toBe(36_000);
  });

  it("NP-P2-07: falls back safely for empty or unknown model IDs without NaN or negative values", () => {
    const emptyRes = computeDynamicContextBudget("");
    const unknownRes = computeDynamicContextBudget("non-existent-model-xyz");
    const omittedRes = computeDynamicContextBudget(undefined);

    for (const res of [emptyRes, unknownRes, omittedRes]) {
      expect(Number.isFinite(res.contextWindowTokens)).toBe(true);
      expect(res.contextWindowTokens).toBeGreaterThan(0);
      expect(res.chapterProseChars).toBeGreaterThanOrEqual(8_000);
      expect(res.previousChapterTailChars).toBeGreaterThanOrEqual(2_000);
      expect(res.storySoFarChars).toBeGreaterThanOrEqual(6_000);
      expect(res.crossChapterSummariesChars).toBeGreaterThanOrEqual(12_000);
      expect(res.bibleMaxChars).toBeGreaterThanOrEqual(16_000);
    }
  });

  it("boosts previousChapterTailChars for one_shot and short_series on medium/large/xl tiers", () => {
    expect(
      computeDynamicContextBudget(MODEL_IDS.GROQ_GPT_OSS_120B, "short_series")
        .previousChapterTailChars
    ).toBe(12_000);
    expect(
      computeDynamicContextBudget(MODEL_IDS.GROK_47, "one_shot").previousChapterTailChars
    ).toBe(20_000);
    expect(
      computeDynamicContextBudget("gemini-4-neon", "short_series").previousChapterTailChars
    ).toBe(28_000);
    expect(computeDynamicContextBudget("gemini-4-neon", "novel").previousChapterTailChars).toBe(
      12_000
    );
    expect(
      computeDynamicContextBudget(MODEL_IDS.STRATA_LOCAL, "one_shot").previousChapterTailChars
    ).toBe(2_000);
  });

  it("TC-04: drops styleExemplar completely before trimming characters/worldbuilding/outline", () => {
    const capped = capBibleDependenciesToBudget(
      {
        characters: "C".repeat(500),
        worldbuilding: "W".repeat(500),
        styleExemplar: "E".repeat(400),
      },
      1_100
    );
    expect(capped.styleExemplar).toBeUndefined();
    expect(capped.characters).toHaveLength(500);
    expect(capped.worldbuilding).toHaveLength(500);
  });
});
