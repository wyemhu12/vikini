// src/lib/core/zipSafety.ts
// Pure ZIP EOCD & Central Directory pre-decompression safety validator (Zip-Bomb DoS guard).

const ZIP_EOCD_SIGNATURE = 0x06054b50;
const ZIP_CD_SIGNATURE = 0x02014b50;
const ZIP_LFH_SIGNATURE = 0x04034b50;
const ZIP_EOCD_MIN_SIZE = 22;
const ZIP_MAX_COMMENT_SIZE = 65535;
const ZIP_CD_HEADER_SIZE = 46;
const ZIP_LFH_HEADER_SIZE = 30;
const ZIP64_EXTRA_FIELD_ID = 0x0001;
const UNICODE_PATH_EXTRA_FIELD_ID = 0x7075;
const DEFAULT_MAX_ZIP_ENTRIES = 1_000;
const DEFAULT_MAX_ZIP_UNCOMPRESSED_BYTES = 50 * 1024 * 1024; // 50MB
const DEFAULT_MAX_ZIP_COMPRESSION_RATIO = 100;
const ZIP_RATIO_CHECK_THRESHOLD_BYTES = 1 * 1024 * 1024; // 1MB

const zipNameDecoder = new TextDecoder("utf-8");

type ExtraFieldsScanResult = { ok: true; unicodePaths: string[] } | { ok: false; reason: string };

/**
 * Parses Central Directory TLV extra fields to reject ZIP64 (`0x0001`) and collect
 * Info-ZIP Unicode Path (`0x7075`) overrides matching `jszip@3.10.2`.
 */
function inspectZipExtraFields(
  bytes: Uint8Array,
  view: DataView,
  extraStart: number,
  extraLen: number,
  collectUnicodePaths: boolean
): ExtraFieldsScanResult {
  let pos = extraStart;
  const end = extraStart + extraLen;
  const unicodePaths: string[] = [];

  while (pos + 4 <= end) {
    const fieldId = view.getUint16(pos, true);
    const fieldLen = view.getUint16(pos + 2, true);
    if (pos + 4 + fieldLen > end) {
      return { ok: false, reason: "Malformed ZIP extra field length" };
    }
    if (fieldId === ZIP64_EXTRA_FIELD_ID) {
      return { ok: false, reason: "ZIP64 extra field is not permitted" };
    }
    if (collectUnicodePaths && fieldId === UNICODE_PATH_EXTRA_FIELD_ID && fieldLen >= 5) {
      const rawUnicode = zipNameDecoder.decode(bytes.subarray(pos + 9, pos + 4 + fieldLen));
      unicodePaths.push(normalizeZipEntryPath(rawUnicode));
    }
    pos += 4 + fieldLen;
  }

  if (pos !== end) {
    return { ok: false, reason: "Truncated ZIP extra field header" };
  }

  return { ok: true, unicodePaths };
}

export interface ZipSafetyOptions {
  maxEntries?: number;
  maxUncompressedBytes?: number;
  maxCompressionRatio?: number;
  /** Per-entry uncompressed byte ceiling keyed by normalized archive path (e.g. "word/document.xml"). */
  maxEntryUncompressedBytes?: Readonly<Record<string, number>>;
}

export type ZipSafetyResult =
  | { safe: true; entryCount: number; totalUncompressedBytes: number }
  | { safe: false; reason: string };

/**
 * Normalizes a ZIP entry path to match JSZip's `utils.resolve` semantics
 * (backslashes -> slashes, collapses `.`/`..`/`//`, strips leading slashes).
 */
export function normalizeZipEntryPath(rawPath: string): string {
  const replaced = rawPath.replace(/\\/g, "/");
  const segments = replaced.split("/");
  const resolved: string[] = [];
  for (const segment of segments) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      if (resolved.length > 0) resolved.pop();
      continue;
    }
    resolved.push(segment);
  }
  return resolved.join("/");
}

/**
 * Inspects a ZIP archive's End-of-Central-Directory (EOCD) and Central Directory entries
 * before decompression to prevent Zip-Bomb DoS attacks on OOXML (.docx / .xlsx).
 */
