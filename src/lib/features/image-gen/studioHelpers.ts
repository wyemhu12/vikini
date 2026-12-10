import type {
  BatchQuotaInfo,
  StudioGroundingMeta,
  StudioImageRecord as GeneratedImage,
  StudioLayerAsset,
  StudioPerceptionMeta,
  StudioSourceAsset,
  StudioSvgAsset,
} from "./core/types";
import {
  ACTIVE_IMAGE_MODEL_IDS,
  DEFAULT_NB2_BACKUP_MODEL,
  IMAGE_MODEL_CAPABILITIES,
  isActiveImageModelId,
  isLegacyImageModel,
  isResolutionSupportedByModel,
  type ActiveImageModelId,
  type ImageBackgroundMode,
  type ImageOutputMime,
  type ImageResolution,
  type ImageThinkingLevel,
  type LayersPreset,
  type PerceptionType,
  type SearchGroundingType,
  type StudioMode,
} from "./modelCapabilities";
import type { FrontendMessage } from "@/lib/features/chat/conversationListHelpers";
import { STUDIO_REF_IMAGE_MAX_BYTES } from "@/lib/features/files/uploadPresentation";

export type { BatchQuotaInfo, GeneratedImage };

export interface StudioErrorDisplay {
  message: string;
  suggestion?: string;
}

const ERROR_CLASSIFIERS: ReadonlyArray<{
  patterns: readonly string[];
  msgKey: string;
  sugKey: string;
}> = [
  {
    patterns: ["safety", "blocked"],
    msgKey: "studioErrorSafety",
    sugKey: "studioErrorSafetySuggestion",
  },
  {
    patterns: ["rate limit", "429", "too many"],
    msgKey: "studioErrorRateLimit",
    sugKey: "studioErrorRateLimitSuggestion",
  },
  {
    patterns: ["content policy", "recitation"],
    msgKey: "studioErrorContentPolicy",
    sugKey: "studioErrorContentPolicySuggestion",
  },
  {
    patterns: ["504", "timeout", "timed out", "gateway"],
    msgKey: "studioErrorTimeout",
    sugKey: "studioErrorTimeoutSuggestion",
  },
];

/** Classify raw error messages into user-friendly i18n messages + suggestions. */
export function classifyStudioError(
  errorMsg: string,
  t: (key: string) => string
): StudioErrorDisplay {
  const lower = errorMsg.toLowerCase();
  const match = ERROR_CLASSIFIERS.find((c) => c.patterns.some((p) => lower.includes(p)));
  if (match) return { message: t(match.msgKey), suggestion: t(match.sugKey) };
  if (lower.includes("40mb")) return { message: t("studioRefFileTooLarge") };
  return { message: errorMsg || t("studioGenerateFailed") };
}

