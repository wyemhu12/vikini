import type { SupabaseClient } from "@supabase/supabase-js";
import {
  STUDIO_REF_IMAGE_MAX_BYTES,
  STUDIO_REF_IMAGE_MAX_COUNT,
  STUDIO_REF_TOTAL_MAX_BYTES,
} from "@/lib/utils/constants";
import { ForbiddenError, ValidationError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import type { ResolvedReferenceMedia } from "./core/types";
import {
  ALLOWED_STUDIO_DOCUMENT_MIME_TYPES,
  ALLOWED_STUDIO_IMAGE_MIME_TYPES,
  ALLOWED_STUDIO_VIDEO_MIME_TYPES,
  detectImageMimeFromBytes,
  detectStudioMediaMimeFromBytes,
  type AllowedStudioImageMime,
  type AllowedStudioMediaMime,
} from "./mediaMagicBytes";

const storageLogger = logger.withContext("referenceImageStorage");

export const MAX_STUDIO_REF_IMAGE_BYTES = STUDIO_REF_IMAGE_MAX_BYTES; // 40 MB per file
export const MAX_STUDIO_REF_TOTAL_BYTES = STUDIO_REF_TOTAL_MAX_BYTES; // 150 MB total across up to 14 files
export const MAX_STUDIO_REF_IMAGE_COUNT = STUDIO_REF_IMAGE_MAX_COUNT;
export const REFERENCE_IMAGE_BUCKET = "attachments";

export type TempStudioUploadPurpose = "reference" | "base_image" | "mask" | "markup";

export const ALLOWED_REF_IMAGE_MIME_TYPES = ALLOWED_STUDIO_IMAGE_MIME_TYPES;
export type AllowedRefImageMime = AllowedStudioImageMime;
export const ALLOWED_REF_MEDIA_MIME_TYPES = [
  ...ALLOWED_STUDIO_IMAGE_MIME_TYPES,
  ...ALLOWED_STUDIO_DOCUMENT_MIME_TYPES,
  ...ALLOWED_STUDIO_VIDEO_MIME_TYPES,
] as const;
export type AllowedRefMediaMime = (typeof ALLOWED_REF_MEDIA_MIME_TYPES)[number];

const MIME_TO_EXTENSION: Record<AllowedRefMediaMime, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "application/pdf": "pdf",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "video/mov": "mov",
};

const PURPOSE_TO_PREFIX: Record<TempStudioUploadPurpose, string> = {
  reference: "ref",
  base_image: "base",
  mask: "mask",
  markup: "markup",
};

const IMAGE_MIME_SET = new Set<string>(ALLOWED_STUDIO_IMAGE_MIME_TYPES);

export const TEMP_REF_UPLOAD_SUFFIX_REGEX =
  /^ref-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|jpeg|webp|gif|pdf|mp4|webm|mov)$/i;
export const TEMP_BASE_UPLOAD_SUFFIX_REGEX =
  /^base-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|jpeg|webp|gif)$/i;
export const TEMP_MASK_UPLOAD_SUFFIX_REGEX =
  /^mask-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.png$/i;
export const TEMP_MARKUP_UPLOAD_SUFFIX_REGEX =
  /^markup-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.png$/i;

const PURPOSE_REGEX_MAP: Record<TempStudioUploadPurpose, RegExp> = {
  reference: TEMP_REF_UPLOAD_SUFFIX_REGEX,
  base_image: TEMP_BASE_UPLOAD_SUFFIX_REGEX,
  mask: TEMP_MASK_UPLOAD_SUFFIX_REGEX,
  markup: TEMP_MARKUP_UPLOAD_SUFFIX_REGEX,
};

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function matchesAnyTempStudioRegex(suffix: string): boolean {
  return (
    TEMP_REF_UPLOAD_SUFFIX_REGEX.test(suffix) ||
    TEMP_BASE_UPLOAD_SUFFIX_REGEX.test(suffix) ||
    TEMP_MASK_UPLOAD_SUFFIX_REGEX.test(suffix) ||
    TEMP_MARKUP_UPLOAD_SUFFIX_REGEX.test(suffix)
  );
}

/**
 * Generates an ASCII-only temporary media path strictly scoped to
 * `${userId}/${conversationId}/(ref|base|mask|markup)-<uuid>.<ext>`.
 */
export function buildReferenceImageStoragePath(
  userId: string,
  conversationId: string,
  mimeType: AllowedRefMediaMime,
  purpose: TempStudioUploadPurpose = "reference"
): string {
  if ((purpose === "mask" || purpose === "markup") && mimeType !== "image/png") {
    throw new ValidationError(`${purpose} uploads must use lossless PNG (image/png)`);
  }
  if (purpose === "base_image" && !IMAGE_MIME_SET.has(mimeType)) {
    throw new ValidationError("Base image uploads must be PNG, JPEG, WebP, or GIF");
  }
  const prefix = PURPOSE_TO_PREFIX[purpose];
  const ext = MIME_TO_EXTENSION[mimeType];
  return `${userId}/${conversationId}/${prefix}-${crypto.randomUUID()}.${ext}`;
}

export function isTempStudioUploadPath(
  rawPath: string,
  userId: string,
  conversationId: string
): boolean {
  const cleanPath = typeof rawPath === "string" ? rawPath.trim() : "";
  if (!cleanPath || hasControlChar(cleanPath) || cleanPath.includes("\\")) {
    return false;
  }
  if (cleanPath.includes("..")) {
    return false;
  }
  const ownerPrefix = `${userId}/${conversationId}/`;
  if (!cleanPath.startsWith(ownerPrefix)) {
    return false;
  }
  const suffix = cleanPath.slice(ownerPrefix.length);
  return matchesAnyTempStudioRegex(suffix);
}

