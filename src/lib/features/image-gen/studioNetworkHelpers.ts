import type { BatchQuotaInfo } from "./core/types";
import {
  ACTIVE_IMAGE_MODEL_IDS,
  DEFAULT_NB2_BACKUP_MODEL,
  type ActiveImageModelId,
} from "./modelCapabilities";
import { STUDIO_REF_IMAGE_MAX_BYTES } from "@/lib/features/files/uploadPresentation";
import type { TempStudioUploadPurpose } from "./referenceImageStorage";
import { resolveStudioFileMime } from "./studioMediaValidation";

export function buildVariationPrompt(originalPrompt: string): string {
  return `Create a variation of this image. Keep the same overall composition, style, and mood, but introduce subtle creative differences in details, colors, or perspective. Original description: ${originalPrompt}`;
}

export function readStoredApiKey(storageKey: string): string {
  try {
    return localStorage.getItem(storageKey) || "";
  } catch {
    return "";
  }
}

export interface ImageApiJsonPayload {
  success?: boolean;
  data?: unknown;
  error?: { message?: string } | string;
  [key: string]: unknown;
}

function parseErrorMsgFromPayload(
  parsed: ImageApiJsonPayload | null,
  status: number,
  fallback: string,
  timeout?: string
): string {
  const rawErr = parsed?.error;
  const errMsg =
    typeof rawErr === "string"
      ? rawErr.trim()
      : rawErr && typeof rawErr === "object" && typeof rawErr.message === "string"
        ? rawErr.message.trim()
        : "";
  if (errMsg) return errMsg;
  if (status === 504 && timeout) return timeout;
  return `${fallback} (HTTP ${status})`;
}

/**
 * Safely reads and parses a JSON response from image API routes.
 * Never throws raw JSON SyntaxError on Vercel 502/503/504 plain-text/HTML bodies.
 */
export async function parseImageApiResponse(
  response: Response,
  fallbackError: string,
  timeoutError?: string
): Promise<ImageApiJsonPayload> {
  let rawText = "";
  try {
    rawText = await response.text();
  } catch {
    rawText = "";
  }
  let parsed: ImageApiJsonPayload | null = null;
  if (rawText.trim().length > 0) {
    try {
      const candidate: unknown = JSON.parse(rawText);
      if (candidate && typeof candidate === "object" && !Array.isArray(candidate)) {
        parsed = candidate as ImageApiJsonPayload;
      }
    } catch {
      parsed = null;
    }
  }
  if (!response.ok) {
    throw new Error(parseErrorMsgFromPayload(parsed, response.status, fallbackError, timeoutError));
  }
  if (!parsed) throw new Error(fallbackError);
  return parsed;
}

export async function postGenerateImageRequest(
  body: Record<string, unknown>,
  apiKey: string,
  fallbackError: string
): Promise<ImageApiJsonPayload> {
  const response = await fetch("/api/generate-image", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": apiKey },
    body: JSON.stringify(body),
  });
  return parseImageApiResponse(response, fallbackError);
}

export class ReferenceImageUploadError extends Error {
  readonly code?: "UNSUPPORTED_MEDIA_TYPE" | "PAYLOAD_TOO_LARGE";

  constructor(message: string, code?: "UNSUPPORTED_MEDIA_TYPE" | "PAYLOAD_TOO_LARGE") {
    super(message);
    this.name = "ReferenceImageUploadError";
    this.code = code;
  }
}

interface SignedReferenceUploadItem {
  signedUrl: string;
  storagePath: string;
}

async function requestSignedReferenceUploads(
  files: readonly File[],
  conversationId: string,
  fallbackError: string,
  purpose?: TempStudioUploadPurpose
): Promise<SignedReferenceUploadItem[]> {
  const signRes = await fetch("/api/generate-image/reference-upload-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      conversationId,
      ...(purpose ? { purpose } : {}),
      files: files.map((f) => ({
        filename: f.name || "reference-image",
        mimeType: resolveStudioFileMime(f),
        sizeBytes: f.size,
      })),
    }),
  });
  const parsed = await parseImageApiResponse(signRes, fallbackError);
  const rawUploads = (parsed.data as { uploads?: unknown } | undefined)?.uploads;
  if (!Array.isArray(rawUploads) || rawUploads.length !== files.length) {
    throw new ReferenceImageUploadError(fallbackError);
  }
  return rawUploads as SignedReferenceUploadItem[];
}

