import { describe, expect, it } from "vitest";
import { normalizeZipEntryPath, validateZipArchiveSafety } from "./zipSafety";

interface SyntheticEntry {
  name: string;
  compressedSize: number;
  uncompressedSize: number;
}

function buildSyntheticZip(entries: SyntheticEntry[], options?: { declaredEntries?: number }) {
  const encoder = new TextEncoder();
  const cdChunks: Uint8Array[] = [];

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const cd = new Uint8Array(46 + nameBytes.length);
    const view = new DataView(cd.buffer);
    view.setUint32(0, 0x02014b50, true); // Central directory signature
    view.setUint32(20, entry.compressedSize, true);
    view.setUint32(24, entry.uncompressedSize, true);
    view.setUint16(28, nameBytes.length, true);
    view.setUint16(30, 0, true);
    view.setUint16(32, 0, true);
    cd.set(nameBytes, 46);
    cdChunks.push(cd);
  }

  const cdSize = cdChunks.reduce((sum, c) => sum + c.length, 0);
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true); // EOCD signature
  const count = options?.declaredEntries ?? entries.length;
  eocdView.setUint16(10, count, true);
  eocdView.setUint32(12, cdSize, true);
  eocdView.setUint32(16, 0, true);

  const out = new Uint8Array(cdSize + eocd.length);
  let cursor = 0;
  for (const c of cdChunks) {
    out.set(c, cursor);
    cursor += c.length;
  }
  out.set(eocd, cursor);
  return out;
}

describe("zipSafety (D7-F05)", () => {
  it("normalizes POSIX and backslash entry paths matching JSZip utils.resolve", () => {
    expect(normalizeZipEntryPath("word/document.xml")).toBe("word/document.xml");
    expect(normalizeZipEntryPath("./word//document.xml")).toBe("word/document.xml");
    expect(normalizeZipEntryPath("a/../word\\document.xml")).toBe("word/document.xml");
    expect(normalizeZipEntryPath("/word/document.xml")).toBe("word/document.xml");
  });

  it("accepts a valid archive within generous thresholds and rejects oversize archives, ratio bombs, and ZIP64", () => {
    const okZip = buildSyntheticZip([
      { name: "word/document.xml", compressedSize: 1_000_000, uncompressedSize: 20_000_000 },
    ]);
    expect(
      validateZipArchiveSafety(okZip, {
        maxEntries: 2_500,
        maxUncompressedBytes: 150 * 1024 * 1024,
        maxCompressionRatio: 200,
        maxEntryUncompressedBytes: { "word/document.xml": 64 * 1024 * 1024 },
      })
    ).toEqual({ safe: true, entryCount: 1, totalUncompressedBytes: 20_000_000 });

    const tooBig = buildSyntheticZip([
      {
        name: "word/media/img.png",
        compressedSize: 10_000_000,
        uncompressedSize: 160 * 1024 * 1024,
      },
    ]);
    expect(
      validateZipArchiveSafety(tooBig, { maxUncompressedBytes: 150 * 1024 * 1024 })
    ).toMatchObject({ safe: false });

    const ratioBomb = buildSyntheticZip([
      { name: "word/document.xml", compressedSize: 5_000, uncompressedSize: 2_000_000 },
    ]);
    expect(validateZipArchiveSafety(ratioBomb, { maxCompressionRatio: 200 })).toMatchObject({
      safe: false,
    });

    const zip64 = buildSyntheticZip([
      { name: "word/document.xml", compressedSize: 100, uncompressedSize: 0xffffffff },
    ]);
    expect(validateZipArchiveSafety(zip64)).toMatchObject({ safe: false });
  });

  it("enforces per-entry limit across normalized aliases and ignores prototype keys safely", () => {
    for (const alias of [
      "word/document.xml",
      "./word/document.xml",
      "word//document.xml",
      "x/../word/document.xml",
    ]) {
      const zip = buildSyntheticZip([
        { name: alias, compressedSize: 1_000_000, uncompressedSize: 65 * 1024 * 1024 },
      ]);
      expect(
        validateZipArchiveSafety(zip, {
          maxUncompressedBytes: 150 * 1024 * 1024,
          maxEntryUncompressedBytes: { "word/document.xml": 64 * 1024 * 1024 },
        })
      ).toMatchObject({ safe: false });
    }

    const protoZip = buildSyntheticZip([
      { name: "__proto__", compressedSize: 10, uncompressedSize: 100 },
      { name: "constructor", compressedSize: 10, uncompressedSize: 100 },
    ]);
    expect(
      validateZipArchiveSafety(protoZip, {
        maxEntryUncompressedBytes: { "word/document.xml": 64 * 1024 * 1024 },
      })
    ).toEqual({ safe: true, entryCount: 2, totalUncompressedBytes: 200 });
  });

  it("rejects truncated archives, missing EOCD, and zero-compressed-size entries", () => {
    expect(validateZipArchiveSafety(new Uint8Array([1, 2, 3]))).toMatchObject({ safe: false });
    expect(validateZipArchiveSafety(new Uint8Array(30))).toMatchObject({ safe: false });

    const zeroCompressed = buildSyntheticZip([
      { name: "a.xml", compressedSize: 0, uncompressedSize: 100 },
    ]);
    expect(validateZipArchiveSafety(zeroCompressed)).toMatchObject({ safe: false });
  });
});
