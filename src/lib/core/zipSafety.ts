// src/lib/core/zipSafety.ts
// Pure ZIP EOCD & Central Directory pre-decompression safety validator (Zip-Bomb DoS guard).

const ZIP_EOCD_SIGNATURE = 0x06054b50;
const ZIP_CD_SIGNATURE = 0x02014b50;
const ZIP_EOCD_MIN_SIZE = 22;
const ZIP_MAX_COMMENT_SIZE = 65535;
const ZIP_CD_HEADER_SIZE = 46;
const DEFAULT_MAX_ZIP_ENTRIES = 1_000;
const DEFAULT_MAX_ZIP_UNCOMPRESSED_BYTES = 50 * 1024 * 1024; // 50MB
const DEFAULT_MAX_ZIP_COMPRESSION_RATIO = 100;
const ZIP_RATIO_CHECK_THRESHOLD_BYTES = 1 * 1024 * 1024; // 1MB

const zipNameDecoder = new TextDecoder("utf-8");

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

  for (let offset = bytes.length - ZIP_EOCD_MIN_SIZE; offset >= minOffset; offset--) {
    if (view.getUint32(offset, true) === ZIP_EOCD_SIGNATURE) {
      eocdOffset = offset;
      break;
    }
  }

  if (eocdOffset === -1) {
    return { safe: false, reason: "Invalid ZIP archive: missing EOCD signature" };
  }

  const declaredEntries = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  if (declaredEntries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    return { safe: false, reason: "ZIP64 sentinel values are not permitted" };
  }

  if (declaredEntries > maxEntries) {
    return {
      safe: false,
      reason: `ZIP entry count (${declaredEntries}) exceeds limit (${maxEntries})`,
    };
  }

  if (cdOffset + cdSize > eocdOffset) {
    return { safe: false, reason: "Invalid ZIP central directory bounds" };
  }

  let offset = cdOffset;
  const cdEnd = cdOffset + cdSize;
  let entryCount = 0;
  let totalCompressedBytes = 0;
  let totalUncompressedBytes = 0;

  while (offset < cdEnd) {
    if (offset + ZIP_CD_HEADER_SIZE > cdEnd) {
      return { safe: false, reason: "Truncated ZIP central directory entry" };
    }

    if (view.getUint32(offset, true) !== ZIP_CD_SIGNATURE) {
      return { safe: false, reason: "Invalid ZIP central directory entry signature" };
    }

    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);

    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff) {
      return { safe: false, reason: "ZIP64 entry size sentinel is not permitted" };
    }

    if (compressedSize === 0 && uncompressedSize > 0) {
      return {
        safe: false,
        reason: "Suspicious ZIP entry with zero compressed size and non-zero uncompressed size",
      };
    }

    if (offset + ZIP_CD_HEADER_SIZE + nameLen > cdEnd) {
      return { safe: false, reason: "ZIP central directory entry name overruns directory size" };
    }

    if (entryLimits) {
      const nameStart = offset + ZIP_CD_HEADER_SIZE;
      const rawName = zipNameDecoder.decode(bytes.subarray(nameStart, nameStart + nameLen));
      const normalizedName = normalizeZipEntryPath(rawName);
      if (Object.hasOwn(entryLimits, normalizedName)) {
        const entryLimit = entryLimits[normalizedName];
        if (typeof entryLimit === "number" && uncompressedSize > entryLimit) {
          return {
            safe: false,
            reason: `ZIP entry "${normalizedName}" uncompressed size (${uncompressedSize}B) exceeds limit (${entryLimit}B)`,
          };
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

    offset += ZIP_CD_HEADER_SIZE + nameLen + extraLen + commentLen;
    if (offset > cdEnd) {
      return { safe: false, reason: "ZIP central directory entry overruns directory size" };
    }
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
