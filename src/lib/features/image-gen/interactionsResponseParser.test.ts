import { describe, it, expect } from "vitest";
import { parseInteractionResult } from "./interactionsResponseParser";

describe("interactionsResponseParser (TC-NB3-05, TC-NB3-08..10, TC-NB3-13)", () => {
  it("TC-NB3-09: extracts layered SVG and PNG preview, and allows SVG-only fallback when preview is absent", () => {
    const svgRaw = '<svg xmlns="http://www.w3.org/2000/svg"><g id="bg"/></svg>';
    const svgB64 = Buffer.from(svgRaw, "utf8").toString("base64");

    const withPreview = parseInteractionResult(
      {
        id: "int-svg-1",
        status: "completed",
        steps: [
          { type: "thought", summary: [{ type: "text", text: "Planning vector groups" }] },
          {
            type: "model_output",
            content: [
              { type: "image", mime_type: "image/svg+xml", data: svgB64 },
              { type: "image", mime_type: "image/png", data: "PNG_PREVIEW" },
            ],
          },
        ],
      },
      "svg_layering"
    );
    expect(withPreview.svgText).toBe(svgRaw);
    expect(withPreview.images).toEqual([{ dataBase64: "PNG_PREVIEW", mimeType: "image/png" }]);
    expect(withPreview.thoughtSummary).toBe("Planning vector groups");

    const svgOnly = parseInteractionResult(
      {
        id: "int-svg-2",
        status: "completed",
        steps: [
          {
            type: "model_output",
            content: [{ type: "image", mime_type: "image/svg+xml", data: svgB64 }],
          },
        ],
      },
      "svg_layering"
    );
    expect(svgOnly.svgText).toBe(svgRaw);
    expect(svgOnly.images).toEqual([]);
  });

  it("TC-NB3-08 & TC-NB3-10: extracts multiple upscale images and layer decomposition stack", () => {
    const upscaled = parseInteractionResult(
      {
        id: "int-up-1",
        status: "completed",
        steps: [
          {
            type: "model_output",
            content: [
              { type: "image", mime_type: "image/png", data: "IMG1" },
              { type: "image", mime_type: "image/png", data: "IMG2" },
              { type: "image", mime_type: "image/png", data: "IMG3" },
            ],
          },
        ],
      },
      "upscale"
    );
    expect(upscaled.images).toHaveLength(3);

    const layered = parseInteractionResult(
      {
        id: "int-lay-1",
        status: "completed",
        steps: [
          {
            type: "model_output",
            content: [
              { type: "image", mime_type: "image/png", data: "BG" },
              { type: "image", mime_type: "image/png", data: "FG1" },
              { type: "image", mime_type: "image/png", data: "FG2" },
            ],
          },
        ],
      },
      "layers"
    );
    expect(layered.layers?.map((l) => ({ index: l.index, isBackground: l.isBackground }))).toEqual([
      { index: 0, isBackground: true },
      { index: 1, isBackground: false },
      { index: 2, isBackground: false },
    ]);
  });

  it("TC-NB3-13: filters javascript: URLs and strips raw HTML from search_suggestions", () => {
    const res = parseInteractionResult(
      {
        id: "int-g-1",
        status: "completed",
        steps: [
          {
            type: "google_search_result",
            result: [
              {
                search_suggestions:
                  '<script>alert(1)</script><a href="https://example.com/a?x=1&amp;y=2">A</a><a href="javascript:alert(2)">Bad</a>',
              },
            ],
          },
          {
            type: "model_output",
            content: [
              {
                type: "text",
                text: "Grounded note",
                annotations: [
                  { type: "url_citation", url: "javascript:alert(3)", title: "Evil" },
                  {
                    type: "url_citation",
                    url: "https://docs.example.com/butterfly",
                    title: "Docs",
                    image_url: "https://img.example.com/b.jpg",
                  },
                ],
              },
              { type: "image", mime_type: "image/jpeg", data: "JPG1" },
            ],
          },
        ],
      },
      "create",
      ["web_search", "image_search"]
    );

    expect(res.grounding).toEqual({
      searchTypes: ["web_search", "image_search"],
      suggestionsLinks: ["https://example.com/a?x=1&y=2"],
      citations: [
        {
          url: "https://docs.example.com/butterfly",
          title: "Docs",
          imageUrl: "https://img.example.com/b.jpg",
        },
      ],
    });
  });

  it("TC-NB3-05: maps failed interaction safety refusal to 422 CONTENT_BLOCKED", () => {
    expect(() =>
      parseInteractionResult(
        {
          id: "int-fail",
          status: "failed",
          errors: [{ message: "Blocked by safety policy" }],
        },
        "create"
      )
    ).toThrow("safety filters");
  });

  it("TC-PARITY: labels multi_object_cutout and visual_markup_cutout outputs as Cutout 1..N with isBackground=false", () => {
    for (const preset of ["multi_object_cutout", "visual_markup_cutout"] as const) {
      const parsed = parseInteractionResult(
        {
          id: `int-${preset}`,
          status: "completed",
          steps: [
            {
              type: "model_output",
              content: [
                { type: "image", mime_type: "image/png", data: "CUT1" },
                { type: "image", mime_type: "image/png", data: "CUT2" },
              ],
            },
          ],
        },
        "layers",
        [],
        preset
      );
      expect(parsed.layers?.map((l) => ({ label: l.label, isBackground: l.isBackground }))).toEqual(
        [
          { label: "Cutout 1", isBackground: false },
          { label: "Cutout 2", isBackground: false },
        ]
      );
    }
  });
});
