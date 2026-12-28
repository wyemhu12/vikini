// /lib/core/brandedTypes.ts
// Nominal (branded) types for sensitive core data using Zod v4 compile-time brands.
// Dependency direction: brandedTypes -> utils/{errors,xssProtection} (0 KB zod leaked to client bundles).

import { z } from "zod";
import { ValidationError } from "@/lib/utils/errors";
import { isValidUrl } from "@/lib/utils/xssProtection";

const GCM_CIPHERTEXT_RE = /^[0-9a-fA-F]{24}:[0-9a-fA-F]{32}:(?:[0-9a-fA-F]{2})*$/;
const LEGACY_CBC_CIPHERTEXT_RE = /^[0-9a-fA-F]{32}:(?:[0-9a-fA-F]{2})+$/;

/** Detects ASCII control characters (0x00..0x1f, 0x7f) without triggering ESLint no-control-regex. */
function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

export const CanonicalUserIdSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "CanonicalUserId must be a non-empty string")
  .refine((v) => !hasControlChar(v), "CanonicalUserId must not contain control characters")
  .brand<"CanonicalUserId">();
export type CanonicalUserId = z.infer<typeof CanonicalUserIdSchema>;

export const EncryptedTextSchema = z
  .string()
  .refine(
    (v) => GCM_CIPHERTEXT_RE.test(v) || LEGACY_CBC_CIPHERTEXT_RE.test(v),
    "EncryptedText must be valid AES-256-GCM (iv:authTag:ciphertext) or legacy AES-256-CBC (iv:ciphertext) hex"
  )
  .brand<"EncryptedText">();
export type EncryptedText = z.infer<typeof EncryptedTextSchema>;

/**
 * Protocol-safe HTTP(S) URL string (XSS link safety).
 * NOTE: Does NOT perform DNS/IP SSRF validation; server fetches MUST pass through `resolveSafeUrl()`.
 */
export const ValidatedSafeUrlSchema = z
  .string()
  .trim()
  .refine(
    (v) => !hasControlChar(v) && isValidUrl(v),
    "ValidatedSafeUrl must be a valid http(s) URL"
  )
  .brand<"ValidatedSafeUrl">();
export type ValidatedSafeUrl = z.infer<typeof ValidatedSafeUrlSchema>;

export const PositiveIntSchema = z
  .number()
  .int("PositiveInt must be an integer")
  .min(1, "PositiveInt must be >= 1")
  .refine((n) => Number.isSafeInteger(n), "PositiveInt must be a safe integer")
  .brand<"PositiveInt">();
export type PositiveInt = z.infer<typeof PositiveIntSchema>;

// Strict non-mutating runtime type guards (never normalize/coerce inputs)
export function isCanonicalUserId(value: unknown): value is CanonicalUserId {
  return (
    typeof value === "string" &&
    value.length >= 1 &&
    value === value.trim().toLowerCase() &&
    !hasControlChar(value)
  );
}

export function isEncryptedText(value: unknown): value is EncryptedText {
  return (
    typeof value === "string" &&
    (GCM_CIPHERTEXT_RE.test(value) || LEGACY_CBC_CIPHERTEXT_RE.test(value))
  );
}

export function isGcmEncryptedText(value: unknown): value is EncryptedText {
  return typeof value === "string" && GCM_CIPHERTEXT_RE.test(value);
}

export function isValidatedSafeUrl(value: unknown): value is ValidatedSafeUrl {
  return (
    typeof value === "string" &&
    value === value.trim() &&
    !hasControlChar(value) &&
    isValidUrl(value)
  );
}

export function isPositiveInt(value: unknown): value is PositiveInt {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
}

function unwrapOrThrow<T>(result: z.ZodSafeParseResult<T>, label: string): T {
  if (!result.success) {
    const issueMessage = result.error.issues[0]?.message ?? `Invalid ${label}`;
    throw new ValidationError(issueMessage);
  }
  return result.data;
}

// Smart parsers (throw ValidationError with code VALIDATION_ERROR on invalid input)
export function safeParseCanonicalUserId(value: unknown): z.ZodSafeParseResult<CanonicalUserId> {
  return CanonicalUserIdSchema.safeParse(value);
}

export function parseCanonicalUserId(value: unknown): CanonicalUserId {
  return unwrapOrThrow(safeParseCanonicalUserId(value), "CanonicalUserId");
}

export function safeParseEncryptedText(value: unknown): z.ZodSafeParseResult<EncryptedText> {
  return EncryptedTextSchema.safeParse(value);
}

export function parseEncryptedText(value: unknown): EncryptedText {
  return unwrapOrThrow(safeParseEncryptedText(value), "EncryptedText");
}

export function safeParseSafeUrl(value: unknown): z.ZodSafeParseResult<ValidatedSafeUrl> {
  return ValidatedSafeUrlSchema.safeParse(value);
}

export function parseSafeUrl(value: unknown): ValidatedSafeUrl {
  return unwrapOrThrow(safeParseSafeUrl(value), "ValidatedSafeUrl");
}

export function safeParsePositiveInt(value: unknown): z.ZodSafeParseResult<PositiveInt> {
  return PositiveIntSchema.safeParse(value);
}

export function parsePositiveInt(value: unknown): PositiveInt {
  return unwrapOrThrow(safeParsePositiveInt(value), "PositiveInt");
}
