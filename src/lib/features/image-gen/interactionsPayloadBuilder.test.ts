import { describe, it, expect } from "vitest";
import { buildInteractionRequest } from "./interactionsPayloadBuilder";

describe("interactionsPayloadBuilder (TC-NB3-03, TC-NB3-05, TC-NB3-07, TC-NB3-10, TC-NB3-11)", () => {
  it("TC-NB3-05: never emits max_output_tokens or thinking_level='low', and rejects transparent + jpeg", () => {
    expect(() =>
      buildInteractionRequest({
        model: "gemini-nano-banana-3",
        mode: "create",
        prompt: "a studio lamp",
        thinkingLevel: "low",
      })
    ).toThrow("thinking_level 'low' is unsupported");

    expect(() =>
      buildInteractionRequest({
        model: "gemini-nano-banana-3",
        mode: "create",
        prompt: "icon",
        background: "transparent",
        mimeType: "image/jpeg",
      })
    ).toThrow("image/png");

    const built = buildInteractionRequest({
      model: "gemini-nano-banana-3",
      mode: "create",
      prompt: "icon",
      aspectRatio: "auto",
      resolution: "2K",
      background: "transparent",
      thinkingLevel: "medium",
      searchTypes: ["web_search", "image_search"],
    });

    expect("max_output_tokens" in (built.generation_config ?? {})).toBe(false);
    expect(built.generation_config?.thinking_level).toBe("medium");
    expect(built.tools).toEqual([
      { type: "google_search", search_types: ["web_search", "image_search"] },
    ]);
    expect(built.response_format).toEqual([
      { type: "text" },
      {
        type: "image",
        image_size: "2K",
        background: "transparent",
        mime_type: "image/png",
      },
    ]);
  });

  it("TC-NB3-03: maps 0.5K to '512' for gemini-3.1-flash-image and strips NB3-only fields on backup models", () => {
    const built = buildInteractionRequest({
      model: "gemini-3.1-flash-image",
      mode: "create",
      prompt: "sunset",
      aspectRatio: "21:9",
      resolution: "0.5K",
      background: "transparent",
      mimeType: "image/png",
    });

    expect(built.response_format).toEqual([
      { type: "text" },
      { type: "image", aspect_ratio: "21:9", image_size: "512" },
    ]);
  });

  it("TC-NB3-05: builds upscale with image-only input, no prompt, no aspect_ratio, and no tools", () => {
    const built = buildInteractionRequest({
      model: "gemini-nano-banana-3",
      mode: "upscale",
      prompt: "ignored",
      aspectRatio: "16:9",
      resolution: "8K",
      mimeType: "image/png",
      previousInteractionId: "prev-1",
      searchTypes: ["web_search"],
      inputImages: [{ type: "image", mime_type: "image/png", data: "abc" }],
    });

    expect(built.input).toEqual([{ type: "image", mime_type: "image/png", data: "abc" }]);
    expect(built.generation_config).toEqual({ image_config: { task: "upscale" } });
    expect(built.previous_interaction_id).toBeUndefined();
    expect(built.tools).toBeUndefined();
    expect(built.response_format).toEqual({
      type: "image",
      image_size: "8K",
      mime_type: "image/png",
    });
  });

  it("TC-NB3-05 & TC-NB3-09: builds svg_layering single-turn without tools/previous_interaction_id and rejects minimal thinking", () => {
    expect(() =>
      buildInteractionRequest({
        model: "gemini-nano-banana-3",
        mode: "svg_layering",
        prompt: "jazz poster",
        thinkingLevel: "minimal",
      })
    ).toThrow("svg_layering");

    const built = buildInteractionRequest({
      model: "gemini-nano-banana-3",
      mode: "svg_layering",
      prompt: "jazz poster",
      aspectRatio: "3:4",
      resolution: "2K",
      thinkingLevel: "medium",
      previousInteractionId: "prev-1",
      searchTypes: ["image_search"],
    });

    expect(built.generation_config?.image_config).toEqual({ task: "svg_layering" });
    expect(built.previous_interaction_id).toBeUndefined();
    expect(built.tools).toBeUndefined();
    expect(built.response_format).toEqual({
      type: "image",
      aspect_ratio: "3:4",
      image_size: "2K",
    });
  });

  it("TC-NB3-07: builds Hard Mask annotations for base_image and mask", () => {
    const built = buildInteractionRequest({
      model: "gemini-nano-banana-3",
      mode: "edit_mask",
      prompt: "replace mug",
      previousInteractionId: "prev-ignored",
      baseImage: { type: "image", mime_type: "image/png", data: "BASE" },
      maskImage: { type: "image", mime_type: "image/png", data: "MASK" },
    });

    expect(built.previous_interaction_id).toBeUndefined();
    expect(built.input).toEqual([
      {
        type: "image",
        mime_type: "image/png",
        data: "BASE",
        annotations: [{ type: "image_metadata", reference_type: "base_image" }],
      },
      {
        type: "image",
        mime_type: "image/png",
        data: "MASK",
        annotations: [{ type: "image_metadata", reference_type: "mask" }],
      },
      { type: "text", text: "replace mug" },
    ]);
  });

  it("TC-NB3-10 & TC-NB3-11: synthesizes default prompts and enforces PNG + high thinking for layers & perception", () => {
    const layers = buildInteractionRequest({
      model: "gemini-nano-banana-3",
      mode: "layers",
      prompt: "",
      layersPreset: "decompose",
      targetLayerCount: 4,
      inputImages: [{ type: "image", mime_type: "image/png", data: "IMG" }],
    });
    expect(layers.generation_config?.thinking_level).toBe("high");
    expect(layers.response_format).toEqual([
      { type: "text" },
      { type: "image", background: "auto", mime_type: "image/png" },
    ]);

    const depth = buildInteractionRequest({
      model: "gemini-nano-banana-3",
      mode: "perception",
      prompt: "",
      perceptionType: "depth",
      inputImages: [{ type: "image", mime_type: "image/png", data: "IMG" }],
    });
    expect(depth.generation_config?.thinking_level).toBe("high");
    expect(depth.response_format).toEqual({ type: "image", mime_type: "image/png" });
  });

  it("TC-NB3-13a, TC-NB3-13b & NP-SAFETY-01: emits valid threshold='off' and never 'block_none' across normal and upscale paths", () => {
    const validGeminiApiThresholds = [
      "off",
      "block_only_high",
      "block_medium_and_above",
      "block_low_and_above",
    ];
    const expectedSafetySettings = [
      { type: "hate_speech", threshold: "off" },
      { type: "sexually_explicit", threshold: "off" },
      { type: "dangerous_content", threshold: "off" },
      { type: "harassment", threshold: "off" },
    ];

    const normalPayloads = [
      buildInteractionRequest({
        model: "gemini-nano-banana-3",
        mode: "create",
        prompt: "studio espresso cup",
      }),
      buildInteractionRequest({
        model: "gemini-3.1-flash-image",
        mode: "create",
        prompt: "studio espresso cup",
      }),
      buildInteractionRequest({
        model: "gemini-nano-banana-3",
        mode: "edit_mask",
        prompt: "replace cup",
        baseImage: { type: "image", mime_type: "image/png", data: "BASE" },
        maskImage: { type: "image", mime_type: "image/png", data: "MASK" },
      }),
      buildInteractionRequest({
        model: "gemini-nano-banana-3",
        mode: "svg_layering",
        prompt: "mountain badge",
        thinkingLevel: "medium",
      }),
      buildInteractionRequest({
        model: "gemini-nano-banana-3",
        mode: "layers",
        prompt: "",
        inputImages: [{ type: "image", mime_type: "image/png", data: "IMG" }],
      }),
      buildInteractionRequest({
        model: "gemini-nano-banana-3",
        mode: "perception",
        prompt: "",
        perceptionType: "depth",
        inputImages: [{ type: "image", mime_type: "image/png", data: "IMG" }],
      }),
    ];

    for (const payload of normalPayloads) {
      expect(payload.safety_settings).toEqual(expectedSafetySettings);
      const thresholds = payload.safety_settings.map((s) => s.threshold);
      expect(thresholds).not.toContain("block_none");
      for (const threshold of thresholds) {
        expect(validGeminiApiThresholds).toContain(threshold);
      }
    }

    const upscalePayload = buildInteractionRequest({
      model: "gemini-nano-banana-3",
      mode: "upscale",
      resolution: "2K",
      inputImages: [{ type: "image", mime_type: "image/png", data: "IMG" }],
    });
    expect(upscalePayload.safety_settings).toEqual(expectedSafetySettings);
    const upscaleThresholds = upscalePayload.safety_settings.map((s) => s.threshold);
    expect(upscaleThresholds).not.toContain("block_none");
    for (const threshold of upscaleThresholds) {
      expect(validGeminiApiThresholds).toContain(threshold);
    }
  });

  it("TC-PARITY: supports Hard Mask + additional refs (PDF/image/video), customDimensions (omitting aspect_ratio), and cutout transparent background", () => {
    const maskWithRefs = buildInteractionRequest({
      model: "gemini-nano-banana-3",
      mode: "edit_mask",
      prompt: "place product in hand",
      baseImage: { type: "image", mime_type: "image/png", data: "BASE" },
      maskImage: { type: "image", mime_type: "image/png", data: "MASK" },
      inputImages: [
        { type: "document", mime_type: "application/pdf", data: "PDFDATA" },
        { type: "video", mime_type: "video/mp4", uri: "https://files.example/v.mp4" },
      ],
    });
    expect(maskWithRefs.previous_interaction_id).toBeUndefined();
    expect(maskWithRefs.input).toEqual([
      {
        type: "image",
        mime_type: "image/png",
        data: "BASE",
        annotations: [{ type: "image_metadata", reference_type: "base_image" }],
      },
      {
        type: "image",
        mime_type: "image/png",
        data: "MASK",
        annotations: [{ type: "image_metadata", reference_type: "mask" }],
      },
      { type: "document", mime_type: "application/pdf", data: "PDFDATA" },
      { type: "video", mime_type: "video/mp4", uri: "https://files.example/v.mp4" },
      { type: "text", text: "place product in hand" },
    ]);

    const customDimCreate = buildInteractionRequest({
      model: "gemini-nano-banana-3",
      mode: "create",
      prompt: "editorial poster",
      aspectRatio: "16:9",
      customDimensions: { width: 1400, height: 900 },
    });
    expect(customDimCreate.response_format).toEqual([{ type: "text" }, { type: "image" }]);
    expect(String(customDimCreate.input)).toContain("1400x900");

    const multiCutout = buildInteractionRequest({
      model: "gemini-nano-banana-3",
      mode: "layers",
      layersPreset: "multi_object_cutout",
      prompt: "hat and shoes",
      inputImages: [{ type: "image", mime_type: "image/png", data: "SCENE" }],
    });
    expect(multiCutout.response_format).toEqual([
      { type: "text" },
      { type: "image", background: "transparent", mime_type: "image/png" },
    ]);
    expect(Array.isArray(multiCutout.input)).toBe(true);
    const multiText = (multiCutout.input as Array<{ type: string; text?: string }>).find(
      (b) => b.type === "text"
    )?.text;
    expect(multiText).toContain("hat and shoes");

    const visualMarkup = buildInteractionRequest({
      model: "gemini-nano-banana-3",
      mode: "layers",
      layersPreset: "visual_markup_cutout",
      prompt: "",
      inputImages: [
        { type: "image", mime_type: "image/png", data: "CLEAN" },
        { type: "image", mime_type: "image/png", data: "MARKED" },
      ],
    });
    expect(visualMarkup.response_format).toEqual([
      { type: "text" },
      { type: "image", background: "transparent", mime_type: "image/png" },
    ]);
  });
});