/** Maps assistant image/SVG messages into reverse-chronological StudioImageRecord items. */
export function mapMessagesToGeneratedImages(
  messages: readonly FrontendMessage[]
): GeneratedImage[] {
  return messages
    .filter((msg) => {
      if (msg.role !== "assistant" || !msg.meta) return false;
      const svgAsset = msg.meta.svgAsset as { storagePath?: string } | undefined;
      return Boolean(msg.meta.imageUrl) || Boolean(svgAsset?.storagePath);
    })
    .map((msg) => {
      const meta = msg.meta!;
      const opts = (meta.originalOptions || {}) as Record<string, unknown>;
      const model = typeof opts.model === "string" ? opts.model : undefined;
      const svgAsset = meta.svgAsset as StudioSvgAsset | undefined;
      const url = typeof meta.imageUrl === "string" ? meta.imageUrl : "";
      const background = opts.background as ImageBackgroundMode | undefined;
      const layers = Array.isArray(meta.layers) ? (meta.layers as StudioLayerAsset[]) : undefined;
      return {
        id: msg.id,
        url,
        prompt: (meta.prompt as string | undefined) || msg.content || "Unknown prompt",
        studioMode: meta.studioMode as StudioMode | undefined,
        aspectRatio: opts.aspectRatio as string | undefined,
        resolution: opts.resolution as ImageResolution | undefined,
        mimeType: opts.mimeType as ImageOutputMime | undefined,
        background,
        thinkingLevel: opts.thinkingLevel as ImageThinkingLevel | undefined,
        style: opts.style as string | undefined,
        model,
        enhancer: opts.enhancer as boolean | undefined,
        originalPrompt: meta.originalPrompt as string | undefined,
        enhancedPrompt: meta.enhancedPrompt as string | undefined,
        isFavorite: !!meta.is_favorite,
        parentMessageId: meta.parentMessageId as string | undefined,
        editDepth: meta.editDepth as number | undefined,
        tags: Array.isArray(meta.tags) ? (meta.tags as string[]) : undefined,
        aiComment: meta.aiComment as string | undefined,
        thoughtSummary: meta.thoughtSummary as string | undefined,
        interactionId: meta.interactionId as string | undefined,
        hasAlpha: background === "transparent" || (layers && layers.length > 0) || undefined,
        hasSvgOnlyPreview:
          Boolean(meta.hasSvgOnlyPreview || (!url && svgAsset?.storagePath)) || undefined,
        svgAsset,
        layers,
        perception: meta.perception as StudioPerceptionMeta | undefined,
        sourceAsset: meta.sourceAsset as StudioSourceAsset | undefined,
        grounding: meta.grounding as StudioGroundingMeta | undefined,
        isLegacyModel: model ? isLegacyImageModel(model) || undefined : undefined,
        storagePath:
          ((meta.attachment as Record<string, unknown> | undefined)?.storagePath as
            | string
            | undefined) || (meta.storagePath as string | undefined),
      };
    })
    .reverse();
}

export function canSubmitStudioMode(params: {
  mode: StudioMode;
  prompt: string;
  inputImageCount: number;
}): boolean {
  const hasPrompt = params.prompt.trim().length > 0;
  switch (params.mode) {
    case "create":
    case "svg_layering":
      return hasPrompt;
    case "edit_mask":
      return hasPrompt && params.inputImageCount >= 1;
    case "upscale":
    case "layers":
    case "perception":
      return params.inputImageCount >= 1;
    default:
      return hasPrompt;
  }
}

export function buildFinalPrompt(prompt: string, negativePrompt: string): string {
  const trimmedNeg = negativePrompt.trim();
  return trimmedNeg ? `${prompt}\nDo NOT include: ${trimmedNeg}` : prompt;
}

export function estimateGenerationSeconds(model: string, numberOfImages: number): number {
  const perImageSec =
    model === "gemini-nano-banana-3" ? 22 : model === "gemini-nano-banana-2.1" ? 14 : 12;
  return perImageSec * Math.max(1, numberOfImages);
}

export function resolveApiKeyStorageKey(_model?: string): {
  storageKey: string;
  provider: "Gemini";
  requiresUserKey: boolean;
} {
  return { storageKey: "vikini-gemini-key", provider: "Gemini", requiresUserKey: false };
}

export function buildVariationPrompt(originalPrompt: string): string {
  return `Create a variation of this image. Keep the same overall composition, style, and mood, but introduce subtle creative differences in details, colors, or perspective. Original description: ${originalPrompt}`;
}

