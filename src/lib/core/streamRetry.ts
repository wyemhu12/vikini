// src/lib/core/streamRetry.ts
// AbortSignal-aware pre-token exponential backoff with full jitter and bounded Retry-After support.

import { logger } from "@/lib/utils/logger";

const retryLogger = logger.withContext("streamRetry");

export const DEFAULT_STREAM_MAX_RETRIES = 2;
export const DEFAULT_STREAM_BASE_DELAY_MS = 400;
export const DEFAULT_STREAM_MAX_DELAY_MS = 4_000;
export const DEFAULT_MAX_RETRY_AFTER_MS = 10_000;

const RETRYABLE_HTTP_STATUSES = new Set([429, 502, 503, 504]);
const RETRYABLE_TRANSPORT_CODES = new Set([
  "ECONNRESET",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "UND_ERR_CONNECT_TIMEOUT",
]);
const NON_RETRYABLE_MESSAGE_RE =
  /free tier|not available on the free tier|insufficient_quota|out of credits|billing hard limit/i;

export interface PreTokenStreamRetryOptions {
  signal?: AbortSignal;
  /** Must return false once any token, thinking chunk, or tool call has been emitted. */
  canRetry?: () => boolean;
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  maxRetryAfterMs?: number;
  random?: () => number;
  onRetry?: (info: { attempt: number; delayMs: number; status?: number; error: unknown }) => void;
}

interface ErrorLike {
  name?: unknown;
  status?: unknown;
  statusCode?: unknown;
  code?: unknown;
  message?: unknown;
  retryAfter?: unknown;
  headers?: unknown;
  error?: { code?: unknown; message?: unknown; status?: unknown };
  cause?: { code?: unknown };
}

function asErrorLike(err: unknown): ErrorLike | null {
  return typeof err === "object" && err !== null ? (err as ErrorLike) : null;
}

function extractNumericStatus(err: unknown): number | undefined {
  const e = asErrorLike(err);
  if (!e) return undefined;
  const candidates: unknown[] = [e.status, e.statusCode, e.code, e.error?.status, e.error?.code];
  for (const val of candidates) {
    if (typeof val === "number" && Number.isFinite(val)) return val;
  }
  return undefined;
}

function extractTransportCode(err: unknown): string | undefined {
  const e = asErrorLike(err);
  if (!e) return undefined;
  for (const val of [e.code, e.error?.code, e.cause?.code]) {
    if (typeof val === "string" && val.length > 0) return val;
  }
  return undefined;
}

function readRetryAfterHeader(headers: unknown): string | undefined {
  if (!headers || typeof headers !== "object") return undefined;
  if (typeof (headers as Headers).get === "function") {
    const val = (headers as Headers).get("retry-after");
    return typeof val === "string" ? val : undefined;
  }
  for (const [k, v] of Object.entries(headers as Record<string, unknown>)) {
    if (k.toLowerCase() === "retry-after" && typeof v === "string") return v;
  }
  return undefined;
}

function parseRetryAfterValue(raw: string, nowMs: number): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const asSeconds = Number(trimmed);
  if (Number.isFinite(asSeconds) && asSeconds >= 0) {
    return Math.ceil(asSeconds * 1000);
  }
  const asDate = Date.parse(trimmed);
  if (Number.isFinite(asDate)) {
    return Math.max(0, asDate - nowMs);
  }
  return undefined;
}

export function extractRetryAfterMs(err: unknown, nowMs = Date.now()): number | undefined {
  const e = asErrorLike(err);
  if (!e) return undefined;

  if (typeof e.retryAfter === "number" && Number.isFinite(e.retryAfter) && e.retryAfter >= 0) {
    return Math.ceil(e.retryAfter * 1000);
  }

  const headerVal = readRetryAfterHeader(e.headers);
  if (headerVal !== undefined) {
    const parsed = parseRetryAfterValue(headerVal, nowMs);
    if (parsed !== undefined) return parsed;
  }

  const message =
    typeof e.message === "string"
      ? e.message
      : typeof e.error?.message === "string"
        ? e.error.message
        : "";
  const geminiMatch = message.match(/retry in ([\d.]+)s/i);
  if (geminiMatch?.[1]) {
    const secs = Number(geminiMatch[1]);
    if (Number.isFinite(secs) && secs >= 0) return Math.ceil(secs * 1000);
  }

  return undefined;
}

