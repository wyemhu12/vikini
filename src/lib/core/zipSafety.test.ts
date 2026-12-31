import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { normalizeZipEntryPath, validateZipArchiveSafety } from "./zipSafety";

interface SyntheticEntry {
  name: string;
  compressedSize: number;
  uncompressedSize: number;
  extra?: Uint8Array;
  overrideExtraLen?: number;
  diskNumberStart?: number;
  localHeaderOffset?: number;
}

interface SyntheticZipOptions {
  diskNumber?: number;
  diskWithCdStart?: number;
  entriesOnDisk?: number;
  declaredEntries?: number;
  cdSize?: number;
  cdOffset?: number;
  prefixBytes?: Uint8Array;
  trailingBytes?: Uint8Array;
}

function buildSyntheticZip(entries: SyntheticEntry[], options?: SyntheticZipOptions) {
  const encoder = new TextEncoder();
  const cdChunks: Uint8Array[] = [];

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const extraBytes = entry.extra ?? new Uint8Array(0);
    const cd = new Uint8Array(46 + nameBytes.length + extraBytes.length);
    const view = new DataView(cd.buffer);
    view.setUint32(0, 0x02014b50, true); // Central directory signature
    view.setUint32(20, entry.compressedSize, true);
    view.setUint32(24, entry.uncompressedSize, true);
    view.setUint16(28, nameBytes.length, true);
    view.setUint16(30, entry.overrideExtraLen ?? extraBytes.length, true);
    view.setUint16(32, 0, true);
    view.setUint16(34, entry.diskNumberStart ?? 0, true);
    view.setUint32(42, entry.localHeaderOffset ?? 0, true);
    cd.set(nameBytes, 46);
    if (extraBytes.length > 0) {
      cd.set(extraBytes, 46 + nameBytes.length);
    }
    cdChunks.push(cd);
  }

  const prefix = options?.prefixBytes ?? new Uint8Array(0);
  const trailing = options?.trailingBytes ?? new Uint8Array(0);
  const cdSize = cdChunks.reduce((sum, c) => sum + c.length, 0);
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true); // EOCD signature
  const count = options?.declaredEntries ?? entries.length;
  eocdView.setUint16(4, options?.diskNumber ?? 0, true);
  eocdView.setUint16(6, options?.diskWithCdStart ?? 0, true);
  eocdView.setUint16(8, options?.entriesOnDisk ?? count, true);
  eocdView.setUint16(10, count, true);
  eocdView.setUint32(12, options?.cdSize ?? cdSize, true);
  eocdView.setUint32(16, options?.cdOffset ?? prefix.length, true);

  const out = new Uint8Array(prefix.length + cdSize + eocd.length + trailing.length);
  let cursor = 0;
  if (prefix.length > 0) {
    out.set(prefix, cursor);
    cursor += prefix.length;
  }
  for (const c of cdChunks) {
    out.set(c, cursor);
    cursor += c.length;
  }
  out.set(eocd, cursor);
  cursor += eocd.length;
  if (trailing.length > 0) {
    out.set(trailing, cursor);
  }
  return out;
}

