import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "./supabase.server";
import { logger } from "@/lib/utils/logger";

const signingLogger = logger.withContext("storageSigning");

export const ATTACHMENTS_BUCKET = "attachments" as const;
export const ATTACHMENT_SIGNED_URL_TTL_SECONDS = 3600 as const;
export const SVG_DOWNLOAD_FILENAME = "vikini-layered.svg" as const;

const ATTACHMENTS_URL_PATH_REGEX = /\/storage\/v1\/object\/(?:public|sign)\/attachments\/([^?#]+)/i;
const ATTACHMENTS_URL_DETECT_REGEX = /\/storage\/v1\/object\/(?:public|sign)\/attachments\//i;

export interface SignedUrlRequest {
  storagePath: string;
  download?: string;
}

export interface ResignableLayerAsset {
  storagePath?: string;
  url?: string;
}

export interface ResignableSourceAsset {
  storagePath?: string;
  url?: string;
}

export interface ResignableSvgAsset {
  storagePath?: string;
  downloadUrl?: string;
}

export interface ResignableGalleryItem {
  url: string;
  storagePath?: string;
  sourceAsset?: ResignableSourceAsset;
  layers?: ResignableLayerAsset[];
  svgAsset?: ResignableSvgAsset;
}

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

export function getSignedAssetMapKey(storagePath: string, download?: string): string {
  return download ? `download:${download}:${storagePath}` : storagePath;
}

export function isAttachmentsStorageUrl(url: unknown): boolean {
  return typeof url === "string" && ATTACHMENTS_URL_DETECT_REGEX.test(url);
}

export function isOwnedAttachmentStoragePath(
  storagePath: unknown,
  userId: string
): storagePath is string {
  if (typeof storagePath !== "string" || typeof userId !== "string") return false;
  const normalizedUser = userId.trim().toLowerCase();
  if (!normalizedUser) return false;
  const trimmed = storagePath.trim();
  if (
    !trimmed ||
    trimmed.startsWith("/") ||
    hasControlChar(trimmed) ||
    trimmed.includes("\\") ||
    trimmed.includes("..")
  ) {
    return false;
  }
  const ownerPrefix = `${normalizedUser}/`;
  return trimmed.startsWith(ownerPrefix) && trimmed.length > ownerPrefix.length;
}

export function extractAttachmentStoragePathFromUrl(url: unknown): string | undefined {
  if (typeof url !== "string" || !url) return undefined;
  const match = ATTACHMENTS_URL_PATH_REGEX.exec(url);
  const rawEncoded = match?.[1];
  if (!rawEncoded) return undefined;
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawEncoded);
  } catch {
    return undefined;
  }
  const trimmed = decoded.trim();
  if (
    !trimmed ||
    trimmed.startsWith("/") ||
    hasControlChar(trimmed) ||
    trimmed.includes("\\") ||
    trimmed.includes("..")
  ) {
    return undefined;
  }
  return trimmed;
}

export function resolveOwnedAttachmentPath(
  userId: string,
  explicitPath: unknown,
  fallbackUrl?: unknown
): string | undefined {
  if (typeof explicitPath === "string" && explicitPath.trim().length > 0) {
    const trimmed = explicitPath.trim();
    return isOwnedAttachmentStoragePath(trimmed, userId) ? trimmed : undefined;
  }
  const extracted = extractAttachmentStoragePathFromUrl(fallbackUrl);
  if (!extracted) return undefined;
  return isOwnedAttachmentStoragePath(extracted, userId) ? extracted : undefined;
}

interface StorageBucketClient {
  createSignedUrl: (
    path: string,
    expiresIn: number,
    options?: { download?: string | boolean }
  ) => Promise<{ data: { signedUrl?: string | null } | null; error: unknown }>;
  createSignedUrls?: (
    paths: string[],
    expiresIn: number
  ) => Promise<{
    data: Array<{ path?: string | null; signedUrl?: string | null; error?: unknown }> | null;
    error: unknown;
  }>;
}

