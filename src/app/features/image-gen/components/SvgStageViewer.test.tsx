import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { SvgStageViewer } from "./SvgStageViewer";

const SAMPLE_SVG = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100">',
  '<g id="bg-layer"><rect width="200" height="100" fill="#111111" /></g>',
  '<text id="headline" x="20" y="50">Hello World</text>',
  "</svg>",
].join("");

const BASE_LABELS = {
  previewRaster: "Raster",
  previewVector: "Vector",
  downloadSvg: "Download SVG",
  layersTitle: "SVG Layers",
  loadingSvg: "Loading SVG...",
  loadFailed: "Load failed",
  noLayerNodes: "No layers",
};

function decodeBase64DataUrl(dataUrl: string): string {
  const b64 = dataUrl.replace("data:image/svg+xml;base64,", "");
  return Buffer.from(b64, "base64").toString("utf8");
}

describe("SvgStageViewer", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          data: {
            sanitizedSvg: SAMPLE_SVG,
            layerTree: [
              { index: 0, tagName: "g", id: "bg-layer", label: "bg-layer" },
              { index: 1, tagName: "text", id: "headline", label: "Hello World" },
            ],
            downloadUrl: "https://cdn.example.com/original.svg",
          },
        }),
      }))
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("TC-PARITY-05: toggles <g> visibility, edits <text>, switches to vector data URL, and downloads sanitized Blob", async () => {
    const createObjectUrlSpy = vi.fn(() => "blob:mock-svg-url");
    const revokeObjectUrlSpy = vi.fn();
    Object.defineProperty(URL, "createObjectURL", {
      value: createObjectUrlSpy,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      value: revokeObjectUrlSpy,
      configurable: true,
      writable: true,
    });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    render(
      <SvgStageViewer
        messageId="msg-svg-1"
        previewImageUrl="https://cdn.example.com/preview.png"
        svgAsset={{
          storagePath: "user/conv/svg.svg",
          downloadUrl: "https://cdn.example.com/original.svg",
          sizeBytes: 128,
          layerCount: 2,
        }}
        alt="SVG Artwork"
        labels={BASE_LABELS}
      />
    );

    const toggleBtn = await screen.findByRole("button", { name: /Hide: bg-layer/i });
    fireEvent.click(toggleBtn);

    const textInput = screen.getByLabelText(/Hello World text/i);
    fireEvent.change(textInput, { target: { value: "Vikini Studio" } });

    await waitFor(() => {
      const img = screen.getByRole("img", { name: "SVG Artwork" }) as HTMLImageElement;
      expect(img.getAttribute("src")).toMatch(/^data:image\/svg\+xml;base64,/);
      const decoded = decodeBase64DataUrl(img.getAttribute("src") ?? "");
      expect(decoded).toContain('display="none"');
      expect(decoded).toContain("Vikini Studio");
    });

    fireEvent.click(screen.getByRole("button", { name: "Download SVG" }));
    expect(createObjectUrlSpy).toHaveBeenCalledOnce();
    expect(clickSpy).toHaveBeenCalledOnce();

    // Reset restores clean SVG and clears edited badge
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    await waitFor(() => {
      const img = screen.getByRole("img", { name: "SVG Artwork" }) as HTMLImageElement;
      const decoded = decodeBase64DataUrl(img.getAttribute("src") ?? "");
      expect(decoded).not.toContain('display="none"');
      expect(decoded).toContain("Hello World");
    });
  });

  it("NP-02: strips <script> or onerror injection during live <text> editing via sanitizer", async () => {
    render(
      <SvgStageViewer
        messageId="msg-svg-2"
        svgAsset={{
          storagePath: "user/conv/svg2.svg",
          downloadUrl: "https://cdn.example.com/original2.svg",
          sizeBytes: 128,
          layerCount: 2,
        }}
        alt="XSS SVG"
        labels={BASE_LABELS}
      />
    );

    const textInput = await screen.findByLabelText(/Hello World text/i);
    fireEvent.change(textInput, {
      target: { value: '<script>alert(1)</script><img onerror="x">' },
    });

    await waitFor(() => {
      const img = screen.getByRole("img", { name: "XSS SVG" }) as HTMLImageElement;
      const decoded = decodeBase64DataUrl(img.getAttribute("src") ?? "");
      expect(decoded.toLowerCase()).not.toContain("<script");
      expect(decoded.toLowerCase()).not.toContain("<img");
      expect(decoded).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    });
  });
});