export function buildGenerateImageBody(params: {
  prompt: string;
  conversationId: string;
  model: string;
  mode?: Exclude<StudioMode, "edit_mask">;
  sourceStoragePath?: string;
  aspectRatio: string;
  resolution: string;
  mimeType?: ImageOutputMime;
  background?: ImageBackgroundMode;
  thinkingLevel?: ImageThinkingLevel;
  searchTypes?: SearchGroundingType[];
  layersPreset?: LayersPreset;
  targetLayerCount?: number;
  perceptionType?: PerceptionType;
  style: string;
  isEnhancerOn: boolean;
  referenceImagePaths?: string[];
  batchSize?: number;
}): Record<string, unknown> {
  const mode = params.mode ?? "create";
  const resolvedModel: ActiveImageModelId = isActiveImageModelId(params.model)
    ? params.model
    : DEFAULT_NB2_BACKUP_MODEL;
  const cap = IMAGE_MODEL_CAPABILITIES[resolvedModel];
  const canSetRes = isResolutionSupportedByModel(resolvedModel, params.resolution);
  const options: Record<string, unknown> = {
    model: params.model,
    aspectRatio: mode === "upscale" ? undefined : params.aspectRatio,
    resolution: canSetRes ? params.resolution : undefined,
    mimeType: cap.supportsLosslessPng ? params.mimeType : undefined,
    background: cap.supportsTransparent ? params.background : undefined,
    thinkingLevel: cap.supportedThinkingLevels.length > 0 ? params.thinkingLevel : undefined,
    searchTypes:
      cap.supportsSearchGrounding && params.searchTypes?.length ? params.searchTypes : undefined,
    layersPreset: mode === "layers" ? params.layersPreset : undefined,
    targetLayerCount: mode === "layers" ? params.targetLayerCount : undefined,
    perceptionType: mode === "perception" ? params.perceptionType : undefined,
    style: mode === "create" && params.style !== "none" ? params.style : undefined,
    enhancer: mode === "upscale" ? false : params.isEnhancerOn,
    referenceImagePaths: params.referenceImagePaths?.length
      ? params.referenceImagePaths
      : undefined,
  };
  const body: Record<string, unknown> = {
    prompt: params.prompt,
    conversationId: params.conversationId,
    mode,
    ...(params.sourceStoragePath ? { sourceStoragePath: params.sourceStoragePath } : {}),
    options,
  };
  if (mode === "create" && params.batchSize && params.batchSize > 1)
    body.batchSize = params.batchSize;
  return body;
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
      if (candidate && typeof candidate === "object" && !Array.isArray(candidate))
        parsed = candidate as ImageApiJsonPayload;
    } catch {
      parsed = null;
    }
  }
  if (!response.ok)
    throw new Error(parseErrorMsgFromPayload(parsed, response.status, fallbackError, timeoutError));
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
  constructor(message: string) {
    super(message);
    this.name = "ReferenceImageUploadError";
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
  purpose?: "reference" | "base_image" | "mask"
): Promise<SignedReferenceUploadItem[]> {
  const signRes = await fetch("/api/generate-image/reference-upload-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      conversationId,
      ...(purpose ? { purpose } : {}),
      files: files.map((f) => ({
        filename: f.name || "reference-image",
        mimeType: f.type.toLowerCase(),
        sizeBytes: f.size,
      })),
    }),
  });
  const parsed = await parseImageApiResponse(signRes, fallbackError);
  const rawUploads = (parsed.data as { uploads?: unknown } | undefined)?.uploads;
  if (!Array.isArray(rawUploads) || rawUploads.length !== files.length)
    throw new ReferenceImageUploadError(fallbackError);
  return rawUploads as SignedReferenceUploadItem[];
}

/** Uploads 1..14 reference/base/mask images directly to Supabase Storage (bypasses Vercel 4.5MB limit). */
export async function uploadReferenceImages(
  files: readonly File[],
  conversationId: string,
  fallbackError = "Failed to upload reference image",
  purpose?: "reference" | "base_image" | "mask"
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
      if (!item?.signedUrl || !item?.storagePath)
        throw new ReferenceImageUploadError(fallbackError);
      const putRes = await fetch(item.signedUrl, {
        method: "PUT",
        headers: {
          "Content-Type": file.type.toLowerCase() || "application/octet-stream",
          "x-upsert": "false",
        },
        body: file,
      });
      if (!putRes.ok)
        throw new ReferenceImageUploadError(`${fallbackError} (HTTP ${putRes.status})`);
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
  if (blob.size > STUDIO_REF_IMAGE_MAX_BYTES)
    throw new ReferenceImageUploadError("Reference image exceeds 40MB limit");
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
