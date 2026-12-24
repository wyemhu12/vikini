import { getVeniceApiKey, VENICE_BASE_URL } from "@/lib/core/veniceClient";
import { redactApiSecrets } from "@/lib/core/byokHelpers";
import { AppError, ValidationError, redactAlertContext } from "@/lib/utils/errors";
import { HTTP_STATUS } from "@/lib/utils/constants";
import type { ExtractedOutputImage } from "./interactionsResponseParser";
import { detectImageMimeFromBytes } from "./mediaMagicBytes";
import type { StudioAspectRatio, VeniceImageModelId } from "./modelCapabilities";

export const VENICE_IMAGE_GENERATE_URL = `${VENICE_BASE_URL}/image/generate` as const;
export const VENICE_IMAGE_MAX_PROMPT_CHARS = 1500 as const;

const VENICE_IMAGE_TIMEOUT_MS = 285_000;

export interface VeniceImageDimensions {
  width: number;
  height: number;
}

export interface RunVeniceImageInput {
  model: VeniceImageModelId;
  prompt: string;
  styleInstruction?: string;
  aspectRatio?: StudioAspectRatio;
  batchSize: number;
  signal?: AbortSignal;
}

export interface RunVeniceImageOutput {
  images: ExtractedOutputImage[];
  effectivePrompt: string;
  width: number;
  height: number;
}

/**
 * Dimensions strictly <= 1280px per side (Venice exact-pixel-canvas constraint for `lustify-v8`).
 */
const ASPECT_RATIO_TO_VENICE_DIMENSIONS: Readonly<Record<string, VeniceImageDimensions>> = {
  auto: { width: 1024, height: 1024 },
  "1:1": { width: 1024, height: 1024 },
  "16:9": { width: 1280, height: 720 },
  "9:16": { width: 720, height: 1280 },
  "3:2": { width: 1248, height: 832 },
  "2:3": { width: 832, height: 1248 },
};

export function mapAspectRatioToVeniceDimensions(
  aspectRatio?: StudioAspectRatio
): VeniceImageDimensions {
  if (!aspectRatio) return { width: 1024, height: 1024 };
  return Object.hasOwn(ASPECT_RATIO_TO_VENICE_DIMENSIONS, aspectRatio)
    ? ASPECT_RATIO_TO_VENICE_DIMENSIONS[aspectRatio]
    : { width: 1024, height: 1024 };
}

function trimToWordBoundary(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const slice = text.slice(0, maxChars);
  const lastSpace = slice.lastIndexOf(" ");
  if (lastSpace > Math.floor(maxChars * 0.6)) {
    return slice.slice(0, lastSpace).trimEnd();
  }
  return slice.trimEnd();
}

export function buildVeniceImagePrompt(prompt: string, styleInstruction?: string): string {
  const cleanPrompt = prompt.trim();
  const cleanStyle = styleInstruction?.trim();
  const combined = cleanStyle ? `${cleanPrompt}\n${cleanStyle}` : cleanPrompt;
  return trimToWordBoundary(combined, VENICE_IMAGE_MAX_PROMPT_CHARS);
}

function extractHttpStatus(err: unknown, statusOverride?: number): number | undefined {
  if (typeof statusOverride === "number") return statusOverride;
  if (typeof err !== "object" || err === null) return undefined;
  const status = (err as { status?: unknown }).status;
  return typeof status === "number" ? status : undefined;
}

function extractErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return redactAlertContext(redactApiSecrets(raw));
}

