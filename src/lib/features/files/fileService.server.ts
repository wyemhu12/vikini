/**
 * Unified File Service - Dual Storage (Gemini Files API + Supabase Storage)
 *
 * Upload flow:
 *   1. Validate file (ext, mime, size, security, magic bytes)
 *   2. Upload to Supabase Storage (permanent)
 *   3. Upload to Gemini Files API (48h, for native Gemini processing)
 *   4. Insert DB record with both references + TTL (30 days default)
 *
 * Chat integration:
 *   - Gemini models: use gemini_file_uri (zero re-download)
 *   - Non-Gemini: use extracted_text or download from Supabase for base64
 */

import crypto from "crypto";
import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { getGenAIClient } from "@/lib/core/genaiClient";
import { logger } from "@/lib/utils/logger";
import { pickFirstEnv } from "@/lib/utils/config";
import type {
  FileRow,
  UploadFileParams,
  ListFilesParams,
  GetFileParams,
  FilesConfig,
  CleanupResult,
} from "@/types/files";
import { classifyFile as classifyFileShared, getSafeExtension } from "./fileValidation";
import { validateFile } from "./fileValidation.server";
import { uploadToGemini, refreshGeminiUri } from "./geminiFiles.server";
import { extractDocumentText } from "./documentParsers";
import { estimateTokens } from "@/lib/utils/tokenEstimate";
import { AppError, NotFoundError, ValidationError, DatabaseError } from "@/lib/utils/errors";

const fileLogger = logger.withContext("fileService");

// Re-export refreshGeminiUri for backward compatibility
export { refreshGeminiUri };

// ============================================
// CONFIG
// ============================================

