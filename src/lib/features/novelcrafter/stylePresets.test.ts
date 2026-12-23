// /lib/features/novelcrafter/stylePresets.test.ts
import { describe, expect, it } from "vitest";
import {
  ANTI_AI_SLOP_RULES,
  DEFAULT_STYLE_PRESET_ID,
  getStylePresetById,
  resolveEffectiveStylePrompt,
  shouldApplyAntiAiSlop,
  STYLE_PRESETS,
} from "./stylePresets";

describe("stylePresets", () => {
  it("defines 8 unique literary presets with valid lookup", () => {
    expect(STYLE_PRESETS).toHaveLength(8);
    expect(new Set(STYLE_PRESETS.map((p) => p.id)).size).toBe(8);
    expect(getStylePresetById(DEFAULT_STYLE_PRESET_ID)?.id).toBe("modern_viet_literary");
    expect(getStylePresetById("noir_thriller")?.promptRules).toContain("noir");
    expect(getStylePresetById("missing_preset")).toBeUndefined();
    expect(ANTI_AI_SLOP_RULES).toContain("tim đập thình thịch");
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
