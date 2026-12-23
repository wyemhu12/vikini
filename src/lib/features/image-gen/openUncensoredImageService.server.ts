import { getOpenUncensoredClient } from "@/lib/core/openUncensoredClient";
import { redactApiSecrets } from "@/lib/core/byokHelpers";
import { AppError, ValidationError, redactAlertContext } from "@/lib/utils/errors";
import { HTTP_STATUS } from "@/lib/utils/constants";
import type { ExtractedOutputImage } from "./interactionsResponseParser";
import { detectImageMimeFromBytes } from "./mediaMagicBytes";
import {
  OPENUNCENSORED_IMAGE_MAX_PROMPT_CHARS,
  type OpenUncensoredImageModelId,
  type StudioAspectRatio,
} from "./modelCapabilities";

const OPENUNCENSORED_IMAGE_TIMEOUT_MS = 285_000;

export type OpenUncensoredImageSize =
  | "auto"
  | "512x512"
  | "1024x1024"
  | "1024x1536"
  | "1536x1024"
  | "1024x1792"
  | "1792x1024";

export interface RunOpenUncensoredImageInput {
  model: OpenUncensoredImageModelId;
  prompt: string;
  styleInstruction?: string;
  aspectRatio?: StudioAspectRatio;
  batchSize: number;
  signal?: AbortSignal;
}

export interface RunOpenUncensoredImageOutput {
  images: ExtractedOutputImage[];
  effectivePrompt: string;
  size: OpenUncensoredImageSize;
}

const ASPECT_RATIO_TO_SIZE: Readonly<Record<string, OpenUncensoredImageSize>> = {
  auto: "auto",
  "1:1": "1024x1024",
  "16:9": "1792x1024",
  "9:16": "1024x1792",
  "3:2": "1536x1024",
  "2:3": "1024x1536",
};

export function mapAspectRatioToOpenUncensoredSize(
  aspectRatio?: StudioAspectRatio
): OpenUncensoredImageSize {
  if (!aspectRatio) return "1024x1024";
  return ASPECT_RATIO_TO_SIZE[aspectRatio] ?? "1024x1024";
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

export function buildOpenUncensoredImagePrompt(prompt: string, styleInstruction?: string): string {
  const cleanPrompt = prompt.trim();
  const cleanStyle = styleInstruction?.trim();
  const combined = cleanStyle ? `${cleanPrompt}\n${cleanStyle}` : cleanPrompt;
  return trimToWordBoundary(combined, OPENUNCENSORED_IMAGE_MAX_PROMPT_CHARS);
}

function extractHttpStatus(err: unknown): number | undefined {
  if (typeof err !== "object" || err === null) return undefined;
  const status = (err as { status?: unknown }).status;
  return typeof status === "number" ? status : undefined;
}

function extractErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return redactAlertContext(redactApiSecrets(raw));
}

export function classifyOpenUncensoredImageError(err: unknown): AppError {
  if (err instanceof AppError) return err;

  const rawLower = (err instanceof Error ? err.message : String(err)).toLowerCase();
  if (rawLower.includes("missing openuncensored_api_key")) {
    return new AppError(
      "OpenUncensored configuration missing. Add OPENUNCENSORED_API_KEY to .env",
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      "CONFIG_ERROR"
    );
  }

  const message = extractErrorMessage(err);
  const lower = message.toLowerCase();
  const status = extractHttpStatus(err);
  if (status === 402 || lower.includes("insufficient") || lower.includes("credits")) {
    return new AppError(
      "OpenUncensored credits exhausted. Please try again later.",
      402,
      "OPENUNCENSORED_INSUFFICIENT_CREDITS"
    );
  }
  if (status === 429 || lower.includes("rate limit")) {
    return new AppError(
      "OpenUncensored rate limit reached. Please wait and retry.",
      HTTP_STATUS.RATE_LIMIT_EXCEEDED,
      "OPENUNCENSORED_RATE_LIMIT"
    );
  }
  if (status === 503 || lower.includes("unavailable") || lower.includes("overloaded")) {
    return new AppError(
      "OpenUncensored image service is temporarily unavailable.",
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      "OPENUNCENSORED_UNAVAILABLE"
    );
  }
  if (status === 400) {
    return new ValidationError(message || "Invalid OpenUncensored image request.");
  }
  if (
    lower.includes("aborted") ||
    lower.includes("timeout") ||
    lower.includes("timed out") ||
    (err instanceof Error && err.name === "AbortError")
  ) {
    return new AppError("OpenUncensored image generation timed out.", 504, "TIMEOUT");
  }
  return new AppError(message || "OpenUncensored image generation failed.", 502, "UPSTREAM_ERROR");
}

function buildCombinedSignal(callerSignal?: AbortSignal): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(OPENUNCENSORED_IMAGE_TIMEOUT_MS);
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

export async function runOpenUncensoredImageGeneration(
  input: RunOpenUncensoredImageInput
): Promise<RunOpenUncensoredImageOutput> {
  const effectivePrompt = buildOpenUncensoredImagePrompt(input.prompt, input.styleInstruction);
  if (!effectivePrompt) {
    throw new ValidationError("Prompt is required for image generation.");
  }

  const size = mapAspectRatioToOpenUncensoredSize(input.aspectRatio);
  const n = Math.min(4, Math.max(1, Math.trunc(input.batchSize)));

  let client;
  try {
    client = getOpenUncensoredClient();
  } catch (err: unknown) {
    throw classifyOpenUncensoredImageError(err);
  }

  let response;
  try {
    response = await client.images.generate(
      {
        model: input.model,
        prompt: effectivePrompt,
        n,
        size,
        response_format: "b64_json",
      },
      { signal: buildCombinedSignal(input.signal) }
    );
  } catch (err: unknown) {
    throw classifyOpenUncensoredImageError(err);
  }

  const items = Array.isArray(response?.data) ? response.data : [];
  const images: ExtractedOutputImage[] = [];

  for (const item of items) {
    const b64 = typeof item?.b64_json === "string" ? item.b64_json.trim() : "";
    if (!b64) continue;
    const buffer = Buffer.from(b64, "base64");
    if (buffer.length === 0) continue;
    const detected = detectImageMimeFromBytes(new Uint8Array(buffer));
    if (detected === "image/png" || detected === "image/jpeg" || detected === "image/webp") {
      images.push({ dataBase64: b64, mimeType: detected });
    } else {
      throw new AppError(
        "OpenUncensored returned invalid image data.",
        502,
        "INVALID_IMAGE_OUTPUT"
      );
    }
  }

  if (images.length === 0) {
    throw new AppError("OpenUncensored returned no generated image data.", 502, "NO_IMAGE_OUTPUT");
  }

  return { images, effectivePrompt, size };
}