function toInt(v: unknown, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

export function getFilesConfig(): FilesConfig {
  return {
    bucket:
      pickFirstEnv(["FILES_BUCKET", "ATTACHMENTS_BUCKET", "SUPABASE_ATTACHMENTS_BUCKET"]) ||
      "vikini-attachments",
    maxFilesPerConversation: toInt(
      pickFirstEnv(["FILES_MAX_PER_CONV", "ATTACH_MAX_FILES_PER_CONV"]),
      30
    ),
    maxTotalBytesPerConversation: toInt(
      pickFirstEnv(["FILES_MAX_BYTES_PER_CONV", "ATTACH_MAX_TOTAL_BYTES_PER_CONV"]),
      100 * 1024 * 1024 // 100MB
    ),
    signedUrlSeconds: toInt(
      pickFirstEnv(["FILES_SIGNED_URL_SECONDS", "ATTACH_SIGNED_URL_SECONDS"]),
      5 * 60
    ),
    ttlDays: toInt(pickFirstEnv(["FILES_TTL_DAYS"]), 30),
  };
}

// ============================================
// FILE CLASSIFICATION
// ============================================

// classifyFile imported from ./fileValidation (single source of truth)
export { classifyFileShared as classifyFile };

// validateFile imported from ./fileValidation.server (server-only boundary)

// ============================================
// QUOTA ENFORCEMENT
// ============================================

async function enforceQuotas(
  userId: string,
  conversationId: string,
  addBytes: number
): Promise<void> {
  const supabase = getSupabaseAdmin();
  const cfg = getFilesConfig();

  const { data: rows, error } = await supabase
    .from("files")
    .select("id,size_bytes")
    .eq("conversation_id", conversationId)
    .eq("user_id", userId);

  if (error) throw new DatabaseError(`Quota check failed: ${error.message}`);

  const alive = rows || [];
  if (alive.length + 1 > cfg.maxFilesPerConversation) {
    throw new ValidationError("Too many files in this conversation");
  }

  const total = alive.reduce(
    (sum, r) => sum + Number((r as { size_bytes?: number })?.size_bytes || 0),
    0
  );

  // Rank-aware storage limit
  const { getConversationStorageLimit } = await import("@/lib/core/limits");
  const maxBytes = await getConversationStorageLimit(userId);

  if (total + addBytes > maxBytes) {
    throw new ValidationError("Conversation storage quota exceeded");
  }
}

// ============================================
// MESSAGE LINKING
// ============================================

/**
 * Verify that client-supplied fileIds belong to the caller & conversation
 * and are either unlinked or already linked to the target messageId.
 */
export async function resolveOwnedFileIdsForMessage(
  userId: string,
  conversationId: string,
  fileIds: string[],
  existingMessageId?: string
): Promise<string[]> {
  if (!fileIds || fileIds.length === 0) return [];
  const uniqueIds = Array.from(new Set(fileIds));

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("files")
    .select("id, message_id")
    .eq("user_id", userId)
    .eq("conversation_id", conversationId)
    .in("id", uniqueIds);

  if (error || !Array.isArray(data)) {
    if (error) {
      fileLogger.warn(`resolveOwnedFileIdsForMessage failed: ${error.message}`);
    }
    return [];
  }

  const allowed = new Set<string>();
  for (const row of data) {
    if (
      row.message_id === null ||
      (existingMessageId !== undefined && row.message_id === existingMessageId)
    ) {
      allowed.add(row.id);
    }
  }
  return uniqueIds.filter((id) => allowed.has(id));
}

/**
 * Link uploaded files to their corresponding saved message.
 * Strict tenant isolation: filters by user_id, conversation_id, and is(message_id, null).
 */
export async function linkFilesToMessage(
  userId: string,
  conversationId: string,
  fileIds: string[],
  messageId: string
): Promise<void> {
  if (!fileIds || fileIds.length === 0 || !messageId) return;

  const supabase = getSupabaseAdmin();
  const { error } = await supabase
    .from("files")
    .update({
      message_id: messageId,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId)
    .eq("conversation_id", conversationId)
    .is("message_id", null)
    .in("id", fileIds);

  if (error) {
    fileLogger.warn(`linkFilesToMessage failed: ${error.message}`);
  }
}

// Active web & executable code MIME types / extensions neutralized to text/plain + download disposition
const NEUTRALIZED_STORAGE_MIMES = new Set([
  "image/svg+xml",
  "text/html",
  "application/xhtml+xml",
  "text/xml",
  "application/xml",
  "text/javascript",
  "application/javascript",
  "application/x-javascript",
  "text/css",
  "text/typescript",
  "text/tsx",
  "text/jsx",
]);

const NEUTRALIZED_STORAGE_EXTENSIONS = new Set([
  "svg",
  "html",
  "htm",
  "xhtml",
  "xml",
  "js",
  "mjs",
  "cjs",
  "css",
  "ts",
  "tsx",
  "jsx",
]);

const ALLOWED_STORAGE_BUCKET_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/bmp",
  "image/tiff",
  "video/mp4",
  "video/quicktime",
  "video/mov",
  "video/webm",
  "video/x-msvideo",
  "video/x-matroska",
  "audio/mpeg",
  "audio/mp4",
  "audio/wav",
  "audio/ogg",
  "audio/aac",
  "audio/flac",
  "application/pdf",
  "text/plain",
  "text/markdown",
  "text/csv",
  "text/x-python",
  "application/json",
  "application/x-yaml",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/zip",
  "application/x-tar",
  "application/gzip",
  "application/x-7z-compressed",
  "application/x-rar-compressed",
]);

export function shouldNeutralizeStorageFile(
  mimeType: string | null | undefined,
  filename?: string | null
): boolean {
  const mime = (mimeType || "").trim().toLowerCase();
  if (mime && NEUTRALIZED_STORAGE_MIMES.has(mime)) return true;
  if (filename) {
    const ext = getSafeExtension(filename).toLowerCase();
    if (ext && NEUTRALIZED_STORAGE_EXTENSIONS.has(ext)) return true;
  }
  return false;
}

async function deleteGeminiFileBestEffort(name: string): Promise<void> {
  try {
    const ai = getGenAIClient();
    await ai.files.delete({ name });
  } catch (err: unknown) {
    fileLogger.warn(
      `Gemini cleanup failed for ${name}: ${err instanceof Error ? err.message : "unknown"}`
    );
  }
}