export function classifyVeniceImageError(err: unknown, statusOverride?: number): AppError {
  if (err instanceof AppError) return err;

  const rawLower = (err instanceof Error ? err.message : String(err)).toLowerCase();
  if (rawLower.includes("missing venice_api_key")) {
    return new AppError(
      "Venice AI configuration missing. Add VENICE_API_KEY to .env",
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      "CONFIG_ERROR"
    );
  }

  const message = extractErrorMessage(err);
  const lower = message.toLowerCase();
  const status = extractHttpStatus(err, statusOverride);
  if (status === 402 || lower.includes("insufficient") || lower.includes("credits")) {
    return new AppError(
      "Venice AI credits exhausted. Please try again later.",
      402,
      "VENICE_INSUFFICIENT_CREDITS"
    );
  }
  if (status === 429 || lower.includes("rate limit")) {
    return new AppError(
      "Venice AI rate limit reached. Please wait and retry.",
      HTTP_STATUS.RATE_LIMIT_EXCEEDED,
      "VENICE_RATE_LIMIT"
    );
  }
  if (status === 503 || lower.includes("unavailable") || lower.includes("overloaded")) {
    return new AppError(
      "Venice AI image service is temporarily unavailable.",
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      "VENICE_UNAVAILABLE"
    );
  }
  if (status === 400) {
    return new ValidationError(message || "Invalid Venice AI image request.");
  }
  if (
    lower.includes("aborted") ||
    lower.includes("timeout") ||
    lower.includes("timed out") ||
    (err instanceof Error && err.name === "AbortError")
  ) {
    return new AppError("Venice AI image generation timed out.", 504, "TIMEOUT");
  }
  return new AppError(message || "Venice AI image generation failed.", 502, "UPSTREAM_ERROR");
}

function buildCombinedSignal(callerSignal?: AbortSignal): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(VENICE_IMAGE_TIMEOUT_MS);
  if (!callerSignal) return timeoutSignal;
  if (typeof AbortSignal.any === "function") {
    return AbortSignal.any([callerSignal, timeoutSignal]);
  }
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (callerSignal.aborted) {
    controller.abort();
  } else {
    callerSignal.addEventListener("abort", onAbort, { once: true });
    timeoutSignal.addEventListener("abort", onAbort, { once: true });
  }
  return controller.signal;
}

function stripDataUriPrefix(raw: string): string {
  const trimmed = raw.trim();
  const commaIdx = trimmed.indexOf(",");
  if (trimmed.startsWith("data:") && commaIdx !== -1) {
    return trimmed.slice(commaIdx + 1).trim();
  }
  return trimmed;
}

export async function runVeniceImageGeneration(
  input: RunVeniceImageInput
): Promise<RunVeniceImageOutput> {
  const effectivePrompt = buildVeniceImagePrompt(input.prompt, input.styleInstruction);
  if (!effectivePrompt) {
    throw new ValidationError("Prompt is required for image generation.");
  }

  let apiKey: string;
  try {
    apiKey = getVeniceApiKey();
  } catch (err: unknown) {
    throw classifyVeniceImageError(err);
  }

  const { width, height } = mapAspectRatioToVeniceDimensions(input.aspectRatio);
  const variants = Math.min(4, Math.max(1, Math.trunc(input.batchSize)));

  let response: Response;
  try {
    response = await fetch(VENICE_IMAGE_GENERATE_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: input.model,
        prompt: effectivePrompt,
        width,
        height,
        variants,
        format: "webp",
        safe_mode: false,
        hide_watermark: true,
        return_binary: false,
        embed_exif_metadata: false,
      }),
      signal: buildCombinedSignal(input.signal),
    });
  } catch (err: unknown) {
    throw classifyVeniceImageError(err);
  }

  if (!response.ok) {
    let errBody = "";
    try {
      errBody = await response.text();
    } catch {
      errBody = "";
    }
    throw classifyVeniceImageError(
      new Error(errBody || `Venice AI image request failed with HTTP ${response.status}`),
      response.status
    );
  }

  let payload: { images?: unknown };
  try {
    payload = (await response.json()) as { images?: unknown };
  } catch (err: unknown) {
    throw classifyVeniceImageError(err);
  }

  const items = Array.isArray(payload?.images) ? payload.images : [];
  const images: ExtractedOutputImage[] = [];

  for (const item of items) {
    if (typeof item !== "string") continue;
    const b64 = stripDataUriPrefix(item);
    if (!b64) continue;
    const buffer = Buffer.from(b64, "base64");
    if (buffer.length === 0) continue;
    const detected = detectImageMimeFromBytes(new Uint8Array(buffer));
    if (detected === "image/png" || detected === "image/jpeg" || detected === "image/webp") {
      images.push({ dataBase64: b64, mimeType: detected });
    } else {
      throw new AppError("Venice AI returned invalid image data.", 502, "INVALID_IMAGE_OUTPUT");
    }
  }

  if (images.length === 0) {
    throw new AppError("Venice AI returned no generated image data.", 502, "NO_IMAGE_OUTPUT");
  }

  return { images, effectivePrompt, width, height };
}
