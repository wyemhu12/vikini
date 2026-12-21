import { STUDIO_REF_ALLOWED_IMAGE_MIME_TYPES } from "@/lib/utils/constants";

export const ALLOWED_STUDIO_IMAGE_MIME_TYPES = STUDIO_REF_ALLOWED_IMAGE_MIME_TYPES;

export const ALLOWED_STUDIO_VIDEO_MIME_TYPES = [
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/mov",
] as const;

export const ALLOWED_STUDIO_DOCUMENT_MIME_TYPES = ["application/pdf"] as const;

export type AllowedStudioImageMime = (typeof ALLOWED_STUDIO_IMAGE_MIME_TYPES)[number];
export type AllowedStudioVideoMime = (typeof ALLOWED_STUDIO_VIDEO_MIME_TYPES)[number];
export type AllowedStudioDocumentMime = (typeof ALLOWED_STUDIO_DOCUMENT_MIME_TYPES)[number];
export type AllowedStudioMediaMime =
  | AllowedStudioImageMime
  | AllowedStudioVideoMime
  | AllowedStudioDocumentMime;

// Strict ISO BMFF major-brand allowlist so HEIC/AVIF/M4A containers are rejected
const MP4_FTYP_BRANDS = new Set([
  "isom",
  "iso2",
  "mp41",
  "mp42",
  "avc1",
  "M4V ",
  "MSNV",
  "dash",
  "mp71",
]);
const MOV_FTYP_BRANDS = new Set(["qt  "]);

function readFourCharCode(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3]
  );
}

/**
 * Detects supported image MIME type by inspecting magic byte signatures.
 * Returns null for unrecognized or spoofed content (HTML, SVG, EXE, etc.).
 */
export function detectImageMimeFromBytes(bytes: Uint8Array): AllowedStudioImageMime | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return "image/gif";
  }

  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }

  return null;
}

/**
 * Inspects binary magic bytes for Image, PDF, or Video (WebM EBML / allowlisted ISO BMFF ftyp).
 * Returns canonical MIME type or null when unrecognized or container-confused (e.g. HEIC/AVIF/M4A).
 */
export function detectStudioMediaMimeFromBytes(bytes: Uint8Array): AllowedStudioMediaMime | null {
  const imgMime = detectImageMimeFromBytes(bytes);
  if (imgMime) {
    return imgMime;
  }

  // PDF: "%PDF-" (25 50 44 46 2D)
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return "application/pdf";
  }

  // WebM / Matroska EBML header (1A 45 DF A3)
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    return "video/webm";
  }

  // ISO Base Media File Format: box size + "ftyp" + 4-byte major brand at offsets 4..11
  if (
    bytes.length >= 12 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    const majorBrand = readFourCharCode(bytes, 8);
    if (MP4_FTYP_BRANDS.has(majorBrand)) {
      return "video/mp4";
    }
    if (MOV_FTYP_BRANDS.has(majorBrand)) {
      return "video/quicktime";
    }
  }

  return null;
}
