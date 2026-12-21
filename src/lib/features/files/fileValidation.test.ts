// src/lib/features/files/fileValidation.test.ts
import { describe, it, expect, vi } from "vitest";
import {
  BLOCKED_EXTENSIONS,
  BLOCKED_MIME_TYPES,
  GEMINI_NATIVE_MIME,
  getSafeExtension,
  normalizeMimeType,
  isGeminiNativeMime,
  sanitizeFilename,
  classifyFile,
  validateFile,
} from "./fileValidation";
import { ValidationError } from "@/lib/utils/errors";

vi.mock("@/lib/core/limits", () => ({
  checkFileSize: vi.fn().mockResolvedValue({ allowed: true }),
}));

describe("fileValidation", () => {
  describe("getSafeExtension", () => {
    it("returns clean ASCII extension", () => {
      expect(getSafeExtension("report.pdf")).toBe("pdf");
      expect(getSafeExtension("image.PNG")).toBe("png");
      expect(getSafeExtension("archive.tar.gz")).toBe("gz");
    });

    it("sanitizes dangerous or unicode characters", () => {
      expect(getSafeExtension("báo_cáo.đocx")).toBe("ocx");
      expect(getSafeExtension("weird.p#d%f")).toBe("pdf");
    });

    it("returns 'bin' fallback when extension is missing or empty", () => {
      expect(getSafeExtension("no_extension")).toBe("bin");
      expect(getSafeExtension(".")).toBe("bin");
      expect(getSafeExtension("")).toBe("bin");
    });
  });

  describe("isGeminiNativeMime", () => {
    it("accepts supported image types", () => {
      expect(isGeminiNativeMime("image/png")).toBe(true);
      expect(isGeminiNativeMime("image/jpeg")).toBe(true);
      expect(isGeminiNativeMime("image/webp")).toBe(true);
      expect(isGeminiNativeMime("image/gif")).toBe(true);
    });

    it("accepts supported audio/video types", () => {
      expect(isGeminiNativeMime("audio/mpeg")).toBe(true);
      expect(isGeminiNativeMime("audio/mp4")).toBe(true);
      expect(isGeminiNativeMime("video/mp4")).toBe(true);
      expect(isGeminiNativeMime("video/quicktime")).toBe(true);
      expect(isGeminiNativeMime("video/webm")).toBe(true);
    });

    it("accepts PDF and plain text", () => {
      expect(isGeminiNativeMime("application/pdf")).toBe(true);
      expect(isGeminiNativeMime("text/plain")).toBe(true);
    });

    it("REJECTS non-native documents and archives (DOCX, XLSX, ZIP, etc.)", () => {
      expect(
        isGeminiNativeMime(
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        )
      ).toBe(false);
      expect(
        isGeminiNativeMime("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
      ).toBe(false);
      expect(isGeminiNativeMime("application/zip")).toBe(false);
      expect(isGeminiNativeMime("application/x-yaml")).toBe(false);
      expect(isGeminiNativeMime("application/json")).toBe(false);
    });

    it("returns false for null or undefined", () => {
      expect(isGeminiNativeMime(null)).toBe(false);
      expect(isGeminiNativeMime(undefined)).toBe(false);
    });
  });

  describe("normalizeMimeType", () => {
    it("maps audio and video extensions accurately", () => {
      expect(normalizeMimeType("mp3", "")).toBe("audio/mpeg");
      expect(normalizeMimeType("mov", "")).toBe("video/quicktime");
      expect(normalizeMimeType("m4a", "")).toBe("audio/mp4");
      expect(normalizeMimeType("avi", "")).toBe("video/x-msvideo");
      expect(normalizeMimeType("mkv", "")).toBe("video/x-matroska");
    });
  });

  describe("sanitizeFilename", () => {
    it("sanitizes path traversal and control characters", () => {
      expect(sanitizeFilename("../../etc/passwd")).toBe(".._.._etc_passwd");
      expect(sanitizeFilename("file\x00\x1fname.txt")).toBe("filename.txt");
    });

    it("clamps length to 200 chars", () => {
      const long = "a".repeat(300);
      expect(sanitizeFilename(long).length).toBe(200);
    });
  });

  describe("classifyFile", () => {
    it("classifies kinds accurately", () => {
      expect(classifyFile("png", "image/png")).toBe("image");
      expect(classifyFile("mp4", "video/mp4")).toBe("video");
      expect(classifyFile("mp3", "audio/mpeg")).toBe("audio");
      expect(classifyFile("pdf", "application/pdf")).toBe("document");
      expect(
        classifyFile(
          "docx",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        )
      ).toBe("document");
      expect(classifyFile("zip", "application/zip")).toBe("archive");
      expect(classifyFile("ts", "text/typescript")).toBe("text");
    });
  });

  describe("Prototype-safe MIME lookup & ValidationError guards (TC-W1-06)", () => {
    it("does not return Object.prototype properties from normalizeMimeType", () => {
      expect(normalizeMimeType("toString", "")).toBe("text/plain");
      expect(normalizeMimeType("constructor", "")).toBe("text/plain");
      expect(normalizeMimeType("__proto__", "")).toBe("text/plain");
    });

    it("throws ValidationError (400) for blocked extensions like .exe", async () => {
      const exeFile = new File(["MZ"], "malware.exe", { type: "application/octet-stream" });
      await expect(validateFile(exeFile, "malware.exe", "user@example.com")).rejects.toBeInstanceOf(
        ValidationError
      );
    });

    it("validates image magic bytes via slice(0, 16) and throws ValidationError on mismatch", async () => {
      const fakePng = new File(["not-a-real-png-header"], "spoof.png", { type: "image/png" });
      const sliceSpy = vi.spyOn(fakePng, "slice");

      await expect(validateFile(fakePng, "spoof.png", "user@example.com")).rejects.toBeInstanceOf(
        ValidationError
      );
      expect(sliceSpy).toHaveBeenCalledWith(0, 16);
    });

    it("TC-A3-06 / NP-05: infers image MIME from ext for valid GIF/PNG/WEBP when browser MIME is empty and rejects spoofed GIF HTML payload", async () => {
      const gifHeader = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0]);
      const validGif = new File([gifHeader], "anim.gif", { type: "" });
      const res = await validateFile(validGif, "anim.gif", "user@example.com");
      expect(res.mime).toBe("image/gif");

      expect(normalizeMimeType("png", "application/octet-stream")).toBe("image/png");
      expect(normalizeMimeType("webp", "")).toBe("image/webp");

      const spoofGif = new File(["<html>bad</html>"], "evil.gif", { type: "" });
      await expect(validateFile(spoofGif, "evil.gif", "user@example.com")).rejects.toBeInstanceOf(
        ValidationError
      );
    });
  });

  it("exposes BLOCKED_EXTENSIONS, BLOCKED_MIME_TYPES, and GEMINI_NATIVE_MIME as ReadonlySet<string>", () => {
    expect(BLOCKED_EXTENSIONS.has("exe")).toBe(true);
    expect(BLOCKED_MIME_TYPES.has("application/x-msdownload")).toBe(true);
    expect(GEMINI_NATIVE_MIME.has("application/pdf")).toBe(true);

    // Compile-time immutability probe — NEVER invoked at runtime so live Set singletons stay untouched
    const _assertReadonly = () => {
      // @ts-expect-error ReadonlySet<string> must forbid .add() at compile time
      BLOCKED_EXTENSIONS.add("test");
      // @ts-expect-error ReadonlySet<string> must forbid .delete() at compile time
      BLOCKED_MIME_TYPES.delete("application/x-msdownload");
      // @ts-expect-error ReadonlySet<string> must forbid .clear() at compile time
      GEMINI_NATIVE_MIME.clear();
    };
    expect(typeof _assertReadonly).toBe("function");
  });
});
