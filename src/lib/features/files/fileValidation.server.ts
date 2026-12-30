/**
 * Server-Only File Validation
 *
 * Houses `validateFile()`, which invokes rank-based quota checks (`@/lib/core/limits` ->
 * Supabase/Redis server modules). Kept in a `.server.ts` module so pure helpers in
 * `./fileValidation.ts` never pull server secrets or env validation into client bundles.
 */

import type { FileValidationResult } from "@/types/files";
import { checkFileSize } from "@/lib/core/limits";
import { ValidationError } from "@/lib/utils/errors";
import {
  BLOCKED_EXTENSIONS,
  BLOCKED_MIME_TYPES,
  classifyFile,
  getExtension,
  normalizeMimeType,
  sanitizeFilename,
  validateImageContent,
} from "./fileValidation";

/**
 * Validate a file for upload: checks extension blocklist, MIME blocklist,
 * user's rank-based size limit, normalizes MIME, and classifies kind.
 *
 * @throws ValidationError when the file is blocked, too large, or invalid
 */
export async function validateFile(
  file: File,
  filename: string | undefined,
  userId: string
): Promise<FileValidationResult> {
  if (!file) throw new ValidationError("Missing file");

  const safeName = sanitizeFilename(filename || file.name || "file");
  const ext = getExtension(safeName);

  // Block dangerous extensions
  if (BLOCKED_EXTENSIONS.has(ext)) {
    throw new ValidationError(`File type ".${ext}" is not allowed for security reasons`);
  }

  const browserMime = String(file.type || "")
    .trim()
    .toLowerCase();

  // Block dangerous MIME types
  if (BLOCKED_MIME_TYPES.has(browserMime)) {
    throw new ValidationError("File type is not allowed for security reasons");
  }

  const size = Number(file.size || 0);

  // Rank-based file size check
  const sizeCheck = await checkFileSize(userId, size);
  if (!sizeCheck.allowed) {
    throw new ValidationError(
      `File too large (${sizeCheck.fileSizeMB}MB). Your limit is ${sizeCheck.maxSizeMB}MB`
    );
  }

  const mime = normalizeMimeType(ext, browserMime);
  const kind = classifyFile(ext, mime);

  // Image content validation via magic bytes (read only the first 16 bytes)
  if (kind === "image" && typeof file.arrayBuffer === "function") {
    const headerBlob = typeof file.slice === "function" ? file.slice(0, 16) : file;
    const buf = new Uint8Array(await headerBlob.arrayBuffer());
    if (!validateImageContent(buf, mime)) {
      throw new ValidationError("Invalid image file - file content does not match image format");
    }
  }

  return { filename: safeName, ext, mime, kind, sizeBytes: size };
}
