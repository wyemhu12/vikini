import { describe, it, expect } from "vitest";
import { generateRequestSchema } from "./generateImageValidation.server";

const CONV_ID = "11111111-1111-4111-8111-111111111111";

describe("generateImageValidation.server (NP-07, NP-09)", () => {
  it("NP-09: enforces visual_markup_cutout pairing, totalInputs <= 14, and forbids extra refs", () => {
    const validMarkup = generateRequestSchema.safeParse({
      conversationId: CONV_ID,
      mode: "layers",
      sourceStoragePath: "u/c/gen-1.png",
      markupStoragePath: "u/c/markup-1.png",
      options: { layersPreset: "visual_markup_cutout" },
    });
    expect(validMarkup.success).toBe(true);

    const missingMarkup = generateRequestSchema.safeParse({
      conversationId: CONV_ID,
      mode: "layers",
      sourceStoragePath: "u/c/gen-1.png",
      options: { layersPreset: "visual_markup_cutout" },
    });
    expect(missingMarkup.success).toBe(false);

    const extraRefsInMarkup = generateRequestSchema.safeParse({
      conversationId: CONV_ID,
      mode: "layers",
      sourceStoragePath: "u/c/gen-1.png",
      markupStoragePath: "u/c/markup-1.png",
      options: { layersPreset: "visual_markup_cutout", referenceImagePaths: ["u/c/ref-1.png"] },
    });
    expect(extraRefsInMarkup.success).toBe(false);

    const wrongModeMarkup = generateRequestSchema.safeParse({
      conversationId: CONV_ID,
      mode: "create",
      prompt: "cup",
      markupStoragePath: "u/c/markup-1.png",
    });
    expect(wrongModeMarkup.success).toBe(false);

    const tooMany = generateRequestSchema.safeParse({
      conversationId: CONV_ID,
      mode: "upscale",
      sourceStoragePath: "u/c/gen-1.png",
      options: {
        referenceImagePaths: Array.from({ length: 14 }, (_, i) => `u/c/ref-${i}.png`),
      },
    });
    expect(tooMany.success).toBe(false);
  });

  it("NP-07: validates customDimensions bounds and aspect ratio", () => {
    expect(
      generateRequestSchema.safeParse({
        conversationId: CONV_ID,
        mode: "create",
        prompt: "banner",
        options: { customDimensions: { width: 1200, height: 630 } },
      }).success
    ).toBe(true);

    expect(
      generateRequestSchema.safeParse({
        conversationId: CONV_ID,
        mode: "create",
        prompt: "banner",
        options: { customDimensions: { width: 256, height: 4096 } },
      }).success
    ).toBe(false);
  });

  it("accepts qwen-image-3-uncensored and chroma while rejecting retired lustify-v8 in generateRequestSchema", () => {
    for (const model of ["qwen-image-3-uncensored", "chroma"] as const) {
      expect(
        generateRequestSchema.safeParse({
          conversationId: CONV_ID,
          mode: "create",
          prompt: "portrait",
          options: { model },
        }).success
      ).toBe(true);
    }
    expect(
      generateRequestSchema.safeParse({
        conversationId: CONV_ID,
        mode: "create",
        prompt: "portrait",
        options: { model: "lustify-v8" },
      }).success
    ).toBe(false);
  });
});