async function extractTextSafe(
  bytes: Buffer,
  kind: string,
  mime: string,
  filename: string
): Promise<{ extractedText: string | null; tokenCount: number | null }> {
  if (kind !== "text" && kind !== "document") {
    return { extractedText: null, tokenCount: null };
  }
  try {
    const extractedText = await extractDocumentText(bytes, mime, filename);
    const tokenCount = extractedText ? estimateTokens(extractedText) : null;
    return { extractedText, tokenCount };
  } catch (err: unknown) {
    fileLogger.warn(
      `Text extraction skipped for ${filename}: ${err instanceof Error ? err.message : String(err)}`
    );
    return { extractedText: null, tokenCount: null };
  }
}

// ============================================
// CORE OPERATIONS
// ============================================

/**
 * Upload a file with dual storage strategy.
 */
export async function uploadFile({
  userId,
  conversationId,
  messageId = null,
  file,
  filename,
}: UploadFileParams): Promise<{ file: FileRow; geminiReady: boolean }> {
  const supabase = getSupabaseAdmin();
  const cfg = getFilesConfig();

  // 1. Validate
  const v = await validateFile(file, filename, userId);

  // 2. Enforce quotas
  await enforceQuotas(userId, conversationId, v.sizeBytes);

  // 3. Read file bytes once
  const bytes = Buffer.from(await file.arrayBuffer());

  // 4. Parallelize Supabase Storage upload, Gemini Files upload, and text extraction.
  // Promise.allSettled guarantees we can always clean up Gemini if storage upload rejects.
  // [C4 Fix]: Use safe extension and pure ASCII UUID for storage path. Original filename kept in PostgreSQL.
  const safeExt = getSafeExtension(v.filename);
  const storagePath = `${userId}/${conversationId}/${crypto.randomUUID()}.${safeExt}`;

  const normalizedMime = v.mime.toLowerCase();
  const neutralizeForStorage =
    shouldNeutralizeStorageFile(v.mime, v.filename) ||
    (v.kind === "text" && !ALLOWED_STORAGE_BUCKET_MIMES.has(normalizedMime));
  const storageContentType = neutralizeForStorage ? "text/plain" : v.mime;

  const [storageRes, geminiRes, extractRes] = await Promise.allSettled([
    supabase.storage.from(cfg.bucket).upload(storagePath, bytes, {
      contentType: storageContentType,
      upsert: false,
    }),
    uploadToGemini(bytes, v.filename, v.mime),
    extractTextSafe(bytes, v.kind, v.mime, v.filename),
  ]);

  const gemini = geminiRes.status === "fulfilled" ? geminiRes.value : null;

  if (storageRes.status === "rejected" || storageRes.value.error) {
    if (gemini?.name) {
      await deleteGeminiFileBestEffort(gemini.name);
    }
    const reason =
      storageRes.status === "rejected"
        ? storageRes.reason instanceof Error
          ? storageRes.reason.message
          : String(storageRes.reason)
        : storageRes.value.error?.message || "unknown error";
    throw new DatabaseError(`Storage upload failed: ${reason}`);
  }

  const { extractedText, tokenCount } =
    extractRes.status === "fulfilled"
      ? extractRes.value
      : { extractedText: null, tokenCount: null };

  // 5. Insert DB record (rollback both Storage & Gemini if insert fails OR throws)
  const rollbackStorageAndGemini = async () => {
    try {
      await supabase.storage.from(cfg.bucket).remove([storagePath]);
    } catch {
      /* ignore cleanup errors */
    }
    if (gemini?.name) {
      await deleteGeminiFileBestEffort(gemini.name);
    }
  };

  let row: FileRow | null = null;
  try {
    const { data: inserted, error: insertError } = await supabase
      .from("files")
      .insert({
        user_id: userId,
        conversation_id: conversationId,
        message_id: messageId,
        filename: v.filename,
        mime_type: v.mime,
        size_bytes: v.sizeBytes,
        kind: v.kind,
        gemini_file_name: gemini?.name || null,
        gemini_file_uri: gemini?.uri || null,
        gemini_expires_at: gemini?.expiresAt || null,
        storage_path: storagePath,
        bucket: cfg.bucket,
        expires_at: new Date(Date.now() + cfg.ttlDays * 24 * 60 * 60 * 1000).toISOString(),
        extracted_text: extractedText,
        text_extracted_at: extractedText ? new Date().toISOString() : null,
        token_count: tokenCount,
      })
      .select("*")
      .single();

    if (insertError || !inserted) {
      throw new DatabaseError(`DB insert failed: ${insertError?.message || "missing row"}`);
    }
    row = inserted as FileRow;
  } catch (err: unknown) {
    await rollbackStorageAndGemini();
    if (err instanceof AppError) throw err;
    throw new DatabaseError(`DB insert failed: ${err instanceof Error ? err.message : "unknown"}`);
  }

  fileLogger.info(`Uploaded: ${v.filename} (${v.kind}, ${v.sizeBytes}B) gemini=${!!gemini}`);

  return {
    file: row as FileRow,
    geminiReady: !!gemini,
  };
}

