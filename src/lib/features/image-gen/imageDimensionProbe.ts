/**
 * Pure binary header parser for PNG, JPEG (including EXIF Orientation 5-8 swap),
 * WebP (VP8 / VP8L / VP8X), and GIF dimensions.
 */

export interface ProbedImageDimensions {
  width: number;
  height: number;
  mimeType: "image/png" | "image/jpeg" | "image/webp" | "image/gif";
  orientation: number;
}

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function hasPngSignature(buf: Buffer): boolean {
  if (buf.length < 24) return false;
  for (let i = 0; i < PNG_MAGIC.length; i++) {
    if (buf[i] !== PNG_MAGIC[i]) return false;
  }
  return buf.toString("ascii", 12, 16) === "IHDR";
}

function probePng(buf: Buffer): ProbedImageDimensions | null {
  if (!hasPngSignature(buf)) return null;
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  if (width <= 0 || height <= 0) return null;
  return { width, height, mimeType: "image/png", orientation: 1 };
}

function probeGif(buf: Buffer): ProbedImageDimensions | null {
  if (buf.length < 10) return null;
  const header = buf.toString("ascii", 0, 6);
  if (header !== "GIF87a" && header !== "GIF89a") return null;
  const width = buf.readUInt16LE(6);
  const height = buf.readUInt16LE(8);
  if (width <= 0 || height <= 0) return null;
  return { width, height, mimeType: "image/gif", orientation: 1 };
}

function probeWebp(buf: Buffer): ProbedImageDimensions | null {
  if (buf.length < 30) return null;
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") {
    return null;
  }
  const chunk = buf.toString("ascii", 12, 16);
  if (chunk === "VP8 " && buf.length >= 30) {
    if (buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) return null;
    const width = buf.readUInt16LE(26) & 0x3fff;
    const height = buf.readUInt16LE(28) & 0x3fff;
    return width > 0 && height > 0
      ? { width, height, mimeType: "image/webp", orientation: 1 }
      : null;
  }
  if (chunk === "VP8L" && buf.length >= 25) {
    if (buf[20] !== 0x2f) return null;
    const bits = buf.readUInt32LE(21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return { width, height, mimeType: "image/webp", orientation: 1 };
  }
  if (chunk === "VP8X" && buf.length >= 30) {
    const width = (buf[24] | (buf[25] << 8) | (buf[26] << 16)) + 1;
    const height = (buf[27] | (buf[28] << 8) | (buf[29] << 16)) + 1;
    return { width, height, mimeType: "image/webp", orientation: 1 };
  }
  return null;
}

function parseExifOrientation(segment: Buffer): number {
  if (segment.length < 14 || segment.toString("ascii", 0, 6) !== "Exif\0\0") {
    return 1;
  }
  const tiffStart = 6;
  const endian = segment.toString("ascii", tiffStart, tiffStart + 2);
  const isLe = endian === "II";
  if (!isLe && endian !== "MM") return 1;

  const readU16 = (offset: number): number =>
    isLe ? segment.readUInt16LE(offset) : segment.readUInt16BE(offset);
  const readU32 = (offset: number): number =>
    isLe ? segment.readUInt32LE(offset) : segment.readUInt32BE(offset);

  if (readU16(tiffStart + 2) !== 0x002a) return 1;
  const ifdOffset = readU32(tiffStart + 4);
  const ifdStart = tiffStart + ifdOffset;
  if (ifdStart + 2 > segment.length) return 1;

  const entryCount = readU16(ifdStart);
  for (let i = 0; i < entryCount; i++) {
    const entryOffset = ifdStart + 2 + i * 12;
    if (entryOffset + 12 > segment.length) break;
    const tag = readU16(entryOffset);
    if (tag === 0x0112) {
      const orientation = readU16(entryOffset + 8);
      return orientation >= 1 && orientation <= 8 ? orientation : 1;
    }
  }
  return 1;
}

function isJpegSofMarker(marker: number): boolean {
  return (
    (marker >= 0xc0 && marker <= 0xc3) ||
    (marker >= 0xc5 && marker <= 0xc7) ||
    (marker >= 0xc9 && marker <= 0xcb) ||
    (marker >= 0xcd && marker <= 0xcf)
  );
}

function probeJpeg(buf: Buffer): ProbedImageDimensions | null {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;
  let orientation = 1;
  let rawWidth = 0;
  let rawHeight = 0;

  while (offset + 3 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < buf.length && buf[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= buf.length) break;
    const marker = buf[offset];
    offset += 1;

    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    if (offset + 2 > buf.length) break;
    const segmentLen = buf.readUInt16BE(offset);
    if (segmentLen < 2 || offset + segmentLen > buf.length) break;

    if (marker === 0xe1 && segmentLen > 8) {
      const segment = buf.subarray(offset + 2, offset + segmentLen);
      if (segment.toString("ascii", 0, 6) === "Exif\0\0") {
        orientation = parseExifOrientation(segment);
      }
    } else if (isJpegSofMarker(marker) && segmentLen >= 7) {
      rawHeight = buf.readUInt16BE(offset + 3);
      rawWidth = buf.readUInt16BE(offset + 5);
      break;
    }

    offset += segmentLen;
  }

  if (rawWidth <= 0 || rawHeight <= 0) return null;
  const swapped = orientation >= 5 && orientation <= 8;
  return {
    width: swapped ? rawHeight : rawWidth,
    height: swapped ? rawWidth : rawHeight,
    mimeType: "image/jpeg",
    orientation,
  };
}

export function probeImageDimensions(buf: Buffer): ProbedImageDimensions | null {
  if (!Buffer.isBuffer(buf) || buf.length < 10) return null;
  return probePng(buf) ?? probeJpeg(buf) ?? probeWebp(buf) ?? probeGif(buf);
}

export function meetsMin2KFor8KUpscale(dims: ProbedImageDimensions): boolean {
  return Math.max(dims.width, dims.height) >= 2048;
}
