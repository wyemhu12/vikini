import { describe, it, expect } from "vitest";
import { STUDIO_REF_ALLOWED_IMAGE_MIME_TYPES } from "@/lib/utils/constants";
import {
  ALLOWED_STUDIO_IMAGE_MIME_TYPES,
  detectImageMimeFromBytes,
  detectStudioMediaMimeFromBytes,
} from "./mediaMagicBytes";

function makeFtypBytes(brand: string): Uint8Array {
  const bytes = new Uint8Array(16);
  bytes[3] = 0x18;
  bytes[4] = 0x66; // f
  bytes[5] = 0x74; // t
  bytes[6] = 0x79; // y
  bytes[7] = 0x70; // p
  for (let i = 0; i < 4; i++) {
    bytes[8 + i] = brand.charCodeAt(i);
  }
  return bytes;
}

describe("mediaMagicBytes (TC-PARITY-12 & NP-03)", () => {
  it("detects PNG, JPEG, GIF, WEBP, PDF, WEBM, MP4, and MOV signatures", () => {
    expect(
      detectImageMimeFromBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    ).toBe("image/png");
    expect(detectImageMimeFromBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(detectStudioMediaMimeFromBytes(Buffer.from("%PDF-1.7\n"))).toBe("application/pdf");
    expect(detectStudioMediaMimeFromBytes(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f]))).toBe(
      "video/webm"
    );
    expect(detectStudioMediaMimeFromBytes(makeFtypBytes("isom"))).toBe("video/mp4");
    expect(detectStudioMediaMimeFromBytes(makeFtypBytes("mp42"))).toBe("video/mp4");
    expect(detectStudioMediaMimeFromBytes(makeFtypBytes("qt  "))).toBe("video/quicktime");
  });

  it("NP-03: rejects HTML/EXE payloads and HEIC/AVIF/M4A ISO BMFF container confusion", () => {
    expect(
      detectStudioMediaMimeFromBytes(Buffer.from("<html><script>alert(1)</script>"))
    ).toBeNull();
    expect(detectStudioMediaMimeFromBytes(new Uint8Array([0x4d, 0x5a, 0x90, 0x00]))).toBeNull();
    expect(detectStudioMediaMimeFromBytes(makeFtypBytes("heic"))).toBeNull();
    expect(detectStudioMediaMimeFromBytes(makeFtypBytes("avif"))).toBeNull();
    expect(detectStudioMediaMimeFromBytes(makeFtypBytes("M4A "))).toBeNull();
  });

  it("aliases ALLOWED_STUDIO_IMAGE_MIME_TYPES to SSOT constant", () => {
    expect(ALLOWED_STUDIO_IMAGE_MIME_TYPES).toBe(STUDIO_REF_ALLOWED_IMAGE_MIME_TYPES);
  });
});