/**
 * List files for a conversation.
 */
export async function listFiles({ userId, conversationId }: ListFilesParams): Promise<FileRow[]> {
  const supabase = getSupabaseAdmin();

  const { data, error } = await supabase
    .from("files")
    .select("*")
    .eq("conversation_id", conversationId)
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) throw new DatabaseError(`List files failed: ${error.message}`);
  return (data || []) as FileRow[];
}

/**
 * Get a single file by ID.
 */
export async function getFile({ userId, id }: GetFileParams): Promise<FileRow> {
  const supabase = getSupabaseAdmin();

  const { data, error } = await supabase
    .from("files")
    .select("*")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw new DatabaseError(`Get file failed: ${error.message}`);
  if (!data) throw new NotFoundError("File");
  return data as FileRow;
}

/**
 * Delete a single file (both storages + DB).
 */
export async function deleteFile({ userId, id }: GetFileParams): Promise<{ ok: boolean }> {
  const supabase = getSupabaseAdmin();
  const row = await getFile({ userId, id });
  const cfg = getFilesConfig();

  // Delete authoritative DB record first so failed DB delete never leaves dangling row without storage
  const { error } = await supabase.from("files").delete().eq("id", id).eq("user_id", userId);
  if (error) throw new DatabaseError(`DB delete failed: ${error.message}`);

  if (row.storage_path) {
    try {
      const { error: rmError } = await supabase.storage
        .from(row.bucket || cfg.bucket)
        .remove([row.storage_path]);
      if (rmError) {
        fileLogger.warn(`Storage delete failed for ${row.storage_path}: ${rmError.message}`);
      }
    } catch (err: unknown) {
      fileLogger.warn(
        `Storage delete failed for ${row.storage_path}: ${err instanceof Error ? err.message : "unknown"}`
      );
    }
  }

  // Delete from Gemini Files API
  if (row.gemini_file_name) {
    try {
      const ai = getGenAIClient();
      await ai.files.delete({ name: row.gemini_file_name });
    } catch (err: unknown) {
      fileLogger.warn(
        `Gemini delete failed for ${row.gemini_file_name}: ${err instanceof Error ? err.message : "unknown"}`
      );
    }
  }

  return { ok: true };
}

/**
 * Delete all files in a conversation.
 */
