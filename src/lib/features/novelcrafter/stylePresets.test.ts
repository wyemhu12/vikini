// /lib/features/novelcrafter/stylePresets.test.ts
import { describe, expect, it } from "vitest";
import {
  ANTI_AI_SLOP_RULES,
  DEFAULT_STYLE_PRESET_ID,
  detectDominantTextLanguage,
  getStylePresetById,
  MAX_FEATURED_STYLE_EXEMPLAR_CHARS,
  MAX_MATCH_STYLE_EXEMPLAR_CHARS,
  resolveEffectiveStylePrompt,
  resolveStyleExemplar,
  shouldApplyAntiAiSlop,
  sliceStyleSampleExcerpt,
  STYLE_PRESETS,
} from "./stylePresets";

describe("stylePresets", () => {
  it("defines 8 unique literary presets with valid lookup and XML-safe bilingual exemplars", () => {
    expect(STYLE_PRESETS).toHaveLength(8);
    expect(new Set(STYLE_PRESETS.map((p) => p.id)).size).toBe(8);
    expect(getStylePresetById(DEFAULT_STYLE_PRESET_ID)?.id).toBe("modern_viet_literary");
    expect(getStylePresetById("noir_thriller")?.promptRules).toContain("noir");
    expect(getStylePresetById("missing_preset")).toBeUndefined();

    // TC-B3-06 invariant: zero &, <, > in curated exemplars
    for (const preset of STYLE_PRESETS) {
      expect(preset.exemplarEn.length).toBeGreaterThan(80);
      expect(preset.exemplarEn.length).toBeLessThanOrEqual(MAX_FEATURED_STYLE_EXEMPLAR_CHARS);
      expect(preset.exemplarEn).not.toMatch(/[&<>]/);

      expect(preset.exemplarVi.length).toBeGreaterThan(80);
      expect(preset.exemplarVi.length).toBeLessThanOrEqual(MAX_FEATURED_STYLE_EXEMPLAR_CHARS);
      expect(preset.exemplarVi).not.toMatch(/[&<>]/);
    }

    // TC-05: expanded Anti-AI-Slop rules stay language-neutral for "off" compatibility
    expect(ANTI_AI_SLOP_RULES).toContain("tim đập thình thịch");
    expect(ANTI_AI_SLOP_RULES).toContain("khóe môi nhếch lên");
    expect(ANTI_AI_SLOP_RULES).toContain("palpable");
    expect(ANTI_AI_SLOP_RULES).toContain("tapestry");
    expect(ANTI_AI_SLOP_RULES).toContain("Hanzi/CJK");
    expect(ANTI_AI_SLOP_RULES).toContain("morally gray");
    expect(ANTI_AI_SLOP_RULES).not.toContain("Language:");
    expect(ANTI_AI_SLOP_RULES).not.toContain("Vietnamese");
    expect(ANTI_AI_SLOP_RULES).not.toContain("natural English");
    expect(ANTI_AI_SLOP_RULES).not.toContain("in their language");
  });

  it("TC-04: detects VI vs EN accurately without French loanword false positives and resolves style exemplars", () => {
    expect(detectDominantTextLanguage("She ordered a café résumé in Paris.")).toBe("en");
    expect(detectDominantTextLanguage("Đêm mưa Đà Lạt rơi lách tách trên mái ngói cũ.")).toBe("vi");
    expect(detectDominantTextLanguage("   ")).toBe("en");

    const longSample = `${"A clear opening sentence sets the rain-slick rhythm. ".repeat(15)}Trailing tail.`;
    const sliced = sliceStyleSampleExcerpt(longSample, MAX_MATCH_STYLE_EXEMPLAR_CHARS);
    expect(sliced.length).toBeLessThanOrEqual(MAX_MATCH_STYLE_EXEMPLAR_CHARS);
    expect(sliced.endsWith(".")).toBe(true);
    expect(sliceStyleSampleExcerpt("   ")).toBe("");

    const featuredBase = {
      styleMode: "featured" as const,
      stylePresetId: "noir_thriller",
      style: "",
      synopsis: "Detective walks through wet neon alleys.",
      braindump: "",
    };
    expect(resolveStyleExemplar(featuredBase)).toBe(
      getStylePresetById("noir_thriller")!.exemplarEn
    );
    expect(resolveStyleExemplar(featuredBase, { languageHint: "vi" })).toBe(
      getStylePresetById("noir_thriller")!.exemplarVi
    );
    expect(
      resolveStyleExemplar({ ...featuredBase, synopsis: "Đêm mưa Sài Gòn ở con hẻm số bảy." })
    ).toBe(getStylePresetById("noir_thriller")!.exemplarVi);

    expect(
      resolveStyleExemplar({
        styleMode: "match",
        style: "",
        synopsis: "",
        braindump: "",
        styleSample: longSample,
      })
    ).toBe(sliced);

    expect(
      resolveStyleExemplar({
        styleMode: "featured",
        stylePresetId: "noir_thriller",
        style: "",
        synopsis: "Mưa rơi Đà Lạt.",
        braindump: "",
        styleVisibleToAI: false,
      })
    ).toBe("");
    expect(
      resolveStyleExemplar({
        styleMode: "custom",
        style: "Custom",
        synopsis: "",
        braindump: "",
      })
    ).toBe("");
  });

  it("resolves effective style prompt by styleMode and respects styleVisibleToAI=false", () => {
    expect(
      resolveEffectiveStylePrompt({
        styleMode: "featured",
        stylePresetId: "noir_thriller",
        style: "Keep metaphors grounded.",
      })
    ).toContain("Crisp noir thriller voice");
    expect(
      resolveEffectiveStylePrompt({
        styleMode: "featured",
        stylePresetId: "noir_thriller",
        style: "Keep metaphors grounded.",
      })
    ).toContain("Keep metaphors grounded.");

    // Falls back to default preset when stylePresetId is missing/invalid
    expect(
      resolveEffectiveStylePrompt({
        styleMode: "featured",
        stylePresetId: "unknown",
        style: "",
      })
    ).toContain("Modern literary fiction voice");

    expect(
      resolveEffectiveStylePrompt({
        styleMode: "match",
        styleDna: "Short clipped rhythm, sparse dialogue tags.",
        style: "Extra note",
      })
    ).toBe("Short clipped rhythm, sparse dialogue tags.\n\nExtra note");

    expect(
      resolveEffectiveStylePrompt({
        styleMode: "custom",
        stylePresetId: "noir_thriller",
        styleDna: "Ignored DNA",
        style: "  Custom voice only  ",
      })
    ).toBe("Custom voice only");

    expect(
      resolveEffectiveStylePrompt({
        styleMode: "featured",
        stylePresetId: "noir_thriller",
        style: "Should be hidden",
        styleVisibleToAI: false,
      })
    ).toBe("");
  });

  it("defaults Anti-AI-Slop to true unless explicitly disabled or style hidden", () => {
    expect(shouldApplyAntiAiSlop({})).toBe(true);
    expect(shouldApplyAntiAiSlop({ antiAiSlop: true })).toBe(true);
    expect(shouldApplyAntiAiSlop({ antiAiSlop: false })).toBe(false);
    expect(shouldApplyAntiAiSlop({ antiAiSlop: true, styleVisibleToAI: false })).toBe(false);
  });
});