/** Uploads 1..14 reference/base/mask/markup files directly to Supabase Storage (bypasses Vercel 4.5MB limit). */
export async function uploadReferenceImages(
  files: readonly File[],
  conversationId: string,
  fallbackError = "Failed to upload reference image",
  purpose?: TempStudioUploadPurpose
): Promise<string[]> {
  if (files.length === 0) return [];
  try {
    const uploads = await requestSignedReferenceUploads(
      files,
      conversationId,
      fallbackError,
      purpose
    );
    const storagePaths: string[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const item = uploads[i];
      if (!item?.signedUrl || !item?.storagePath) {
        throw new ReferenceImageUploadError(fallbackError);
      }
      const resolvedMime = resolveStudioFileMime(file);
      const putRes = await fetch(item.signedUrl, {
        method: "PUT",
        headers: {
          "Content-Type": resolvedMime || "application/octet-stream",
          "x-upsert": "false",
        },
        body: file,
      });
      if (!putRes.ok) {
        const errCode =
          putRes.status === 415
            ? "UNSUPPORTED_MEDIA_TYPE"
            : putRes.status === 413
              ? "PAYLOAD_TOO_LARGE"
              : undefined;
        throw new ReferenceImageUploadError(`${fallbackError} (HTTP ${putRes.status})`, errCode);
      }
      storagePaths.push(item.storagePath);
    }
    return storagePaths;
  } catch (err: unknown) {
    if (err instanceof ReferenceImageUploadError) throw err;
    throw new ReferenceImageUploadError(
      err instanceof Error && err.message ? err.message : fallbackError
    );
  }
}

export function resolveBatchFailureReason(
  results: readonly PromiseSettledResult<unknown>[],
  successCount: number,
  fallbackMessage = "Generation failed"
): Error | null {
  if (successCount > 0) return null;
  const rejected = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
  if (!rejected) return null;
  if (rejected.reason instanceof Error) return rejected.reason;
  return typeof rejected.reason === "string" && rejected.reason.trim()
    ? new Error(rejected.reason)
    : new Error(fallbackMessage);
}

const VARIATION_MIME_EXT = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
} as const;

function normalizeVariationMime(raw: string): keyof typeof VARIATION_MIME_EXT {
  const base = raw.split(";")[0]?.trim().toLowerCase() || "";
  if (base === "image/jpg" || base === "image/pjpeg") return "image/jpeg";
  if (base === "image/x-png") return "image/png";
  return Object.hasOwn(VARIATION_MIME_EXT, base)
    ? (base as keyof typeof VARIATION_MIME_EXT)
    : "image/png";
}

export async function requestImageVariation(params: {
  imageUrl: string;
  originalPrompt: string;
  conversationId: string;
  model: string;
  aspectRatio: string;
}): Promise<{ success?: boolean; [key: string]: unknown }> {
  const response = await fetch(params.imageUrl);
  if (!response.ok) throw new Error("Failed to fetch source image");
  const blob = await response.blob();
  if (blob.size <= 0) throw new Error("Failed to fetch source image");
  if (blob.size > STUDIO_REF_IMAGE_MAX_BYTES) {
    throw new ReferenceImageUploadError("Reference image exceeds 40MB limit");
  }
  const mime = normalizeVariationMime(blob.type || response.headers.get("content-type") || "");
  const file = new File([blob], `variation.${VARIATION_MIME_EXT[mime]}`, { type: mime });
  const refPaths = await uploadReferenceImages([file], params.conversationId, "Variation failed");
  const variationModel: ActiveImageModelId = (ACTIVE_IMAGE_MODEL_IDS as readonly string[]).includes(
    params.model
  )
    ? (params.model as ActiveImageModelId)
    : DEFAULT_NB2_BACKUP_MODEL;
  return postGenerateImageRequest(
    {
      prompt: buildVariationPrompt(params.originalPrompt),
      conversationId: params.conversationId,
      options: {
        model: variationModel,
        aspectRatio: params.aspectRatio,
        referenceImagePaths: refPaths,
      },
    },
    readStoredApiKey("vikini-gemini-key"),
    "Variation failed"
  );
}

export async function fetchStudioBatchQuota(
  onError?: (error: unknown) => void
): Promise<BatchQuotaInfo | null> {
  try {
    const res = await fetch("/api/batch-gen-quota");
    if (!res.ok) return null;
    const raw: unknown = await res.json();
    const candidate =
      typeof raw === "object" && raw !== null && "data" in raw
        ? (raw as { data?: unknown }).data
        : raw;
    if (typeof candidate !== "object" || candidate === null) return null;
    const p = candidate as Partial<BatchQuotaInfo>;
    if (
      typeof p.rank === "string" &&
      typeof p.maxBatchSize === "number" &&
      p.maxBatchSize > 0 &&
      typeof p.quotas === "object" &&
      p.quotas !== null
    ) {
      return p as BatchQuotaInfo;
    }
    return null;
  } catch (e: unknown) {
    onError?.(e);
    return null;
  }
}
