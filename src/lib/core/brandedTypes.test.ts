import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { ValidationError } from "@/lib/utils/errors";
import {
  isCanonicalUserId,
  isEncryptedText,
  isGcmEncryptedText,
  isPositiveInt,
  isValidatedSafeUrl,
  parseCanonicalUserId,
  parseEncryptedText,
  parsePositiveInt,
  parseSafeUrl,
  safeParseCanonicalUserId,
  safeParseEncryptedText,
  safeParsePositiveInt,
  safeParseSafeUrl,
  type CanonicalUserId,
  type EncryptedText,
  type PositiveInt,
  type ValidatedSafeUrl,
} from "./brandedTypes";

function acceptUserId(id: CanonicalUserId): string {
  return id;
}

function acceptEncrypted(text: EncryptedText): string {
  return text;
}

function acceptSafeUrl(url: ValidatedSafeUrl): string {
  return url;
}

function acceptPositiveInt(n: PositiveInt): number {
  return n;
}

describe("brandedTypes (TC-BT-01..05)", () => {
  it("TC-BT-01: enforces nominal separation at compile time", () => {
    const rawStr = "alice@example.com";
    const rawNum = 3;

    // @ts-expect-error raw string is not assignable to CanonicalUserId
    acceptUserId(rawStr);
    // @ts-expect-error raw string is not assignable to EncryptedText
    acceptEncrypted(rawStr);
    // @ts-expect-error raw string is not assignable to ValidatedSafeUrl
    acceptSafeUrl(rawStr);
    // @ts-expect-error raw number is not assignable to PositiveInt
    acceptPositiveInt(rawNum);

    expect(acceptUserId(parseCanonicalUserId(rawStr))).toBe("alice@example.com");
    expect(acceptPositiveInt(parsePositiveInt(rawNum))).toBe(3);
  });

  it("TC-BT-02: canonicalizes valid user IDs, rejects empty/control chars, and guards strictly", async () => {
    expect(parseCanonicalUserId("  Alice@Example.COM  ")).toBe("alice@example.com");
    expect(isCanonicalUserId("alice@example.com")).toBe(true);
    expect(isCanonicalUserId("Alice@X.com")).toBe(false);
    expect(isCanonicalUserId(" alice@x.com ")).toBe(false);
    expect(isCanonicalUserId("")).toBe(false);
    expect(isCanonicalUserId("alice\nx.com")).toBe(false);
    expect(isCanonicalUserId("alice\u007fx.com")).toBe(false);
    expect(isCanonicalUserId(123)).toBe(false);

    for (const bad of ["", "   ", "a\nb", "a\tb", "a\u0000b", "a\u007fb", null, undefined, 42]) {
      expect(safeParseCanonicalUserId(bad).success).toBe(false);
      expect(() => parseCanonicalUserId(bad)).toThrow(ValidationError);
    }

    await fc.assert(
      fc.property(
        fc.string({ unit: "binary", minLength: 1, maxLength: 64 }).filter((s) => {
          const trimmed = s.trim();
          if (trimmed.length === 0) return false;
          for (let i = 0; i < trimmed.length; i++) {
            const c = trimmed.charCodeAt(i);
            if (c <= 0x1f || c === 0x7f) return false;
          }
          return true;
        }),
        (input) => {
          const parsed = parseCanonicalUserId(`  ${input.toUpperCase()}  `);
          expect(parsed).toBe(parsed.trim().toLowerCase());
          expect(parsed.length).toBeGreaterThanOrEqual(1);
          expect(isCanonicalUserId(parsed)).toBe(true);
          expect(parseCanonicalUserId(parsed)).toBe(parsed);
        }
      ),
      { numRuns: 50 }
    );
  });

  it("TC-BT-03: accepts valid GCM and legacy CBC hex ciphertexts and rejects malformed payloads", () => {
    const validGcm = `${"a".repeat(24)}:${"b".repeat(32)}:${"c".repeat(16)}`;
    const validGcmEmpty = `${"a".repeat(24)}:${"b".repeat(32)}:`;
    const validCbc = `${"d".repeat(32)}:${"e".repeat(16)}`;

    expect(isEncryptedText(validGcm)).toBe(true);
    expect(isGcmEncryptedText(validGcm)).toBe(true);
    expect(parseEncryptedText(validGcm)).toBe(validGcm);

    expect(isEncryptedText(validGcmEmpty)).toBe(true);
    expect(isGcmEncryptedText(validGcmEmpty)).toBe(true);

    expect(isEncryptedText(validCbc)).toBe(true);
    expect(isGcmEncryptedText(validCbc)).toBe(false);
    expect(parseEncryptedText(validCbc)).toBe(validCbc);

    for (const bad of [
      "",
      "hello",
      "a:b:c",
      `${"a".repeat(24)}:${"b".repeat(30)}:cc`,
      `${"a".repeat(24)}:${"b".repeat(32)}:c`,
      `${"d".repeat(32)}:`,
      `${"z".repeat(24)}:${"b".repeat(32)}:cc`,
      null,
      123,
    ]) {
      expect(isEncryptedText(bad)).toBe(false);
      expect(safeParseEncryptedText(bad).success).toBe(false);
      expect(() => parseEncryptedText(bad)).toThrow(ValidationError);
    }
  });

  it("TC-BT-04: validates protocol-safe http(s) URLs and guards strictly against untrimmed input", () => {
    expect(parseSafeUrl("  https://example.com/path?a=1  ")).toBe("https://example.com/path?a=1");
    expect(isValidatedSafeUrl("https://example.com")).toBe(true);
    expect(isValidatedSafeUrl("http://localhost:3000")).toBe(true);
    expect(isValidatedSafeUrl(" https://example.com ")).toBe(false);
    expect(isValidatedSafeUrl("https://example.com\n")).toBe(false);
    expect(isValidatedSafeUrl("javascript:alert(1)")).toBe(false);
    expect(isValidatedSafeUrl("data:text/html,<script>alert(1)</script>")).toBe(false);
    expect(isValidatedSafeUrl(null)).toBe(false);

    for (const bad of [
      "",
      "   ",
      "javascript:alert(1)",
      "vbscript:msgbox(1)",
      "data:text/html,<p>x</p>",
      "file:///etc/passwd",
      "https://example.com/\u0000bad",
      "https://example.com/\nbad",
    ]) {
      expect(safeParseSafeUrl(bad).success).toBe(false);
      expect(() => parseSafeUrl(bad)).toThrow(ValidationError);
    }
  });

  it("TC-BT-05: validates safe positive integers strictly", async () => {
    expect(parsePositiveInt(1)).toBe(1);
    expect(parsePositiveInt(Number.MAX_SAFE_INTEGER)).toBe(Number.MAX_SAFE_INTEGER);
    expect(isPositiveInt(1)).toBe(true);
    expect(isPositiveInt(Number.MAX_SAFE_INTEGER)).toBe(true);

    for (const bad of [
      0,
      -1,
      1.5,
      Number.NaN,
      Infinity,
      -Infinity,
      Number.MAX_SAFE_INTEGER + 1,
      "1",
      null,
      undefined,
    ]) {
      expect(isPositiveInt(bad)).toBe(false);
      expect(safeParsePositiveInt(bad).success).toBe(false);
      expect(() => parsePositiveInt(bad)).toThrow(ValidationError);
    }

    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 1_000_000 }), (n) => {
        expect(isPositiveInt(n)).toBe(true);
        expect(parsePositiveInt(n)).toBe(n);
      }),
      { numRuns: 50 }
    );
  });
});