/**
 * Validates temporary studio upload paths (ref-*, base-*, mask-*, markup-*) against IDOR,
 * path traversal, non-temporary object access, and optional expectedPurposes.
 */
export function validateReferenceImagePaths(
  paths: readonly string[],
  userId: string,
  conversationId: string,
  expectedPurposes?: readonly TempStudioUploadPurpose[]
): string[] {
  if (paths.length > MAX_STUDIO_REF_IMAGE_COUNT) {
    throw new ValidationError(`Maximum ${MAX_STUDIO_REF_IMAGE_COUNT} reference items allowed`);
  }

  const ownerPrefix = `${userId}/${conversationId}/`;
  const validated: string[] = [];

  for (const rawPath of paths) {
    if (typeof rawPath !== "string") {
      throw new ValidationError("Invalid reference media path");
    }
    const cleanPath = rawPath.trim();
    if (
      !cleanPath ||
      hasControlChar(cleanPath) ||
      cleanPath.includes("\\") ||
      cleanPath.includes("..")
    ) {
      throw new ValidationError("Invalid reference media path");
    }
    if (!cleanPath.startsWith(ownerPrefix)) {
      throw new ForbiddenError("Reference media path does not belong to this conversation");
    }
    const suffix = cleanPath.slice(ownerPrefix.length);
    const matches = expectedPurposes?.length
      ? expectedPurposes.some((p) => PURPOSE_REGEX_MAP[p].test(suffix))
      : matchesAnyTempStudioRegex(suffix);
    if (!matches) {
      throw new ValidationError("Invalid reference media path format");
    }
    validated.push(cleanPath);
  }

  return validated;
}

export { detectImageMimeFromBytes, detectStudioMediaMimeFromBytes };

/**
 * Downloads and validates a media file (image, PDF, or video) from Supabase Storage,
 * enforcing size caps BEFORE calling blob.arrayBuffer() and validating magic bytes.
 */
export async function downloadSingleValidatedMedia(
  supabase: SupabaseClient,
  storagePath: string,
  remainingBudgetBytes: number = MAX_STUDIO_REF_TOTAL_BYTES,
  options?: { imagesOnly?: boolean }
): Promise<ResolvedReferenceMedia> {
  const { data, error } = await supabase.storage.from(REFERENCE_IMAGE_BUCKET).download(storagePath);

  if (error || !data) {
    storageLogger.warn("Failed to download studio media:", { storagePath, error });
    throw new ValidationError("Reference file not found or could not be loaded");
  }

  if (data.size <= 0 || data.size > MAX_STUDIO_REF_IMAGE_BYTES) {
    throw new ValidationError("Reference file exceeds 40MB limit or is empty");
  }
  if (data.size > remainingBudgetBytes) {
    throw new ValidationError("Total reference files size exceeds 150MB limit");
  }

  const arrayBuffer = await data.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  if (buffer.byteLength <= 0 || buffer.byteLength > MAX_STUDIO_REF_IMAGE_BYTES) {
    throw new ValidationError("Reference file exceeds 40MB limit or is empty");
  }
  if (buffer.byteLength > remainingBudgetBytes) {
    throw new ValidationError("Total reference files size exceeds 150MB limit");
  }

  const detectedMime: AllowedStudioMediaMime | null = options?.imagesOnly
    ? detectImageMimeFromBytes(buffer)
    : detectStudioMediaMimeFromBytes(buffer);
  if (!detectedMime) {
    throw new ValidationError("Unsupported or invalid reference file content");
  }

  return {
    buffer,
    mimeType: detectedMime,
    sizeBytes: buffer.byteLength,
    filename: storagePath.split("/").pop(),
  };
}

export async function downloadSingleValidatedImage(
  supabase: SupabaseClient,
  storagePath: string,
  remainingBudgetBytes: number = MAX_STUDIO_REF_TOTAL_BYTES
): Promise<ResolvedReferenceMedia> {
  return downloadSingleValidatedMedia(supabase, storagePath, remainingBudgetBytes, {
    imagesOnly: true,
  });
}

export async function downloadReferenceImagesFromStorage(
  supabase: SupabaseClient,
  validatedPaths: readonly string[]
): Promise<ResolvedReferenceMedia[]> {
  const resolved: ResolvedReferenceMedia[] = [];
  let remainingBudget = MAX_STUDIO_REF_TOTAL_BYTES;

  for (const storagePath of validatedPaths) {
    const img = await downloadSingleValidatedImage(supabase, storagePath, remainingBudget);
    remainingBudget -= img.sizeBytes;
    resolved.push(img);
  }

  return resolved;
}

/**
 * Fail-safe cleanup for temporary studio upload files (ref-*, base-*, mask-*, markup-*) in Storage.
 * Never removes permanent assets (gen-*, src-*, svg-*, layer-*). Never throws.
 */
export async function cleanupTempReferenceImages(
  supabase: SupabaseClient,
  userId: string,
  conversationId: string,
  paths: readonly string[]
): Promise<void> {
  if (!paths || paths.length === 0) return;

  const safePaths = paths
    .map((p) => (typeof p === "string" ? p.trim() : ""))
    .filter((p) => isTempStudioUploadPath(p, userId, conversationId));

  if (safePaths.length === 0) return;

  try {
    const { error } = await supabase.storage.from(REFERENCE_IMAGE_BUCKET).remove(safePaths);
    if (error) {
      storageLogger.warn("Failed to remove temporary studio files:", {
        count: safePaths.length,
        error: error.message,
      });
    }
  } catch (err: unknown) {
    storageLogger.warn("Exception while removing temporary studio files:", err);
  }
}
