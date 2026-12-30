import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import {
  isAllowedMarkdownImageUrl,
  isValidImageUrl,
  isValidUrl,
  sanitizeImageUrl,
  sanitizeUrl,
} from "./xssProtection";

function mutateSchemeCaseAndWhitespace(
  scheme: string,
  mask: number,
  padLeft: string,
  padRight: string
): string {
  const cased = scheme
    .split("")
    .map((ch, idx) => (((mask >> idx) & 1) === 1 ? ch.toUpperCase() : ch.toLowerCase()))
    .join("");
  return `${padLeft}${cased}${padRight}`;
}

const padArb = fc
  .array(fc.constantFrom(" ", "\t", "\n", "\r"), { maxLength: 3 })
  .map((p) => p.join(""));

const dangerousLinkArb = fc
  .record({
    scheme: fc.constantFrom(
      "javascript:",
      "java\tscript:",
      "java\nscript:",
      "vbscript:",
      "file:",
      "data:"
    ),
    mask: fc.nat({ max: 4096 }),
    padLeft: padArb,
    padRight: padArb,
    payload: fc.string({ unit: "binary", maxLength: 40 }),
  })
  .map(
    ({ scheme, mask, padLeft, padRight, payload }) =>
      `${mutateSchemeCaseAndWhitespace(scheme, mask, padLeft, padRight)}${payload}`
  );

const dangerousImageDataArb = fc
  .record({
    prefix: fc.constantFrom(
      "data:text/html",
      "data:image/svg+xml",
      "da\tta:text/html",
      "data:application/xhtml+xml"
    ),
    mask: fc.nat({ max: 65535 }),
    padLeft: padArb,
    padRight: padArb,
    tail: fc.string({ unit: "binary", maxLength: 40 }),
  })
  .map(
    ({ prefix, mask, padLeft, padRight, tail }) =>
      `${mutateSchemeCaseAndWhitespace(prefix, mask, padLeft, padRight)}${tail}`
  );

const validRasterDataArb = fc
  .record({
    mime: fc.constantFrom("png", "jpeg", "jpg", "webp", "gif", "avif"),
    body: fc.string({
      unit: fc.constantFrom(
        ..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=".split("")
      ),
      minLength: 4,
      maxLength: 64,
    }),
    padLeft: padArb,
    padRight: padArb,
  })
  .map(
    ({ mime, body, padLeft, padRight }) => `${padLeft}data:image/${mime};base64,${body}${padRight}`
  );

const validHttpUrlArb = fc
  .record({
    proto: fc.constantFrom("http://", "https://"),
    host: fc.constantFrom("example.com", "vikini.app", "sub.domain.org"),
    path: fc.string({
      unit: fc.constantFrom(..."abcdefghijklmnopqrstuvwxyz0123456789/-_".split("")),
      maxLength: 20,
    }),
  })
  .map(({ proto, host, path }) => `${proto}${host}/${path}`);

describe("xssProtection property invariants", () => {
  it("strictly rejects non-http/https schemes and preserves fallback in sanitizeUrl", async () => {
    await fc.assert(
      fc.property(dangerousLinkArb, (url) => {
        expect(isValidUrl(url)).toBe(false);
        expect(sanitizeUrl(url, "#safe")).toBe("#safe");
      }),
      { numRuns: 100 }
    );
  });

  it("D2-F03: rejects arbitrary external hosts and backslash-prefixed relative paths", async () => {
    const externalHostArb = fc
      .record({
        host: fc.constantFrom("attacker.example", "evil.org", "leak.test"),
        path: fc.string({
          unit: fc.constantFrom(..."abcdefghijklmnopqrstuvwxyz0123456789/".split("")),
          maxLength: 20,
        }),
      })
      .map(({ host, path }) => `https://${host}/${path}`);

    await fc.assert(
      fc.property(externalHostArb, (url) => {
        expect(isAllowedMarkdownImageUrl(url)).toBe(false);
        expect(isAllowedMarkdownImageUrl(url.replace("https://", "/\\"))).toBe(false);
      }),
      { numRuns: 100 }
    );
  });

  it("strictly rejects dangerous image schemes/data URIs and accepts valid raster base64 and http(s) URLs", async () => {
    await fc.assert(
      fc.property(
        fc.oneof(dangerousLinkArb, dangerousImageDataArb),
        validRasterDataArb,
        validHttpUrlArb,
        (badUrl, goodData, goodHttp) => {
          expect(isValidImageUrl(badUrl)).toBe(false);
          expect(sanitizeImageUrl(badUrl, "")).toBe("");

          expect(isValidImageUrl(goodData)).toBe(true);
          const sanitizedData = sanitizeImageUrl(goodData, "");
          expect(sanitizedData).toBe(goodData.trim());
          expect(isValidImageUrl(sanitizedData)).toBe(true);

          expect(isValidUrl(goodHttp)).toBe(true);
          expect(sanitizeUrl(goodHttp, "#")).toBe(goodHttp.trim());
          expect(isValidImageUrl(goodHttp)).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });
});