function buildFullLocalAndCdZip(params: {
  lfhName: string;
  cdName: string;
  compressedSize: number;
  uncompressedSize: number;
  lfhExtra?: Uint8Array;
  cdExtra?: Uint8Array;
}): Uint8Array {
  const encoder = new TextEncoder();
  const lfhNameBytes = encoder.encode(params.lfhName);
  const lfhExtra = params.lfhExtra ?? new Uint8Array(0);
  const cdExtra = params.cdExtra ?? new Uint8Array(0);
  const payload = new Uint8Array(params.compressedSize);

  const lfh = new Uint8Array(30 + lfhNameBytes.length + lfhExtra.length + payload.length);
  const lfhView = new DataView(lfh.buffer);
  lfhView.setUint32(0, 0x04034b50, true);
  lfhView.setUint32(18, params.compressedSize, true);
  lfhView.setUint32(22, params.uncompressedSize, true);
  lfhView.setUint16(26, lfhNameBytes.length, true);
  lfhView.setUint16(28, lfhExtra.length, true);
  lfh.set(lfhNameBytes, 30);
  lfh.set(lfhExtra, 30 + lfhNameBytes.length);
  lfh.set(payload, 30 + lfhNameBytes.length + lfhExtra.length);

  return buildSyntheticZip(
    [
      {
        name: params.cdName,
        compressedSize: params.compressedSize,
        uncompressedSize: params.uncompressedSize,
        extra: cdExtra,
        localHeaderOffset: 0,
      },
    ],
    { prefixBytes: lfh, cdOffset: lfh.length }
  );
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

  it("TC-QA-M1-01: closes JSZip parser differential (polyglot shift, 6 ZIP64 sentinels, RangeError, LFH & 0x7075 spoofing) while allowing streaming LFH padding", async () => {
    // 1. Polyglot prefix-shift (cdOffset + cdSize < eocdOffset -> extraBytes > 0 -> JSZip reader.zero shift)
    const polyglot = buildSyntheticZip(
      [{ name: "benign.txt", compressedSize: 10, uncompressedSize: 10 }],
      { prefixBytes: new Uint8Array(16), cdOffset: 0 }
    );
    expect(validateZipArchiveSafety(polyglot)).toMatchObject({ safe: false });

    // 2. All 6 EOCD ZIP64 sentinels & multi-disk / mismatched entry counts
    const baseEntry = [{ name: "a.txt", compressedSize: 10, uncompressedSize: 10 }];
    expect(
      validateZipArchiveSafety(buildSyntheticZip(baseEntry, { diskNumber: 0xffff }))
    ).toMatchObject({ safe: false });
    expect(
      validateZipArchiveSafety(buildSyntheticZip(baseEntry, { diskWithCdStart: 0xffff }))
    ).toMatchObject({ safe: false });
    expect(
      validateZipArchiveSafety(buildSyntheticZip(baseEntry, { entriesOnDisk: 0xffff }))
    ).toMatchObject({ safe: false });
    expect(
      validateZipArchiveSafety(buildSyntheticZip(baseEntry, { declaredEntries: 0xffff }))
    ).toMatchObject({ safe: false });
    expect(
      validateZipArchiveSafety(buildSyntheticZip(baseEntry, { cdSize: 0xffffffff }))
    ).toMatchObject({ safe: false });
    expect(
      validateZipArchiveSafety(buildSyntheticZip(baseEntry, { cdOffset: 0xffffffff }))
    ).toMatchObject({ safe: false });
    expect(validateZipArchiveSafety(buildSyntheticZip(baseEntry, { diskNumber: 1 }))).toMatchObject(
      { safe: false }
    );
    expect(
      validateZipArchiveSafety(buildSyntheticZip(baseEntry, { diskWithCdStart: 1 }))
    ).toMatchObject({ safe: false });
    expect(
      validateZipArchiveSafety(
        buildSyntheticZip(baseEntry, { entriesOnDisk: 2, declaredEntries: 1 })
      )
    ).toMatchObject({ safe: false });

    // 3. Trailing unparsed CD bytes (declaredEntries=1 but CD holds 2 entries) & trailing EOF bytes
    const trailingCd = buildSyntheticZip(
      [
        { name: "a.txt", compressedSize: 10, uncompressedSize: 10 },
        { name: "hidden-bomb.xml", compressedSize: 10, uncompressedSize: 99_999_999 },
      ],
      { declaredEntries: 1, entriesOnDisk: 1 }
    );
    expect(validateZipArchiveSafety(trailingCd)).toMatchObject({ safe: false });

    const trailingEof = buildSyntheticZip(baseEntry, {
      trailingBytes: new Uint8Array([0x00, 0x01]),
    });
    expect(validateZipArchiveSafety(trailingEof)).toMatchObject({ safe: false });

    // 4. Malformed extraLen = 0xffff & truncated TLV extra field return safe:false without throwing RangeError
    const overflowExtraLen = buildSyntheticZip([
      { name: "a.txt", compressedSize: 10, uncompressedSize: 10, overrideExtraLen: 0xffff },
    ]);
    expect(() => validateZipArchiveSafety(overflowExtraLen)).not.toThrow();
    expect(validateZipArchiveSafety(overflowExtraLen)).toMatchObject({ safe: false });

    const badTlvExtra = new Uint8Array([0x75, 0x70, 0xff, 0x00, 0x01, 0x02]);
    expect(
      validateZipArchiveSafety(
        buildSyntheticZip([
          { name: "a.txt", compressedSize: 10, uncompressedSize: 10, extra: badTlvExtra },
        ])
      )
    ).toMatchObject({ safe: false });

    // 5. CD ZIP64 extra field 0x0001 rejected
    const zip64Extra = new Uint8Array([0x01, 0x00, 0x08, 0x00, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(
      validateZipArchiveSafety(
        buildSyntheticZip([
          { name: "a.txt", compressedSize: 10, uncompressedSize: 10, extra: zip64Extra },
        ])
      )
    ).toMatchObject({ safe: false });

    // 6. LFH vs CD filename spoofing blocked for maxEntryUncompressedBytes
    const spoofedLfh = buildFullLocalAndCdZip({
      lfhName: "word/document.xml",
      cdName: "word/dummy.bin",
      compressedSize: 100,
      uncompressedSize: 70 * 1024 * 1024,
    });
    expect(
      validateZipArchiveSafety(spoofedLfh, {
        maxUncompressedBytes: 150 * 1024 * 1024,
        maxCompressionRatio: 1_000_000,
        maxEntryUncompressedBytes: { "word/document.xml": 64 * 1024 * 1024 },
      })
    ).toMatchObject({ safe: false });

    // 7. CD 0x7075 Info-ZIP Unicode Path spoofing blocked for maxEntryUncompressedBytes
    const unicodeTarget = new TextEncoder().encode("word/document.xml");
    const unicodeExtra = new Uint8Array(4 + 5 + unicodeTarget.length);
    const uView = new DataView(unicodeExtra.buffer);
    uView.setUint16(0, 0x7075, true);
    uView.setUint16(2, 5 + unicodeTarget.length, true);
    unicodeExtra[4] = 1; // version
    unicodeExtra.set(unicodeTarget, 9);
    const spoofedUnicode = buildFullLocalAndCdZip({
      lfhName: "word/dummy.bin",
      cdName: "word/dummy.bin",
      compressedSize: 100,
      uncompressedSize: 70 * 1024 * 1024,
      cdExtra: unicodeExtra,
    });
    expect(
      validateZipArchiveSafety(spoofedUnicode, {
        maxUncompressedBytes: 150 * 1024 * 1024,
        maxCompressionRatio: 1_000_000,
        maxEntryUncompressedBytes: { "word/document.xml": 64 * 1024 * 1024 },
      })
    ).toMatchObject({ safe: false });

    // 8. Positive regression: streaming ZIP with non-TLV zero-padding / 0x0001 placeholder in LFH extra bytes passes
    const streamingLfhExtra = new Uint8Array([0x01, 0x00, 0x00, 0x00, 0x00, 0x00]);
    const validStreaming = buildFullLocalAndCdZip({
      lfhName: "xl/worksheets/sheet1.xml",
      cdName: "xl/worksheets/sheet1.xml",
      compressedSize: 64,
      uncompressedSize: 128,
      lfhExtra: streamingLfhExtra,
    });
    expect(validateZipArchiveSafety(validStreaming)).toEqual({
      safe: true,
      entryCount: 1,
      totalUncompressedBytes: 128,
    });

    // 9. Real JSZip archive with comment passes
    const realZip = new JSZip();
    realZip.file("word/document.xml", "<w:document>Hello</w:document>");
    const realBytes = await realZip.generateAsync({
      type: "uint8array",
      compression: "DEFLATE",
      comment: "vikini-ok",
    });
    expect(
      validateZipArchiveSafety(realBytes, {
        maxEntryUncompressedBytes: { "word/document.xml": 1024 * 1024 },
      })
    ).toMatchObject({ safe: true, entryCount: 2 });
  });
});