export async function deleteFilesByConversation(
  userId: string,
  conversationId: string
): Promise<{ ok: boolean; deleted: number }> {
  const supabase = getSupabaseAdmin();
  const cfg = getFilesConfig();

  const { data: rows, error } = await supabase
    .from("files")
    .select("id,storage_path,bucket,gemini_file_name")
    .eq("conversation_id", conversationId)
    .eq("user_id", userId);

  if (error) throw new DatabaseError(`List files for delete failed: ${error.message}`);

  const files = (rows || []) as Array<{
    id: string;
    storage_path?: string;
    bucket?: string;
    gemini_file_name?: string;
  }>;

  // Delete DB records first so failed DB delete does not orphan metadata without storage
  const { error: delError } = await supabase
    .from("files")
    .delete()
    .eq("conversation_id", conversationId)
    .eq("user_id", userId);

  if (delError) throw new DatabaseError(`DB delete failed: ${delError.message}`);

  // Batch delete from Supabase Storage grouped by each row's actual bucket
  const byBucket = new Map<string, string[]>();
  for (const f of files) {
    if (f.storage_path) {
      const bucket = f.bucket || cfg.bucket;
      const list = byBucket.get(bucket);
      if (list) {
        list.push(f.storage_path);
      } else {
        byBucket.set(bucket, [f.storage_path]);
      }
    }
  }

  for (const [bucket, paths] of byBucket) {
    try {
      const { error: rmError } = await supabase.storage.from(bucket).remove(paths);
      if (rmError) {
        fileLogger.warn(`Batch storage delete failed for bucket ${bucket}: ${rmError.message}`);
      }
    } catch (err: unknown) {
      fileLogger.warn(
        `Batch storage delete failed for bucket ${bucket}: ${err instanceof Error ? err.message : "unknown"}`
      );
    }
  }

  // Delete from Gemini only when at least one file has a Gemini reference
  const geminiFiles = files.filter((f) => Boolean(f.gemini_file_name));
  if (geminiFiles.length > 0) {
    const ai = getGenAIClient();
    for (const f of geminiFiles) {
      if (f.gemini_file_name) {
        try {
          await ai.files.delete({ name: f.gemini_file_name });
        } catch {
          /* ignore */
        }
      }
    }
  }

  return { ok: true, deleted: files.length };
}

/**
 * Create a signed URL for downloading/previewing a file from Supabase Storage.
 */
export async function createSignedUrl({ userId, id }: GetFileParams): Promise<{
  signedUrl: string;
  filename: string;
  mimeType: string;
}> {
  const supabase = getSupabaseAdmin();
  const row = await getFile({ userId, id });
  const cfg = getFilesConfig();

  if (!row.storage_path) throw new ValidationError("File has no storage path");

  const mustForceDownload = shouldNeutralizeStorageFile(row.mime_type, row.filename);
  const { data, error } = mustForceDownload
    ? await supabase.storage
        .from(row.bucket || cfg.bucket)
        .createSignedUrl(row.storage_path, cfg.signedUrlSeconds, { download: row.filename })
    : await supabase.storage
        .from(row.bucket || cfg.bucket)
        .createSignedUrl(row.storage_path, cfg.signedUrlSeconds);

  if (error) throw new DatabaseError(`Signed URL failed: ${error.message}`);
  if (!data?.signedUrl) throw new DatabaseError("Signed URL missing");

  return {
    signedUrl: data.signedUrl,
    filename: row.filename,
    mimeType: row.mime_type,
  };
}

/**
 * Download file bytes from Supabase Storage.
 */
export async function downloadFileBytes({
  userId,
  id,
}: GetFileParams): Promise<{ row: FileRow; bytes: Buffer }> {
  const supabase = getSupabaseAdmin();
  const row = await getFile({ userId, id });
  const cfg = getFilesConfig();

  if (!row.storage_path) throw new ValidationError("File has no storage path");

  const { data, error } = await supabase.storage
    .from(row.bucket || cfg.bucket)
    .download(row.storage_path);

  if (error) throw new DatabaseError(`Download failed: ${error.message}`);
  if (!data) throw new DatabaseError("Download returned no data");

  const bytes = Buffer.from(await data.arrayBuffer());
  return { row, bytes };
}

// ============================================
// BATCH DOWNLOAD (ported from legacy batchDownloadAttachments)
// ============================================

/**
 * Download multiple files with concurrency control.
 */
