import { describe, it, expect } from "vitest";
import { meetsMin2KFor8KUpscale, probeImageDimensions } from "./imageDimensionProbe";

function makePngBuffer(width: number, height: number): Buffer {
  const buf = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write("IHDR", 12, "ascii");
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

function makeGifBuffer(width: number, height: number): Buffer {
  const buf = Buffer.alloc(10);
  buf.write("GIF89a", 0, "ascii");
  buf.writeUInt16LE(width, 6);
  buf.writeUInt16LE(height, 8);
  return buf;
}

function makeWebpVp8xBuffer(width: number, height: number): Buffer {
  const buf = Buffer.alloc(30);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(22, 4);
  buf.write("WEBP", 8, "ascii");
  buf.write("VP8X", 12, "ascii");
  buf.writeUInt32LE(10, 16);
  const w = width - 1;
  const h = height - 1;
  buf[24] = w & 0xff;
  buf[25] = (w >> 8) & 0xff;
  buf[26] = (w >> 16) & 0xff;
  buf[27] = h & 0xff;
  buf[28] = (h >> 8) & 0xff;
  buf[29] = (h >> 16) & 0xff;
  return buf;
}

function makeJpegWithExif(width: number, height: number, orientation: number): Buffer {
  // Build APP1 Exif segment (Little Endian TIFF with 1 IFD0 entry for Orientation 0x0112)
  const exifData = Buffer.alloc(28);
  exifData.write("Exif\0\0", 0, "ascii");
  exifData.write("II", 6, "ascii");
  exifData.writeUInt16LE(0x002a, 8);
  exifData.writeUInt32LE(8, 10); // IFD0 starts at tiff+8 = byte 14
  exifData.writeUInt16LE(1, 14); // 1 entry
  exifData.writeUInt16LE(0x0112, 16); // Orientation tag
  exifData.writeUInt16LE(3, 18); // SHORT
  exifData.writeUInt32LE(1, 20);
  exifData.writeUInt16LE(orientation, 24);

  const app1Header = Buffer.alloc(4);
  app1Header[0] = 0xff;
  app1Header[1] = 0xe1;
  app1Header.writeUInt16BE(exifData.length + 2, 2);

  const sof0 = Buffer.alloc(9);
  sof0[0] = 0xff;
  sof0[1] = 0xc0;
  sof0.writeUInt16BE(7, 2);
  sof0[4] = 8;
  sof0.writeUInt16BE(height, 5);
  sof0.writeUInt16BE(width, 7);

  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    app1Header,
    exifData,
    sof0,
    Buffer.from([0xff, 0xd9]),
  ]);
}

describe("imageDimensionProbe", () => {
  it("probes PNG dimensions accurately and validates 2K threshold for 8K upscale", () => {
    const small = probeImageDimensions(makePngBuffer(1024, 1024));
    expect(small).toEqual({ width: 1024, height: 1024, mimeType: "image/png", orientation: 1 });
    expect(meetsMin2KFor8KUpscale(small!)).toBe(false);

    const twoK = probeImageDimensions(makePngBuffer(2048, 1152));
    expect(twoK).toEqual({ width: 2048, height: 1152, mimeType: "image/png", orientation: 1 });
    expect(meetsMin2KFor8KUpscale(twoK!)).toBe(true);
  });

  it("probes GIF and WebP VP8X dimensions", () => {
    expect(probeImageDimensions(makeGifBuffer(800, 600))).toEqual({
      width: 800,
      height: 600,
      mimeType: "image/gif",
      orientation: 1,
    });
    expect(probeImageDimensions(makeWebpVp8xBuffer(1920, 1080))).toEqual({
      width: 1920,
      height: 1080,
      mimeType: "image/webp",
      orientation: 1,
    });
  });

  it("swaps JPEG width/height when EXIF orientation is 6 or 8 (portrait phone photos)", () => {
    const normal = probeImageDimensions(makeJpegWithExif(4032, 3024, 1));
    expect(normal).toEqual({ width: 4032, height: 3024, mimeType: "image/jpeg", orientation: 1 });

    const rotated6 = probeImageDimensions(makeJpegWithExif(4032, 3024, 6));
    expect(rotated6).toEqual({ width: 3024, height: 4032, mimeType: "image/jpeg", orientation: 6 });

    const rotated8 = probeImageDimensions(makeJpegWithExif(2000, 1000, 8));
    expect(rotated8).toEqual({ width: 1000, height: 2000, mimeType: "image/jpeg", orientation: 8 });
  });

  it("returns null for empty, invalid, or truncated buffers", () => {
    expect(probeImageDimensions(Buffer.alloc(0))).toBeNull();
    expect(probeImageDimensions(Buffer.from("not-an-image"))).toBeNull();
    expect(probeImageDimensions(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBeNull();
  });

  it("TC-A3-07: preserves EXIF APP1 orientation=6 when followed by XMP APP1 segment", () => {
    const withExif = makeJpegWithExif(3000, 4000, 6);
    // Insert an XMP APP1 segment right before the SOF0 + EOI (last 11 bytes)
    const xmpPayload = Buffer.from("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>", "ascii");
    const xmpHeader = Buffer.alloc(4);
    xmpHeader[0] = 0xff;
    xmpHeader[1] = 0xe1;
    xmpHeader.writeUInt16BE(xmpPayload.length + 2, 2);

    const head = withExif.subarray(0, withExif.length - 11);
    const tail = withExif.subarray(withExif.length - 11);
    const jpegWithExifThenXmp = Buffer.concat([head, xmpHeader, xmpPayload, tail]);

    const probed = probeImageDimensions(jpegWithExifThenXmp);
    expect(probed).toEqual({
      width: 4000,
      height: 3000,
      mimeType: "image/jpeg",
      orientation: 6,
    });
  });
});