export async function createBatchSignedAttachmentUrls(
  supabase: SupabaseClient,
  userId: string,
  requests: ReadonlyArray<SignedUrlRequest>
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  if (requests.length === 0) return result;

  const inlineSet = new Set<string>();
  const downloadDedup = new Map<string, { storagePath: string; download: string }>();

  for (const req of requests) {
    if (!isOwnedAttachmentStoragePath(req.storagePath, userId)) continue;
    const cleanPath = req.storagePath.trim();
    if (req.download) {
      const key = getSignedAssetMapKey(cleanPath, req.download);
      if (!downloadDedup.has(key)) {
        downloadDedup.set(key, { storagePath: cleanPath, download: req.download });
      }
    } else {
      inlineSet.add(cleanPath);
    }
  }

  const inlinePaths = Array.from(inlineSet);
  if (inlinePaths.length === 0 && downloadDedup.size === 0) return result;

  const bucket = supabase.storage.from(ATTACHMENTS_BUCKET) as unknown as StorageBucketClient;

  // 1. Inline assets: prefer 1-RTT batch createSignedUrls, fallback to per-path createSignedUrl
  if (inlinePaths.length > 0) {
    if (typeof bucket.createSignedUrls === "function") {
      try {
        const { data, error } = await bucket.createSignedUrls(
          inlinePaths,
          ATTACHMENT_SIGNED_URL_TTL_SECONDS
        );
        if (error) {
          signingLogger.warn("Batch createSignedUrls failed:", error);
        } else if (Array.isArray(data)) {
          for (const entry of data) {
            if (entry.path && entry.signedUrl && !entry.error) {
              result.set(getSignedAssetMapKey(entry.path), entry.signedUrl);
            }
          }
        }
      } catch (err: unknown) {
        signingLogger.warn("Batch createSignedUrls threw:", err);
      }
    } else {
      await Promise.all(
        inlinePaths.map(async (storagePath) => {
          try {
            const { data, error } = await bucket.createSignedUrl(
              storagePath,
              ATTACHMENT_SIGNED_URL_TTL_SECONDS
            );
            if (error || !data?.signedUrl) {
              signingLogger.warn("Failed to sign attachment path:", { storagePath, error });
              return;
            }
            result.set(getSignedAssetMapKey(storagePath), data.signedUrl);
          } catch (err: unknown) {
            signingLogger.warn("createSignedUrl threw:", { storagePath, err });
          }
        })
      );
    }
  }

  // 2. Download assets (e.g. SVG): ALWAYS sign individually with { download } to prevent Stored XSS
  if (downloadDedup.size > 0) {
    await Promise.all(
      Array.from(downloadDedup.entries()).map(async ([mapKey, item]) => {
        try {
          const { data, error } = await bucket.createSignedUrl(
            item.storagePath,
            ATTACHMENT_SIGNED_URL_TTL_SECONDS,
            { download: item.download }
          );
          if (error || !data?.signedUrl) {
            signingLogger.warn("Failed to sign download attachment:", {
              storagePath: item.storagePath,
              download: item.download,
              error,
            });
            return;
          }
          result.set(mapKey, data.signedUrl);
        } catch (err: unknown) {
          signingLogger.warn("createSignedUrl (download) threw:", {
            storagePath: item.storagePath,
            err,
          });
        }
      })
    );
  }

  return result;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function shouldManageAssetUrl(explicitPath: unknown, rawUrl: unknown): boolean {
  const hasExplicit = typeof explicitPath === "string" && explicitPath.trim().length > 0;
  return hasExplicit || isAttachmentsStorageUrl(rawUrl);
}

function applySignedUrl(
  signedMap: Map<string, string>,
  userId: string,
  explicitPath: unknown,
  rawUrl: unknown,
  download?: string
): string | undefined {
  if (!shouldManageAssetUrl(explicitPath, rawUrl)) {
    return typeof rawUrl === "string" ? rawUrl : undefined;
  }
  const ownedPath = resolveOwnedAttachmentPath(userId, explicitPath, rawUrl);
  if (!ownedPath) return "";
  return signedMap.get(getSignedAssetMapKey(ownedPath, download)) ?? "";
}

function collectRequest(
  requests: SignedUrlRequest[],
  userId: string,
  explicitPath: unknown,
  rawUrl: unknown,
  download?: string
): void {
  if (!shouldManageAssetUrl(explicitPath, rawUrl)) return;
  const ownedPath = resolveOwnedAttachmentPath(userId, explicitPath, rawUrl);
  if (!ownedPath) return;
  requests.push(download ? { storagePath: ownedPath, download } : { storagePath: ownedPath });
}

export async function resignMessageImageUrls<T extends { meta?: Record<string, unknown> }>(
  messages: T[],
  userId: string,
  supabase?: SupabaseClient
): Promise<T[]> {
  if (messages.length === 0) return messages;

  const requests: SignedUrlRequest[] = [];
  let hasManagedField = false;

  for (const msg of messages) {
    const meta = asRecord(msg.meta);
    if (!meta) continue;

    const attachment = asRecord(meta.attachment);
    const sourceAsset = asRecord(meta.sourceAsset);
    const svgAsset = asRecord(meta.svgAsset);
    const layers = Array.isArray(meta.layers) ? meta.layers : undefined;
    const generatedImages = Array.isArray(meta.generatedImages) ? meta.generatedImages : undefined;

    const primaryExplicit = attachment?.storagePath ?? meta.storagePath;
    if (shouldManageAssetUrl(primaryExplicit, meta.imageUrl)) {
      hasManagedField = true;
      collectRequest(requests, userId, primaryExplicit, meta.imageUrl);
    }
    if (attachment && shouldManageAssetUrl(attachment.storagePath, attachment.url)) {
      hasManagedField = true;
      collectRequest(requests, userId, attachment.storagePath, attachment.url);
    }
    if (sourceAsset && shouldManageAssetUrl(sourceAsset.storagePath, sourceAsset.url)) {
      hasManagedField = true;
      collectRequest(requests, userId, sourceAsset.storagePath, sourceAsset.url);
    }
    if (svgAsset && shouldManageAssetUrl(svgAsset.storagePath, svgAsset.downloadUrl)) {
      hasManagedField = true;
      collectRequest(
        requests,
        userId,
        svgAsset.storagePath,
        svgAsset.downloadUrl,
        SVG_DOWNLOAD_FILENAME
      );
    }
    if (layers) {
      for (const rawLayer of layers) {
        const layer = asRecord(rawLayer);
        if (layer && shouldManageAssetUrl(layer.storagePath, layer.url)) {
          hasManagedField = true;
          collectRequest(requests, userId, layer.storagePath, layer.url);
        }
      }
    }
    if (generatedImages) {
      for (const rawImg of generatedImages) {
        const img = asRecord(rawImg);
        if (img && shouldManageAssetUrl(img.storagePath, img.url)) {
          hasManagedField = true;
          collectRequest(requests, userId, img.storagePath, img.url);
        }
      }
    }
  }

  // Short-circuit: 0 Supabase calls when no message carries managed attachment URLs/paths
  if (!hasManagedField) return messages;

  const signedMap =
    requests.length > 0
      ? await createBatchSignedAttachmentUrls(supabase ?? getSupabaseAdmin(), userId, requests)
      : new Map<string, string>();

  return messages.map((msg) => {
    const meta = asRecord(msg.meta);
    if (!meta) return msg;

    const attachment = asRecord(meta.attachment);
    const sourceAsset = asRecord(meta.sourceAsset);
    const svgAsset = asRecord(meta.svgAsset);
    const layers = Array.isArray(meta.layers) ? meta.layers : undefined;
    const generatedImages = Array.isArray(meta.generatedImages) ? meta.generatedImages : undefined;

    let changed = false;
    const nextMeta: Record<string, unknown> = { ...meta };

    const primaryExplicit = attachment?.storagePath ?? meta.storagePath;
    if (shouldManageAssetUrl(primaryExplicit, meta.imageUrl)) {
      nextMeta.imageUrl = applySignedUrl(signedMap, userId, primaryExplicit, meta.imageUrl);
      changed = true;
    }

    if (attachment && shouldManageAssetUrl(attachment.storagePath, attachment.url)) {
      nextMeta.attachment = {
        ...attachment,
        url: applySignedUrl(signedMap, userId, attachment.storagePath, attachment.url),
      };
      changed = true;
    }

    if (sourceAsset && shouldManageAssetUrl(sourceAsset.storagePath, sourceAsset.url)) {
      nextMeta.sourceAsset = {
        ...sourceAsset,
        url: applySignedUrl(signedMap, userId, sourceAsset.storagePath, sourceAsset.url),
      };
      changed = true;
    }

    if (svgAsset && shouldManageAssetUrl(svgAsset.storagePath, svgAsset.downloadUrl)) {
      nextMeta.svgAsset = {
        ...svgAsset,
        downloadUrl: applySignedUrl(
          signedMap,
          userId,
          svgAsset.storagePath,
          svgAsset.downloadUrl,
          SVG_DOWNLOAD_FILENAME
        ),
      };
      changed = true;
    }

    if (layers) {
      let layerChanged = false;
      const nextLayers = layers.map((rawLayer) => {
        const layer = asRecord(rawLayer);
        if (!layer || !shouldManageAssetUrl(layer.storagePath, layer.url)) return rawLayer;
        layerChanged = true;
        return {
          ...layer,
          url: applySignedUrl(signedMap, userId, layer.storagePath, layer.url),
        };
      });
      if (layerChanged) {
        nextMeta.layers = nextLayers;
        changed = true;
      }
    }

    if (generatedImages) {
      let genChanged = false;
      const nextGenerated = generatedImages.map((rawImg) => {
        const img = asRecord(rawImg);
        if (!img || !shouldManageAssetUrl(img.storagePath, img.url)) return rawImg;
        genChanged = true;
        return {
          ...img,
          url: applySignedUrl(signedMap, userId, img.storagePath, img.url),
        };
      });
      if (genChanged) {
        nextMeta.generatedImages = nextGenerated;
        changed = true;
      }
    }

    return changed ? { ...msg, meta: nextMeta } : msg;
  });
}

export async function resignGalleryItems<T extends ResignableGalleryItem>(
  items: T[],
  userId: string,
  supabase?: SupabaseClient
): Promise<T[]> {
  if (items.length === 0) return items;

  const requests: SignedUrlRequest[] = [];
  let hasManagedField = false;

  for (const item of items) {
    if (shouldManageAssetUrl(item.storagePath, item.url)) {
      hasManagedField = true;
      collectRequest(requests, userId, item.storagePath, item.url);
    }
    if (
      item.sourceAsset &&
      shouldManageAssetUrl(item.sourceAsset.storagePath, item.sourceAsset.url)
    ) {
      hasManagedField = true;
      collectRequest(requests, userId, item.sourceAsset.storagePath, item.sourceAsset.url);
    }
    if (
      item.svgAsset &&
      shouldManageAssetUrl(item.svgAsset.storagePath, item.svgAsset.downloadUrl)
    ) {
      hasManagedField = true;
      collectRequest(
        requests,
        userId,
        item.svgAsset.storagePath,
        item.svgAsset.downloadUrl,
        SVG_DOWNLOAD_FILENAME
      );
    }
    if (Array.isArray(item.layers)) {
      for (const layer of item.layers) {
        if (shouldManageAssetUrl(layer.storagePath, layer.url)) {
          hasManagedField = true;
          collectRequest(requests, userId, layer.storagePath, layer.url);
        }
      }
    }
  }

  if (!hasManagedField) return items;

  const signedMap =
    requests.length > 0
      ? await createBatchSignedAttachmentUrls(supabase ?? getSupabaseAdmin(), userId, requests)
      : new Map<string, string>();

  return items.map((item) => {
    let changed = false;
    const nextItem: ResignableGalleryItem = { ...item };

    if (shouldManageAssetUrl(item.storagePath, item.url)) {
      nextItem.url = applySignedUrl(signedMap, userId, item.storagePath, item.url) ?? "";
      changed = true;
    }

    if (
      item.sourceAsset &&
      shouldManageAssetUrl(item.sourceAsset.storagePath, item.sourceAsset.url)
    ) {
      nextItem.sourceAsset = {
        ...item.sourceAsset,
        url: applySignedUrl(signedMap, userId, item.sourceAsset.storagePath, item.sourceAsset.url),
      };
      changed = true;
    }

    if (
      item.svgAsset &&
      shouldManageAssetUrl(item.svgAsset.storagePath, item.svgAsset.downloadUrl)
    ) {
      nextItem.svgAsset = {
        ...item.svgAsset,
        downloadUrl: applySignedUrl(
          signedMap,
          userId,
          item.svgAsset.storagePath,
          item.svgAsset.downloadUrl,
          SVG_DOWNLOAD_FILENAME
        ),
      };
      changed = true;
    }

    if (Array.isArray(item.layers)) {
      let layerChanged = false;
      const nextLayers = item.layers.map((layer) => {
        if (!shouldManageAssetUrl(layer.storagePath, layer.url)) return layer;
        layerChanged = true;
        return {
          ...layer,
          url: applySignedUrl(signedMap, userId, layer.storagePath, layer.url),
        };
      });
      if (layerChanged) {
        nextItem.layers = nextLayers;
        changed = true;
      }
    }

    return changed ? (nextItem as T) : item;
  });
}