export function validateZipArchiveSafety(
  bytes: Uint8Array,
  options?: ZipSafetyOptions
): ZipSafetyResult {
  const maxEntries = options?.maxEntries ?? DEFAULT_MAX_ZIP_ENTRIES;
  const maxUncompressedBytes = options?.maxUncompressedBytes ?? DEFAULT_MAX_ZIP_UNCOMPRESSED_BYTES;
  const maxCompressionRatio = options?.maxCompressionRatio ?? DEFAULT_MAX_ZIP_COMPRESSION_RATIO;
  const entryLimits = options?.maxEntryUncompressedBytes;

  if (bytes.length < ZIP_EOCD_MIN_SIZE) {
    return { safe: false, reason: "Archive too small to be a valid ZIP" };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minOffset = Math.max(0, bytes.length - ZIP_EOCD_MIN_SIZE - ZIP_MAX_COMMENT_SIZE);
  let eocdOffset = -1;

  // Scan from bytes.length - 4 to match JSZip ArrayReader.lastIndexOfSignature 1:1.
  for (let offset = bytes.length - 4; offset >= minOffset; offset--) {
    if (view.getUint32(offset, true) === ZIP_EOCD_SIGNATURE) {
      if (offset > bytes.length - ZIP_EOCD_MIN_SIZE) {
        return { safe: false, reason: "Invalid ZIP archive: truncated EOCD record" };
      }
      eocdOffset = offset;
      break;
    }
  }

  if (eocdOffset === -1) {
    return { safe: false, reason: "Invalid ZIP archive: missing EOCD signature" };
  }

  const zipCommentLength = view.getUint16(eocdOffset + 20, true);
  if (eocdOffset + ZIP_EOCD_MIN_SIZE + zipCommentLength !== bytes.length) {
    return { safe: false, reason: "Invalid ZIP archive: trailing bytes after EOCD comment" };
  }

  const diskNumber = view.getUint16(eocdOffset + 4, true);
  const diskWithCdStart = view.getUint16(eocdOffset + 6, true);
  const entriesOnDisk = view.getUint16(eocdOffset + 8, true);
  const declaredEntries = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  if (
    diskNumber === 0xffff ||
    diskWithCdStart === 0xffff ||
    entriesOnDisk === 0xffff ||
    declaredEntries === 0xffff ||
    cdSize === 0xffffffff ||
    cdOffset === 0xffffffff
  ) {
    return { safe: false, reason: "ZIP64 sentinel values are not permitted" };
  }

  if (diskNumber !== 0 || diskWithCdStart !== 0 || entriesOnDisk !== declaredEntries) {
    return {
      safe: false,
      reason: "Multi-disk or mismatched ZIP EOCD entry counts are not permitted",
    };
  }

  if (declaredEntries > maxEntries) {
    return {
      safe: false,
      reason: `ZIP entry count (${declaredEntries}) exceeds limit (${maxEntries})`,
    };
  }

  // Exact equality guarantees extraBytes === 0, blocking JSZip reader.zero polyglot prefix-shift.
  if (cdOffset + cdSize !== eocdOffset) {
    return { safe: false, reason: "Invalid ZIP central directory bounds" };
  }

  let cursor = cdOffset;
  let entryCount = 0;
  let totalCompressedBytes = 0;
  let totalUncompressedBytes = 0;

  for (let i = 0; i < declaredEntries; i++) {
    if (cursor + ZIP_CD_HEADER_SIZE > eocdOffset) {
      return { safe: false, reason: "Truncated ZIP central directory entry" };
    }

    if (view.getUint32(cursor, true) !== ZIP_CD_SIGNATURE) {
      return { safe: false, reason: "Invalid ZIP central directory entry signature" };
    }

    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const diskNumberStart = view.getUint16(cursor + 34, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const nextCursor = cursor + ZIP_CD_HEADER_SIZE + nameLen + extraLen + commentLen;
    if (nextCursor > eocdOffset) {
      return { safe: false, reason: "ZIP central directory entry overruns directory size" };
    }

    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff) {
      return { safe: false, reason: "ZIP64 entry size sentinel is not permitted" };
    }

    if (diskNumberStart !== 0 || localHeaderOffset === 0xffffffff) {
      return { safe: false, reason: "Multi-disk or ZIP64 local header offset is not permitted" };
    }

    if (compressedSize === 0 && uncompressedSize > 0) {
      return {
        safe: false,
        reason: "Suspicious ZIP entry with zero compressed size and non-zero uncompressed size",
      };
    }

    const extraStart = cursor + ZIP_CD_HEADER_SIZE + nameLen;
    const cdExtra = inspectZipExtraFields(bytes, view, extraStart, extraLen, Boolean(entryLimits));
    if (!cdExtra.ok) {
      return { safe: false, reason: cdExtra.reason };
    }

    // Validate Local File Header (skip TLV parsing on LFH extra bytes to match JSZip zipEntry.js:89).
    let lfhNormalizedName: string | null = null;
    if (cdOffset === 0) {
      if (localHeaderOffset !== 0) {
        return { safe: false, reason: "Invalid ZIP local header offset" };
      }
    } else {
      if (
        localHeaderOffset + ZIP_LFH_HEADER_SIZE > cdOffset ||
        view.getUint32(localHeaderOffset, true) !== ZIP_LFH_SIGNATURE
      ) {
        return { safe: false, reason: "Invalid ZIP local file header" };
      }
      const lfhNameLen = view.getUint16(localHeaderOffset + 26, true);
      const lfhExtraLen = view.getUint16(localHeaderOffset + 28, true);
      if (
        localHeaderOffset + ZIP_LFH_HEADER_SIZE + lfhNameLen + lfhExtraLen + compressedSize >
        cdOffset
      ) {
        return { safe: false, reason: "ZIP local file header overruns central directory" };
      }
      if (entryLimits) {
        const lfhNameStart = localHeaderOffset + ZIP_LFH_HEADER_SIZE;
        lfhNormalizedName = normalizeZipEntryPath(
          zipNameDecoder.decode(bytes.subarray(lfhNameStart, lfhNameStart + lfhNameLen))
        );
      }
    }

    if (entryLimits) {
      const nameStart = cursor + ZIP_CD_HEADER_SIZE;
      const cdNormalizedName = normalizeZipEntryPath(
        zipNameDecoder.decode(bytes.subarray(nameStart, nameStart + nameLen))
      );
      const candidatePaths = new Set<string>([cdNormalizedName, ...cdExtra.unicodePaths]);
      if (lfhNormalizedName !== null) {
        candidatePaths.add(lfhNormalizedName);
      }
      for (const candidate of candidatePaths) {
        if (Object.hasOwn(entryLimits, candidate)) {
          const entryLimit = entryLimits[candidate];
          if (typeof entryLimit === "number" && uncompressedSize > entryLimit) {
            return {
              safe: false,
              reason: `ZIP entry "${candidate}" uncompressed size (${uncompressedSize}B) exceeds limit (${entryLimit}B)`,
            };
          }
        }
      }
    }

    entryCount += 1;
    if (entryCount > maxEntries) {
      return {
        safe: false,
        reason: `ZIP entry count exceeds limit (${maxEntries})`,
      };
    }

    totalCompressedBytes += compressedSize;
    totalUncompressedBytes += uncompressedSize;

    if (totalUncompressedBytes > maxUncompressedBytes) {
      return {
        safe: false,
        reason: `ZIP uncompressed size (${totalUncompressedBytes}B) exceeds limit (${maxUncompressedBytes}B)`,
      };
    }

    cursor = nextCursor;
  }

  if (cursor !== eocdOffset) {
    return { safe: false, reason: "Trailing unparsed bytes in ZIP central directory" };
  }

  if (
    totalUncompressedBytes > ZIP_RATIO_CHECK_THRESHOLD_BYTES &&
    totalCompressedBytes > 0 &&
    totalUncompressedBytes / totalCompressedBytes > maxCompressionRatio
  ) {
    return {
      safe: false,
      reason: `ZIP compression ratio exceeds limit (${maxCompressionRatio}:1)`,
    };
  }

  return { safe: true, entryCount, totalUncompressedBytes };
}
