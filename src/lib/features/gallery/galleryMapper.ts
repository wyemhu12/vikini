// ============================================================================
// Gallery Data Mapping & Pagination Utilities
// ============================================================================

import {
  isLegacyImageModel,
  type ImageBackgroundMode,
  type ImageOutputMime,
  type ImageResolution,
  type StudioMode,
} from "@/lib/features/image-gen/modelCapabilities";
import type {
  StudioLayerAsset,
  StudioPerceptionMeta,
  StudioSourceAsset,
  StudioSvgAsset,
} from "@/lib/features/image-gen/core/types";

const VALID_STUDIO_MODES = new Set<StudioMode>([
  "create",
  "edit_mask",
  "upscale",
  "svg_layering",
  "layers",
  "perception",
]);

export interface GalleryMessageMeta {
  type?: string;
  imageUrl?: string;
  prompt?: string;
  editPrompt?: string;
  studioMode?: StudioMode;
  interactionId?: string;
  hasSvgOnlyPreview?: boolean;
  attachment?: { url?: string; storagePath?: string; mimeType?: string };
  svgAsset?: StudioSvgAsset;
  layers?: StudioLayerAsset[];
  perception?: StudioPerceptionMeta;
  sourceAsset?: StudioSourceAsset;
  originalOptions?: {
    aspectRatio?: string;
    resolution?: ImageResolution | string;
    mimeType?: ImageOutputMime;
    background?: ImageBackgroundMode;
    style?: string;
    model?: string;
  };
}

export interface GalleryMessageRow {
  id: string;
  content: string | null;
  role?: string;
  created_at: string;
  meta: GalleryMessageMeta | null;
}

export interface GalleryImageItem {
  id: string;
  url: string;
  prompt: string;
  createdAt: string;
  aspectRatio?: string;
  style?: string;
  model?: string;
  studioMode?: StudioMode;
  resolution?: string;
  mimeType?: ImageOutputMime;
  background?: ImageBackgroundMode;
  hasAlpha?: boolean;
  hasSvgOnlyPreview?: boolean;
  svgAsset?: StudioSvgAsset;
  layers?: StudioLayerAsset[];
  perception?: StudioPerceptionMeta;
  sourceAsset?: StudioSourceAsset;
  storagePath?: string;
  interactionId?: string;
  isLegacyModel?: boolean;
}

/**
 * Pure helper to determine canonical StudioMode for both NB3 and legacy gallery rows.
 */
export function inferGalleryStudioMode(meta: GalleryMessageMeta | null | undefined): StudioMode {
  if (meta?.studioMode && VALID_STUDIO_MODES.has(meta.studioMode)) {
    return meta.studioMode;
  }
  if (meta?.svgAsset?.storagePath) {
    return "svg_layering";
  }
  if (meta?.layers && meta.layers.length > 0) {
    return "layers";
  }
  if (meta?.perception?.type) {
    return "perception";
  }
  if (meta?.type === "image_edit") {
    return "edit_mask";
  }
  return "create";
}

const GCM_CIPHERTEXT_RE = /^[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$/i;
const CBC_CIPHERTEXT_RE = /^[0-9a-f]{32}:[0-9a-f]+$/i;

/**
 * Checks if a string matches the AES-256-GCM (24-hex:32-hex:hex) or
 * legacy AES-256-CBC (32-hex:hex) ciphertext format produced by encryption.ts.
 */
export function isCiphertextHex(value: string): boolean {
  return GCM_CIPHERTEXT_RE.test(value) || CBC_CIPHERTEXT_RE.test(value);
}

/**
 * Safely resolves message content:
 * - If plaintext (even containing colons like "Edited Image: ..."), returns it directly
 *   without calling decryptFn (which would return "" in happy-dom or throw on non-hex parts).
 * - If ciphertext hex, attempts decryption via decryptFn; on failure or empty result,
 *   returns "" so raw hex ciphertext never leaks to the UI.
 */
export function resolveMessageContent(
  content: string | null | undefined,
  decryptFn?: (cipher: string) => string
): string {
  if (!content) return "";
  if (isCiphertextHex(content)) {
    if (!decryptFn) return "";
    try {
      const plain = decryptFn(content);
      return plain || "";
    } catch {
      return "";
    }
  }
  return content;
}

/**
 * Paginates raw message rows fetched with `range(offset, offset + limit)` (up to limit + 1 rows)
 * and maps them into GalleryImageItem objects, preserving SVG-only records while filtering rows without image or SVG.
 */
export function paginateAndMapGalleryRows(
  rawRows: GalleryMessageRow[],
  limit: number,
  decryptFn?: (cipher: string) => string
): { images: GalleryImageItem[]; hasMore: boolean } {
  const hasMore = rawRows.length > limit;
  const items = hasMore ? rawRows.slice(0, limit) : rawRows;

  const images: GalleryImageItem[] = items
    .map((msg) => {
      const meta = msg.meta;
      const url = meta?.imageUrl || meta?.attachment?.url || "";
      const prompt =
        meta?.prompt || meta?.editPrompt || resolveMessageContent(msg.content, decryptFn) || "";
      const model = meta?.originalOptions?.model;
      const studioMode = inferGalleryStudioMode(meta);
      const hasSvgOnlyPreview = Boolean(
        meta?.hasSvgOnlyPreview || (!url && meta?.svgAsset?.storagePath)
      );
      const mimeType =
        meta?.originalOptions?.mimeType ??
        (meta?.attachment?.mimeType === "image/jpeg" || meta?.attachment?.mimeType === "image/png"
          ? meta.attachment.mimeType
          : undefined);
      const background = meta?.originalOptions?.background;
      const hasAlpha =
        background === "transparent" ||
        studioMode === "layers" ||
        Boolean(meta?.layers?.some((l) => Boolean(l.storagePath)));

      return {
        id: msg.id,
        url,
        prompt,
        createdAt: msg.created_at,
        aspectRatio: meta?.originalOptions?.aspectRatio,
        style: meta?.originalOptions?.style,
        model,
        studioMode,
        resolution: meta?.originalOptions?.resolution,
        mimeType,
        background,
        hasAlpha: hasAlpha || undefined,
        hasSvgOnlyPreview: hasSvgOnlyPreview || undefined,
        svgAsset: meta?.svgAsset,
        layers: meta?.layers,
        perception: meta?.perception,
        sourceAsset: meta?.sourceAsset,
        storagePath: meta?.attachment?.storagePath,
        interactionId: meta?.interactionId,
        isLegacyModel: model ? isLegacyImageModel(model) || undefined : undefined,
      };
    })
    .filter((img) => Boolean(img.url) || Boolean(img.svgAsset?.storagePath));

  return { images, hasMore };
}
