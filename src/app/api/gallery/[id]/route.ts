import { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { decryptText } from "@/lib/core/encryption";
import {
  extractMessageImageStoragePaths,
  filterUnreferencedUserStoragePaths,
  removeOwnedStoragePaths,
} from "@/lib/core/storageCleanup";
import {
  SVG_DOWNLOAD_FILENAME,
  createBatchSignedAttachmentUrls,
  getSignedAssetMapKey,
  isAttachmentsStorageUrl,
  resolveOwnedAttachmentPath,
  type SignedUrlRequest,
} from "@/lib/core/storageSigning.server";
import {
  paginateAndMapGalleryRows,
  type GalleryMessageMeta,
  type GalleryMessageRow,
} from "@/lib/features/gallery/galleryMapper";
import {
  ValidationError,
  NotFoundError,
  ForbiddenError,
  RateLimitError,
  AppError,
} from "@/lib/utils/errors";
import { success, errorFromAppError, error, rateLimitError } from "@/lib/utils/apiResponse";
import { logger } from "@/lib/utils/logger";

const routeLogger = logger.withContext("/api/gallery/[id]");
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function fetchOwnedMessage(
  supabase: SupabaseClient,
  messageId: string,
  userId: string,
  selectColumns: string
) {
  const { data: msg, error: fetchError } = await supabase
    .from("messages")
    .select(selectColumns)
    .eq("id", messageId)
    .single();

  if (fetchError || !msg) throw new NotFoundError("Message");
  const row = msg as unknown as { conversations: { user_id: string } };
  if (row.conversations.user_id !== userId) {
    throw new ForbiddenError("You don't have permission to access this message");
  }
  return msg as unknown as GalleryMessageRow & { conversation_id: string };
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { userId } = await requireApprovedUser();

    const rl = await consumeRateLimit(`gallery-detail:${userId}`);
    if (!rl.allowed) throw new RateLimitError("Too many gallery detail requests. Please wait.");

    const { id: messageId } = await params;
    if (!messageId || !UUID_REGEX.test(messageId)) {
      throw new ValidationError("Invalid message ID");
    }

    const supabase = getSupabaseAdmin();
    const msg = await fetchOwnedMessage(
      supabase,
      messageId,
      userId,
      `
        id,
        content,
        created_at,
        meta,
        conversation_id,
        conversations!messages_conversation_id_fkey!inner (
          user_id
        )
      `
    );

    const meta = (msg.meta ?? {}) as GalleryMessageMeta;
    const mapped = paginateAndMapGalleryRows([msg], 1, decryptText).images[0];
    if (!mapped) throw new NotFoundError("Gallery item");

    const requests: SignedUrlRequest[] = [];
    const primaryPath = resolveOwnedAttachmentPath(
      userId,
      meta.attachment?.storagePath,
      meta.imageUrl ?? meta.attachment?.url
    );
    const svgPath = resolveOwnedAttachmentPath(
      userId,
      meta.svgAsset?.storagePath,
      meta.svgAsset?.downloadUrl
    );
    const sourcePath = resolveOwnedAttachmentPath(
      userId,
      meta.sourceAsset?.storagePath,
      meta.sourceAsset?.url
    );
    if (primaryPath) requests.push({ storagePath: primaryPath });
    if (svgPath) requests.push({ storagePath: svgPath, download: SVG_DOWNLOAD_FILENAME });
    if (sourcePath) requests.push({ storagePath: sourcePath });
    const layerPaths = (meta.layers ?? []).map((layer) =>
      resolveOwnedAttachmentPath(userId, layer.storagePath, layer.url)
    );
    for (const lp of layerPaths) {
      if (lp) requests.push({ storagePath: lp });
    }

    const signedMap = await createBatchSignedAttachmentUrls(supabase, userId, requests);
    const primaryUrl = primaryPath ? signedMap.get(getSignedAssetMapKey(primaryPath)) : undefined;
    const svgUrl = svgPath
      ? signedMap.get(getSignedAssetMapKey(svgPath, SVG_DOWNLOAD_FILENAME))
      : undefined;
    const sourceUrl = sourcePath ? signedMap.get(getSignedAssetMapKey(sourcePath)) : undefined;

    const primaryManaged =
      Boolean(meta.attachment?.storagePath) ||
      isAttachmentsStorageUrl(meta.imageUrl ?? meta.attachment?.url);
    const resolvedPrimaryUrl = primaryManaged ? (primaryUrl ?? "") : mapped.url;

    const svgManaged =
      Boolean(meta.svgAsset?.storagePath) || isAttachmentsStorageUrl(meta.svgAsset?.downloadUrl);
    const sourceManaged =
      Boolean(meta.sourceAsset?.storagePath) || isAttachmentsStorageUrl(meta.sourceAsset?.url);

    const signedLayers = meta.layers?.map((layer, idx) => {
      const lp = layerPaths[idx];
      const layerManaged = Boolean(layer.storagePath) || isAttachmentsStorageUrl(layer.url);
      if (!layerManaged) return layer;
      const signed = lp ? signedMap.get(getSignedAssetMapKey(lp)) : undefined;
      return { ...layer, url: signed ?? "" };
    });

    const refreshedItem = {
      ...mapped,
      url: resolvedPrimaryUrl,
      svgAsset: mapped.svgAsset
        ? {
            ...mapped.svgAsset,
            downloadUrl: svgManaged ? (svgUrl ?? "") : mapped.svgAsset.downloadUrl,
          }
        : undefined,
      sourceAsset: mapped.sourceAsset
        ? {
            ...mapped.sourceAsset,
            url: sourceManaged ? (sourceUrl ?? "") : mapped.sourceAsset.url,
          }
        : undefined,
      layers: signedLayers,
    };

    return success({
      item: refreshedItem,
      signedAssets: {
        primaryUrl: refreshedItem.url || undefined,
        svgDownloadUrl: svgUrl,
        sourceUrl,
      },
    });
  } catch (err: unknown) {
    routeLogger.error("Get gallery detail error:", err);
    if (err instanceof AppError) return errorFromAppError(err);
    return error("Failed to fetch gallery item", 500);
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { userId } = await requireApprovedUser();

    const rl = await consumeRateLimit(`gallery-delete:${userId}`, { limit: 30, windowSeconds: 60 });
    if (!rl.allowed) {
      return rateLimitError("Too many gallery delete requests. Please wait.", rl.retryAfterSeconds);
    }

    const { id: messageId } = await params;
    if (!messageId || !UUID_REGEX.test(messageId)) {
      throw new ValidationError(!messageId ? "Missing message ID" : "Invalid message ID");
    }

    const supabase = getSupabaseAdmin();
    const msg = await fetchOwnedMessage(
      supabase,
      messageId,
      userId,
      `
        id,
        content,
        meta,
        conversation_id,
        conversations!messages_conversation_id_fkey!inner (
          user_id
        )
      `
    );

    const metaObj = (msg.meta && typeof msg.meta === "object" ? msg.meta : {}) as Record<
      string,
      unknown
    >;
    const msgType = typeof metaObj.type === "string" ? metaObj.type : undefined;
    let decryptedContent = "";
    if (typeof msg.content === "string" && msg.content.length > 0) {
      try {
        decryptedContent = decryptText(msg.content) || msg.content;
      } catch {
        decryptedContent = msg.content;
      }
    }
    const isMixedChatMessage =
      msgType !== "image_gen" && msgType !== "image_edit" && decryptedContent.trim().length > 0;

    // 3. DB mutation first so storage is never removed for a failed DB operation.
    // Mixed chat+image messages keep their conversation text while stripping image metadata.
    if (isMixedChatMessage) {
      const strippedMeta: Record<string, unknown> = { ...metaObj };
      delete strippedMeta.generatedImages;
      delete strippedMeta.imageUrl;
      delete strippedMeta.attachment;
      delete strippedMeta.prompt;
      delete strippedMeta.originalOptions;

      const { error: updateError } = await supabase
        .from("messages")
        .update({ meta: strippedMeta })
        .eq("id", messageId);
      if (updateError) throw updateError;
    } else {
      const { error: deleteError } = await supabase.from("messages").delete().eq("id", messageId);
      if (deleteError) throw deleteError;
    }

    // 4. Best-effort delete only unreferenced storage assets belonging to user (Branch-safe)
    const storagePaths = extractMessageImageStoragePaths(
      msg.meta as Parameters<typeof extractMessageImageStoragePaths>[0]
    );
    if (storagePaths.length > 0) {
      try {
        const unreferenced = await filterUnreferencedUserStoragePaths(
          supabase,
          userId,
          storagePaths
        );
        if (unreferenced.length > 0) {
          await removeOwnedStoragePaths(supabase, userId, unreferenced);
        }
      } catch (storageErr: unknown) {
        routeLogger.warn("Best-effort storage cleanup failed after DB delete:", storageErr);
      }
    }

    return success({ deleted: true });
  } catch (err: unknown) {
    routeLogger.error("Delete error:", err);
    if (err instanceof AppError) return errorFromAppError(err);
    return error("Failed to delete", 500);
  }
}