export function isTransientUpstreamStreamError(
  err: unknown,
  maxRetryAfterMs = DEFAULT_MAX_RETRY_AFTER_MS
): boolean {
  const e = asErrorLike(err);
  if (!e) return false;

  const name = typeof e.name === "string" ? e.name : "";
  if (name === "AbortError" || name === "StreamTimeoutError") return false;

  const errCode = typeof e.error?.code === "string" ? e.error.code : "";
  if (errCode === "insufficient_quota") return false;

  const message = [
    typeof e.message === "string" ? e.message : "",
    typeof e.error?.message === "string" ? e.error.message : "",
  ].join(" ");
  if (NON_RETRYABLE_MESSAGE_RE.test(message)) return false;

  const status = extractNumericStatus(err);
  const transportCode = extractTransportCode(err);
  const isRetryableStatus = status !== undefined && RETRYABLE_HTTP_STATUSES.has(status);
  const isRetryableTransport =
    status === undefined &&
    transportCode !== undefined &&
    RETRYABLE_TRANSPORT_CODES.has(transportCode);

  if (!isRetryableStatus && !isRetryableTransport) return false;

  const retryAfterMs = extractRetryAfterMs(err);
  if (retryAfterMs !== undefined && retryAfterMs > maxRetryAfterMs) {
    return false;
  }

  return true;
}

function createAbortError(signal: AbortSignal): Error {
  const reason = signal.reason;
  if (reason instanceof Error) return reason;
  const err = new Error(typeof reason === "string" ? reason : "The operation was aborted");
  err.name = "AbortError";
  return err;
}

function sleepWithAbort(delayMs: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(createAbortError(signal));
  }
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError(signal!));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, delayMs);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function withPreTokenStreamRetry<T>(
  operation: () => Promise<T>,
  options: PreTokenStreamRetryOptions = {}
): Promise<T> {
  const {
    signal,
    canRetry,
    maxRetries = DEFAULT_STREAM_MAX_RETRIES,
    baseDelayMs = DEFAULT_STREAM_BASE_DELAY_MS,
    maxDelayMs = DEFAULT_STREAM_MAX_DELAY_MS,
    maxRetryAfterMs = DEFAULT_MAX_RETRY_AFTER_MS,
    random = Math.random,
    onRetry,
  } = options;

  let attempt = 0;
  while (true) {
    try {
      return await operation();
    } catch (err: unknown) {
      const canContinue =
        attempt < maxRetries &&
        !signal?.aborted &&
        (canRetry ? canRetry() : true) &&
        isTransientUpstreamStreamError(err, maxRetryAfterMs);

      if (!canContinue) throw err;

      const expCap = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt);
      const jittered = Math.floor(random() * (expCap + 1));
      const retryAfterMs = extractRetryAfterMs(err);
      const delayMs =
        retryAfterMs !== undefined && retryAfterMs <= maxRetryAfterMs
          ? Math.max(retryAfterMs, jittered)
          : jittered;

      const nextAttempt = attempt + 1;
      const status = extractNumericStatus(err);
      onRetry?.({ attempt: nextAttempt, delayMs, status, error: err });
      retryLogger.warn(
        `Retrying transient upstream stream error (attempt ${nextAttempt}/${maxRetries}, delay=${delayMs}ms, status=${status ?? "transport"})`
      );

      await sleepWithAbort(delayMs, signal);

      if (signal?.aborted) throw createAbortError(signal);
      if (canRetry && !canRetry()) throw err;

      attempt = nextAttempt;
    }
  }
}
