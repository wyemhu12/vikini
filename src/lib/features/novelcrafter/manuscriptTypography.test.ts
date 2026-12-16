// /lib/features/novelcrafter/manuscriptTypography.test.ts
import { describe, expect, it } from "vitest";
import {
  DEFAULT_MANUSCRIPT_TYPOGRAPHY,
  sanitizeManuscriptTypography,
} from "./manuscriptTypography";

describe("manuscriptTypography (TC-TYPO / TC-P3-09)", () => {
  it("TY-1: returns DEFAULT_MANUSCRIPT_TYPOGRAPHY for undefined, null, primitives, or arrays", () => {
    for (const invalid of [undefined, null, 42, "x", true, []]) {
      expect(sanitizeManuscriptTypography(invalid)).toEqual(DEFAULT_MANUSCRIPT_TYPOGRAPHY);
    }
  });

  it("TY-2 (Negative): falls back to default values for out-of-range enum or non-boolean fields", () => {
    const corrupted = {
      fontFamily: "comic",
      fontSize: "xxl",
      lineHeight: "tight",
      paragraphIndent: "yes",
      typewriterScroll: "yes",
      activeParagraphFocus: 1,
    };
    expect(sanitizeManuscriptTypography(corrupted)).toEqual(DEFAULT_MANUSCRIPT_TYPOGRAPHY);
  });

  it("TY-3 & TC-P3-09: preserves valid fields including typewriterScroll/activeParagraphFocus, upgrades v1 payloads, and strips unknown keys", () => {
    const legacyV1 = {
      fontFamily: "serif",
      fontSize: "lg",
      lineHeight: "normal",
      paragraphIndent: true,
    };
    expect(sanitizeManuscriptTypography(legacyV1)).toEqual({
      fontFamily: "serif",
      fontSize: "lg",
      lineHeight: "normal",
      paragraphIndent: true,
      typewriterScroll: false,
      activeParagraphFocus: false,
    });

    const raw = {
      fontFamily: "mono",
      fontSize: "xl",
      lineHeight: "relaxed",
      paragraphIndent: true,
      typewriterScroll: true,
      activeParagraphFocus: true,
      evil: "payload",
    };
    const sanitized = sanitizeManuscriptTypography(raw);
    expect(sanitized).toEqual({
      fontFamily: "mono",
      fontSize: "xl",
      lineHeight: "relaxed",
      paragraphIndent: true,
      typewriterScroll: true,
      activeParagraphFocus: true,
    });
    expect(Object.keys(sanitized).sort()).toEqual([
      "activeParagraphFocus",
      "fontFamily",
      "fontSize",
      "lineHeight",
      "paragraphIndent",
      "typewriterScroll",
    ]);
  });
});