export async function batchDownloadFiles({
  userId,
  rows,
  concurrency = 3,
}: {
  userId: string;
  rows: FileRow[];
  concurrency?: number;
}): Promise<Array<{ row: FileRow; bytes: Uint8Array | null }>> {
  const results: Array<{ row: FileRow; bytes: Uint8Array | null }> = [];

  for (let i = 0; i < rows.length; i += concurrency) {
    const batch = rows.slice(i, i + concurrency);
    const batchResults = await Promise.allSettled(
      batch.map(async (row) => {
        try {
          const { bytes } = await downloadFileBytes({ userId, id: row.id });
          return { row, bytes: new Uint8Array(bytes) };
        } catch {
          return { row, bytes: null };
        }
      })
    );

    for (const result of batchResults) {
      if (result.status === "fulfilled") {
        results.push(result.value);
      }
    }
  }

  return results;
}

// ============================================
// CLEANUP (TTL enforcement)
// ============================================

/**
 * Delete expired files (called by cron job).
 * Processes in batches of 200, up to 10 iterations.
 */
export async function cleanupExpiredFiles(): Promise<CleanupResult> {
  const supabase = getSupabaseAdmin();
  const cfg = getFilesConfig();
  let totalDeleted = 0;
  let totalErrors = 0;

  for (let i = 0; i < 10; i++) {
    const { data: rows, error } = await supabase
      .from("files")
      .select("id,storage_path,bucket,gemini_file_name")
      .lte("expires_at", new Date().toISOString())
      .limit(200);

    if (error) {
      fileLogger.error(`Cleanup query failed: ${error.message}`);
      totalErrors++;
      break;
    }

    if (!rows || rows.length === 0) break;

    const files = rows as Array<{
      id: string;
      storage_path?: string;
      bucket?: string;
      gemini_file_name?: string;
    }>;

    // Group expired files by bucket so DB deletion only commits for files whose storage removal succeeded
    const deletableFiles = files.filter((f) => !f.storage_path);
    const byBucket = new Map<string, typeof files>();
    for (const f of files) {
      if (f.storage_path) {
        const bucket = f.bucket || cfg.bucket;
        const list = byBucket.get(bucket);
        if (list) {
          list.push(f);
        } else {
          byBucket.set(bucket, [f]);
        }
      }
    }

    for (const [bucket, bucketFiles] of byBucket) {
      const paths = bucketFiles.map((f) => f.storage_path!).filter(Boolean);
      try {
        const { error: rmError } = await supabase.storage.from(bucket).remove(paths);
        if (rmError) {
          fileLogger.warn(`Cleanup storage delete failed for bucket ${bucket}: ${rmError.message}`);
          totalErrors++;
        } else {
          deletableFiles.push(...bucketFiles);
        }
      } catch (err: unknown) {
        fileLogger.warn(
          `Cleanup storage delete failed for bucket ${bucket}: ${err instanceof Error ? err.message : "unknown"}`
        );
        totalErrors++;
      }
    }

    if (deletableFiles.length === 0) {
      break;
    }

    // Delete from Gemini only for files confirmed safe to drop
    const geminiFiles = deletableFiles.filter((f) => Boolean(f.gemini_file_name));
    if (geminiFiles.length > 0) {
      const ai = getGenAIClient();
      for (const f of geminiFiles) {
        if (f.gemini_file_name) {
          try {
            await ai.files.delete({ name: f.gemini_file_name });
          } catch {
            /* ignore - Gemini may have already auto-deleted */
          }
        }
      }
    }

    // Delete confirmed DB records
    const ids = deletableFiles.map((f) => f.id);
    const { error: delError } = await supabase.from("files").delete().in("id", ids);

    if (delError) {
      fileLogger.error(`Cleanup DB delete failed: ${delError.message}`);
      totalErrors++;
      break;
    }

    totalDeleted += deletableFiles.length;
    fileLogger.info(`Cleanup iteration ${i + 1}: deleted ${deletableFiles.length} files`);

    if (files.length < 200) break; // Last batch
  }

  fileLogger.info(`Cleanup complete: deleted=${totalDeleted}, errors=${totalErrors}`);
  return { deleted: totalDeleted, errors: totalErrors };
}
