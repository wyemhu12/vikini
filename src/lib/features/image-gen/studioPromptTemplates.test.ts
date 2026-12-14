import { describe, it, expect } from "vitest";
import { buildCustomDimensionsDirective, normalizePromptForMode } from "./studioPromptTemplates";

describe("studioPromptTemplates", () => {
  it("builds multi_object_cutout and visual_markup_cutout instructions cleanly", () => {
    const multi = normalizePromptForMode({
      mode: "layers",
      layersPreset: "multi_object_cutout",
      prompt: "espresso cup and spoon",
    });
    expect(multi).toContain("separate full-canvas registered RGBA PNG cutout layers");
    expect(multi).toContain("espresso cup and spoon");

    const markup = normalizePromptForMode({
      mode: "layers",
      layersPreset: "visual_markup_cutout",
      prompt: "",
    });
    expect(markup).toContain("clean original photo");
    expect(markup).toContain("zero markup ink bleeds");
  });

  it("appends custom dimensions framing directive only on supported modes", () => {
    const directive = buildCustomDimensionsDirective({ width: 1200, height: 630 });
    expect(directive).toContain("1200x630");

    const created = normalizePromptForMode({
      mode: "create",
      prompt: "Hero banner",
      customDimensions: { width: 1200, height: 630 },
    });
    expect(created).toContain("Hero banner");
    expect(created).toContain("1200x630");

    expect(
      normalizePromptForMode({
        mode: "upscale",
        prompt: "ignored",
        customDimensions: { width: 1200, height: 630 },
      })
    ).toBe("");
  });
});
