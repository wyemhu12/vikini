// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import * as fc from "fast-check";

type EncryptionModule = typeof import("./encryption");

let encryptText: EncryptionModule["encryptText"];
let decryptText: EncryptionModule["decryptText"];

const GCM_FORMAT_RE = /^[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$/;

function flipHexChar(hex: string, index: number): string {
  const ch = hex[index];
  const flipped = ch === "0" ? "1" : "0";
  return hex.slice(0, index) + flipped + hex.slice(index + 1);
}

describe("encryption property invariants", () => {
  beforeAll(async () => {
    vi.stubEnv("DATA_ENCRYPTION_KEY", "a1b2c3d4".repeat(8));
    vi.resetModules();
    const mod = await import("./encryption");
    encryptText = mod.encryptText;
    decryptText = mod.decryptText;
  });

  afterAll(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("round-trips arbitrary non-empty UTF-8 scalar strings with unique IVs and strict GCM format", async () => {
    await fc.assert(
      fc.property(fc.string({ unit: "binary", minLength: 1, maxLength: 500 }), (plaintext) => {
        const c1 = encryptText(plaintext);
        const c2 = encryptText(plaintext);

        expect(GCM_FORMAT_RE.test(c1)).toBe(true);
        expect(GCM_FORMAT_RE.test(c2)).toBe(true);
        expect(c1).not.toBe(c2);
        expect(decryptText(c1)).toBe(plaintext);
        expect(decryptText(c2)).toBe(plaintext);
      }),
      { numRuns: 50 }
    );
  });

  it("rejects any 1-nibble tamper in iv, authTag, or ciphertext as well as truncated authTag", async () => {
    await fc.assert(
      fc.property(
        fc.string({ unit: "binary", minLength: 1, maxLength: 200 }),
        fc.nat({ max: 1000 }),
        fc.constantFrom("iv", "authTag", "ciphertext", "truncTag"),
        (plaintext, rawIdx, target) => {
          const encrypted = encryptText(plaintext);
          const [iv, authTag, ciphertext] = encrypted.split(":");

          let tampered: string;
          if (target === "iv") {
            tampered = `${flipHexChar(iv, rawIdx % iv.length)}:${authTag}:${ciphertext}`;
          } else if (target === "authTag") {
            tampered = `${iv}:${flipHexChar(authTag, rawIdx % authTag.length)}:${ciphertext}`;
          } else if (target === "ciphertext") {
            tampered = `${iv}:${authTag}:${flipHexChar(ciphertext, rawIdx % ciphertext.length)}`;
          } else {
            tampered = `${iv}:${authTag.slice(0, authTag.length - 2)}:${ciphertext}`;
          }

          expect(() => decryptText(tampered)).toThrow(/Failed to decrypt data/);
        }
      ),
      { numRuns: 50 }
    );
  });
});
