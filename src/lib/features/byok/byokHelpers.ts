// /lib/features/byok/byokHelpers.ts
// Pure client/server helpers for Gemini BYOK validation, masking, secret redaction, and legacy cleanup.

import { AppError, DatabaseError, ExternalServiceError, RateLimitError } from "@/lib/utils/errors";

export const BYOK_PROVIDER_GEMINI = "gemini" as const;
export type ByokProvider = typeof BYOK_PROVIDER_GEMINI;

export const LEGACY_BYOK_LOCAL_STORAGE_KEYS = [
  "vikini-gemini-key",
  "vikini-openai-key",
  "vikini-replicate-key",
] as const;

export const GEMINI_API_KEY_REGEX = /^AIza[0-9A-Za-z_-]{20,200}$/;

export interface ByokStatusDto {
  configured: boolean;
  keyHint: string | null;
  updatedAt: string | null;
}

export function validateGeminiApiKeyFormat(key: string): boolean {
  return typeof key === "string" && GEMINI_API_KEY_REGEX.test(key);
}

export function maskGeminiApiKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length < 12) return "AIza...****";
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}

export function redactApiSecrets(message: string): string {
  return message
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, "[REDACTED_API_KEY]")
    .replace(/auth_tokens\/[0-9A-Za-z._-]+/g, "auth_tokens/[REDACTED]")
    .replace(/Bearer\s+[0-9A-Za-z._-]+/gi, "Bearer [REDACTED]")
    .replace(/([?&](?:key|api_key|apikey)=)[^&\s]+/gi, "$1[REDACTED_API_KEY]")
    .replace(/(x-goog-api-key|x-api-key)\s*[:=]\s*[^\s,;]+/gi, "$1: [REDACTED_API_KEY]");
}

export function formatRedactedError(err: unknown): string {
  const raw = err instanceof Error ? err.message : typeof err === "string" ? err : String(err);
  return redactApiSecrets(raw);
}

/**
 * Redacts API secrets from an AppError message while preserving subclass identity
 * (e.g., RateLimitError.retryAfterSeconds / Retry-After header, DatabaseError, ExternalServiceError).
 */
export function redactAppError(err: AppError): AppError {
  const safeMsg = redactApiSecrets(err.message);
  if (safeMsg === err.message) return err;
  if (err instanceof RateLimitError) {
    return new RateLimitError(safeMsg, err.retryAfterSeconds);
  }
  if (err instanceof DatabaseError) {
    return new DatabaseError(safeMsg, null);
  }
  if (err instanceof ExternalServiceError) {
    const prefix = `${err.service}: `;
    const stripped = safeMsg.startsWith(prefix) ? safeMsg.slice(prefix.length) : safeMsg;
    return new ExternalServiceError(err.service, stripped, err.statusCode);
  }
  return new AppError(safeMsg, err.statusCode, err.code);
}

/**
 * Removes legacy plaintext BYOK API keys from browser localStorage safely.
 */
export function purgeLegacyLocalByokKeys(): void {
  if (typeof window === "undefined") return;
  try {
    for (const key of LEGACY_BYOK_LOCAL_STORAGE_KEYS) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore restricted storage environments (e.g., blocked cookies / SecurityError)
  }
}
