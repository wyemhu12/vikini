import { describe, it, expect } from "vitest";
import { MAX_SVG_READ_BYTES, sanitizeSvgMarkup } from "./svgSanitizer";

describe("svgSanitizer (TC-NB3-09, NP-04)", () => {
  it("strips nested script, foreignObject, SMIL animate/set, event handlers, entity javascript:, external <use>, and CSS @import/url()", () => {
    const malicious = `<?xml version="1.0"?>
<!DOCTYPE svg SYSTEM "http://evil.test/x.dtd">
<?xml-stylesheet href="https://evil.test/s.css"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" onload="alert(1)">
  <scr<script>ipt>alert("xss")</scr</script>ipt>
  <foreignObject width="100" height="100"><body xmlns="http://www.w3.org/1999/xhtml"><script>alert(2)</script></body></foreignObject>
  <iframe src="https://evil.test"></iframe>
  <animate onbegin="alert(3)" attributeName="x" from="0" to="10"/>
  <set attributeName="href" to="javascript:alert(4)"/>
  <animateTransform attributeName="transform" type="rotate" from="0" to="360"/>
  <use href="https://evil.test/sprite.svg#icon"/>
  <use xlink:href="#safe-shape"/>
  <a xlink:href="&#106;avascript&#58;alert(5)"><rect width="10" height="10"/></a>
  <image href="https://evil.test/track.png" width="10" height="10"/>
  <style>
    @import url(https://evil.test/evil.css);
    .leak { background: url(data:text/html,evil); fill: url(#grad1); }
  </style>
  <g id="layer-bg" inkscape:label="Background">
    <defs><linearGradient id="grad1"></linearGradient></defs>
    <rect id="safe-shape" width="100" height="100" onclick="alert(6)" style="fill: url(https://evil.test/a.png)"/>
  </g>
  <text id="title">PARIS JAZZ</text>
</svg>`;

    const result = sanitizeSvgMarkup(malicious);

    expect(result.sanitizedSvg).not.toMatch(/<script/i);
    expect(result.sanitizedSvg).not.toMatch(/<foreignObject/i);
    expect(result.sanitizedSvg).not.toMatch(/<iframe/i);
    expect(result.sanitizedSvg).not.toMatch(/<animate/i);
    expect(result.sanitizedSvg).not.toMatch(/<set\b/i);
    expect(result.sanitizedSvg).not.toMatch(/onload|onbegin|onclick/i);
    expect(result.sanitizedSvg).not.toMatch(/javascript:/i);
    expect(result.sanitizedSvg).not.toMatch(/evil\.test/i);
    expect(result.sanitizedSvg).not.toMatch(/@import/i);
    expect(result.sanitizedSvg).not.toMatch(/data:text\/html/i);

    // Keeps safe local references & layer structure
    expect(result.sanitizedSvg).toContain('xlink:href="#safe-shape"');
    expect(result.sanitizedSvg).toContain("url(#grad1)");
    expect(result.dataUri).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(result.layerTree).toEqual([
      { id: "layer-bg", label: "Background", tagName: "g", childCount: 3 },
      { id: "title", label: "PARIS JAZZ", tagName: "text", childCount: 0 },
    ]);
  });

  it("rejects inputs exceeding 5 MB or missing root <svg>", () => {
    const oversized = `<svg>${"a".repeat(MAX_SVG_READ_BYTES + 10)}</svg>`;
    expect(() => sanitizeSvgMarkup(oversized)).toThrow("5 MB");
    expect(() => sanitizeSvgMarkup("<div>not svg</div>")).toThrow("missing <svg>");
  });

  it("works in browser environments where global Buffer is undefined", () => {
    const origBuffer = globalThis.Buffer;
    Object.defineProperty(globalThis, "Buffer", { value: undefined, configurable: true });
    try {
      const res = sanitizeSvgMarkup('<svg viewBox="0 0 10 10"><text id="t">HÀ NỘI</text></svg>');
      expect(res.sizeBytes).toBeGreaterThan(10);
      expect(res.dataUri).toMatch(/^data:image\/svg\+xml;base64,/);
    } finally {
      Object.defineProperty(globalThis, "Buffer", { value: origBuffer, configurable: true });
    }
  });
});
