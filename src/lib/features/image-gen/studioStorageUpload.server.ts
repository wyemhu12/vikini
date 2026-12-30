import type { SupabaseClient } from "@supabase/supabase-js";
import { ATTACHMENT_SIGNED_URL_TTL_SECONDS } from "@/lib/core/storageSigning.server";
import { removeOwnedStoragePaths } from "@/lib/core/storageCleanup";
import { AppError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import { REFERENCE_IMAGE_BUCKET } from "./referenceImageStorage";

const uploadLogger = logger.withContext("studioStorageUpload");
const SIGNED_URL_EXPIRY_SECONDS = ATTACHMENT_SIGNED_URL_TTL_SECONDS;

function isStorageSizeLimitError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("413") ||
    lower.includes("maximum allowed size") ||
    lower.includes("payload too large") ||
    lower.includes("entity too large")
  );
}

export async function uploadAndSignAsset(params: {
  supabase: SupabaseClient;
  userId: string;
  conversationId: string;
  prefix: string;
  ext: string;
  buffer: Buffer;
  contentType: string;
  downloadFilename?: string;
  uploadedPaths: string[];
}): Promise<{ storagePath: string; signedUrl: string }> {
  const { supabase, userId, conversationId, prefix, ext, buffer, contentType, downloadFilename } =
    params;
  const uuid = crypto.randomUUID();
  const storagePath = `${userId}/${conversationId}/${prefix}-${uuid}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(REFERENCE_IMAGE_BUCKET)
    .upload(storagePath, buffer, { contentType, upsert: false });

  if (uploadError) {
    const errMsg = uploadError.message || "Upload failed";
    if (isStorageSizeLimitError(errMsg)) {
      throw new AppError(
        "Output asset exceeds storage file size limit (try JPEG for 8K or increase Supabase bucket limit).",
        413,
        "OUTPUT_TOO_LARGE"
      );
    }
    throw new AppError(`Failed to upload generated asset: ${errMsg}`, 500, "STORAGE_UPLOAD_FAILED");
  }

  params.uploadedPaths.push(storagePath);

  const signOptions = downloadFilename ? { download: downloadFilename } : undefined;
  const { data: signedData, error: signedError } = await supabase.storage
    .from(REFERENCE_IMAGE_BUCKET)
    .createSignedUrl(storagePath, SIGNED_URL_EXPIRY_SECONDS, signOptions);

  if (signedError || !signedData?.signedUrl) {
    uploadLogger.error("Failed to create signed URL for generated asset:", {
      storagePath,
      error: signedError?.message || "Missing signedUrl",
    });
    throw new AppError(
      `Failed to sign generated asset URL: ${signedError?.message || "Missing signed URL"}`,
      500,
      "STORAGE_SIGN_FAILED"
    );
  }

  return { storagePath, signedUrl: signedData.signedUrl };
}

export async function rollbackUploadedAndSaved(
  supabase: SupabaseClient,
  userId: string,
  uploadedPaths: string[],
  savedMessageIds: string[]
): Promise<void> {
  if (savedMessageIds.length > 0) {
    try {
      const { error } = await supabase.from("messages").delete().in("id", savedMessageIds);
      if (error) {
        uploadLogger.error("Rollback DB delete failed:", error);
      }
    } catch (err: unknown) {
      uploadLogger.error("Rollback DB delete threw:", err);
    }
  }
  if (uploadedPaths.length > 0) {
    await removeOwnedStoragePaths(supabase, userId, uploadedPaths);
  }
}
