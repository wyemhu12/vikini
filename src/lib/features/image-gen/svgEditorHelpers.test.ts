import { describe, it, expect, vi } from "vitest";
import { applySvgEdits, extractEditableSvgNodes, triggerSvgBlobDownload } from "./svgEditorHelpers";

const SAMPLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
  <g id="layer-badge"><circle cx="100" cy="100" r="80"/></g>
  <text id="headline"><tspan x="100" y="90">OLD LINE 1</tspan><tspan x="100" y="120">OLD LINE 2</tspan></text>
</svg>`;

describe("svgEditorHelpers (TC-PARITY-03, TC-PARITY-04, NP-01)", () => {
  it("TC-PARITY-03: hides <g> layers, overrides multi-<tspan> <text> safely, and works without Buffer", () => {
    const nodes = extractEditableSvgNodes(SAMPLE_SVG);
    expect(nodes).toHaveLength(2);
    expect(nodes[0]).toMatchObject({ nodeKey: "g-0", tagName: "g", initialVisible: true });
    expect(nodes[1]).toMatchObject({
      nodeKey: "text-0",
      tagName: "text",
      initialText: "OLD LINE 1\nOLD LINE 2",
    });

    const origBuffer = globalThis.Buffer;
    Object.defineProperty(globalThis, "Buffer", { value: undefined, configurable: true });
    try {
      const edited = applySvgEdits(SAMPLE_SVG, {
        hiddenGroupKeys: new Set(["g-0"]),
        textOverrides: { "text-0": "HANOI 2026" },
      });

      expect(edited.parseError).toBeUndefined();
      expect(edited.dataUri).toMatch(/^data:image\/svg\+xml;base64,/);
      expect(edited.sanitizedSvg).toContain('display="none"');
      expect(edited.sanitizedSvg).toContain("HANOI 2026");
      expect(edited.sanitizedSvg).not.toContain("OLD LINE 1");
      expect(edited.sanitizedSvg).not.toContain("OLD LINE 2");
      expect(edited.sanitizedSvg).toContain('x="100"');
    } finally {
      Object.defineProperty(globalThis, "Buffer", { value: origBuffer, configurable: true });
    }
  });

  it("NP-01: escapes injected script payloads inside textOverrides and re-sanitizes raw SVG handlers", () => {
    const dirtyBaseSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
  <g id="layer-badge" onload="alert(9)"><circle cx="100" cy="100" r="80"/></g>
  <text id="headline"><tspan x="100" y="90">SAFE</tspan></text>
</svg>`;
    const edited = applySvgEdits(dirtyBaseSvg, {
      hiddenGroupKeys: new Set(),
      textOverrides: { "text-0": '<script>alert(1)</script><img onerror="alert(2)">' },
    });

    expect(edited.sanitizedSvg).not.toMatch(/<script/i);
    expect(edited.sanitizedSvg).not.toMatch(/<img/i);
    expect(edited.sanitizedSvg).not.toMatch(/onload=/i);
    expect(edited.sanitizedSvg).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(edited.sanitizedSvg).toContain("&lt;img onerror=");
  });

  it("TC-PARITY-04: returns parseError=true gracefully on malformed XML without throwing", () => {
    const malformed = "<svg><g></svg>";
    const res = applySvgEdits(malformed, {
      hiddenGroupKeys: new Set(["g-0"]),
      textOverrides: {},
    });
    expect(res.parseError).toBe(true);
    expect(res.dataUri).toMatch(/^data:image\/svg\+xml;base64,/);
  });

  it("delays URL.revokeObjectURL during Blob SVG download", () => {
    vi.useFakeTimers();
    const createSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test-svg");
    const revokeSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    triggerSvgBlobDownload("<svg></svg>", "out.svg");

    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1000);
    expect(revokeSpy).toHaveBeenCalledWith("blob:test-svg");

    vi.useRealTimers();
    createSpy.mockRestore();
    revokeSpy.mockRestore();
    clickSpy.mockRestore();
  });
});
