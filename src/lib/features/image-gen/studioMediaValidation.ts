import {
  ALLOWED_STUDIO_DOCUMENT_MIME_TYPES,
  ALLOWED_STUDIO_IMAGE_MIME_TYPES,
  ALLOWED_STUDIO_VIDEO_MIME_TYPES,
  type AllowedStudioMediaMime,
} from "./mediaMagicBytes";
import {
  IMAGE_MODEL_CAPABILITIES,
  type ActiveImageModelId,
  type StudioMediaKind,
  type StudioMode,
} from "./modelCapabilities";

export const MAX_STUDIO_PDF_COUNT = 3;
export const MAX_STUDIO_VIDEO_COUNT = 2;

const EXT_TO_FALLBACK_MIME: Record<string, AllowedStudioMediaMime> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  pdf: "application/pdf",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
};

const IMAGE_SET = new Set<string>(ALLOWED_STUDIO_IMAGE_MIME_TYPES);
const VIDEO_SET = new Set<string>(ALLOWED_STUDIO_VIDEO_MIME_TYPES);
const DOC_SET = new Set<string>(ALLOWED_STUDIO_DOCUMENT_MIME_TYPES);

/** Resolves effective MIME type with extension fallback (notably `.mov` when browser leaves file.type empty). */
export function resolveStudioFileMime(file: { name: string; type: string }): string {
  const clean = (file.type || "").split(";")[0]?.trim().toLowerCase() || "";
  if (clean) {
    return clean;
  }
  const ext = file.name.split(".").pop()?.trim().toLowerCase() || "";
  return EXT_TO_FALLBACK_MIME[ext] ?? "";
}

export function isStudioImageFile(file: { name: string; type: string }): boolean {
  return IMAGE_SET.has(resolveStudioFileMime(file));
}

export function getStudioMediaKind(file: { name: string; type: string }): StudioMediaKind | null {
  const mime = resolveStudioFileMime(file);
  if (IMAGE_SET.has(mime)) return "image";
  if (DOC_SET.has(mime)) return "pdf";
  if (VIDEO_SET.has(mime)) return "video";
  return null;
}

export function toGeminiInteractionMediaMime(mimeType: string): string {
  const lower = mimeType.trim().toLowerCase();
  return lower === "video/quicktime" ? "video/mov" : lower;
}

export function getStudioModeMediaSupport(
  model: ActiveImageModelId,
  mode: StudioMode
): { allowImage: boolean; allowPdf: boolean; allowVideo: boolean } {
  const cap = IMAGE_MODEL_CAPABILITIES[model];
  const canUseDocs = mode === "create" || mode === "edit_mask" || mode === "svg_layering";
  const canUseVideo = mode === "create" || mode === "edit_mask";
  return {
    allowImage: cap.maxReferenceImages > 0,
    allowPdf: cap.supportsPdfReference && canUseDocs,
    allowVideo: cap.supportsVideoReference && canUseVideo,
  };
}

export function getAcceptedStudioMimeTypes(
  model: ActiveImageModelId,
  mode: StudioMode
): readonly string[] {
  const support = getStudioModeMediaSupport(model, mode);
  return [
    ...(support.allowImage ? ALLOWED_STUDIO_IMAGE_MIME_TYPES : []),
    ...(support.allowPdf ? ALLOWED_STUDIO_DOCUMENT_MIME_TYPES : []),
    ...(support.allowVideo ? ALLOWED_STUDIO_VIDEO_MIME_TYPES : []),
  ];
}

export interface ValidateMediaCountResult {
  pdfCount: number;
  videoCount: number;
  imageCount: number;
  pdfOverLimit: boolean;
  videoOverLimit: boolean;
  unsupportedImage: boolean;
  unsupportedPdf: boolean;
  unsupportedVideo: boolean;
}

export function inspectStudioMediaFiles(
  files: ReadonlyArray<{ name: string; type: string }>,
  model: ActiveImageModelId,
  mode: StudioMode
): ValidateMediaCountResult {
  const support = getStudioModeMediaSupport(model, mode);
  let pdfCount = 0;
  let videoCount = 0;
  let imageCount = 0;

  for (const file of files) {
    const kind = getStudioMediaKind(file);
    if (kind === "pdf") pdfCount += 1;
    else if (kind === "video") videoCount += 1;
    else if (kind === "image") imageCount += 1;
  }

  return {
    pdfCount,
    videoCount,
    imageCount,
    pdfOverLimit: pdfCount > MAX_STUDIO_PDF_COUNT,
    videoOverLimit: videoCount > MAX_STUDIO_VIDEO_COUNT,
    unsupportedImage: imageCount > 0 && !support.allowImage,
    unsupportedPdf: pdfCount > 0 && !support.allowPdf,
    unsupportedVideo: videoCount > 0 && !support.allowVideo,
  };
}

export function partitionCompatibleStudioFiles<T extends { name: string; type: string }>(
  files: readonly T[],
  model: ActiveImageModelId,
  mode: StudioMode
): { compatible: T[]; droppedCount: number } {
  const support = getStudioModeMediaSupport(model, mode);
  const compatible: T[] = [];
  let droppedCount = 0;

  for (const file of files) {
    const kind = getStudioMediaKind(file);
    if (kind === "image" && !support.allowImage) {
      droppedCount += 1;
      continue;
    }
    if (kind === "pdf" && !support.allowPdf) {
      droppedCount += 1;
      continue;
    }
    if (kind === "video" && !support.allowVideo) {
      droppedCount += 1;
      continue;
    }
    compatible.push(file);
  }

  return { compatible, droppedCount };
}
