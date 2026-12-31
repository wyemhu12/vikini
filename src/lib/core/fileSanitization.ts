// src/lib/core/fileSanitization.ts
// Shared filename sanitizer extracted to remove cross-feature imports (D5-F02).

/**
 * Sanitize a filename: collapse path separators, strip control chars,
 * clamp to 200 chars.
 */
export function sanitizeFilename(name: unknown): string {
  const raw = String(name || "file").trim();
  const cleaned = raw
    .replace(/[\\/]+/g, "_")
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x1F\x7F]/g, "")
    .slice(0, 200)
    .trim();
  return cleaned || "file";
}
