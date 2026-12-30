// /lib/utils/xssProtection.ts
// Utility functions for XSS protection - URL validation and sanitization

/**
 * Allowed protocols for regular URLs (links)
 */
const SAFE_URL_PROTOCOLS = ["http:", "https:"] as const;

/**
 * Strict allowlist for raster base64 data: image URLs.
 * Explicitly blocks data:text/html and data:image/svg+xml XSS payloads.
 */
const SAFE_DATA_IMAGE_REGEX =
  /^data:image\/(png|jpeg|jpg|webp|gif|avif);base64,[A-Za-z0-9+/=\s]+$/i;

/**
 * Validates if a URL has a safe protocol for links
 *
 * @param url - URL to validate
 * @returns true if URL is safe, false otherwise
 *
 * @example
 * isValidUrl('https://example.com') // true
 * isValidUrl('javascript:alert(1)') // false
 */
export function isValidUrl(url: unknown): boolean {
  if (typeof url !== "string" || !url.trim()) {
    return false;
  }

  try {
    const parsed = new URL(url.trim());
    return (SAFE_URL_PROTOCOLS as readonly string[]).includes(parsed.protocol);
  } catch {
    return false;
  }
}

/**
 * Default allowlisted external origins for auto-rendered Markdown images.
 * Defined locally (never imported from `csp.ts`, which uses `node:crypto`).
 */
export const DEFAULT_ALLOWED_MARKDOWN_IMAGE_ORIGINS: readonly string[] = [
  "https://otqhztwogsvsfeuwhrom.supabase.co",
];

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

/**
 * Returns the effective allowlist of origins permitted to auto-load Markdown `<img>` tags.
 * Dynamically includes the validated origin of `NEXT_PUBLIC_SUPABASE_URL` and `window.location.origin`.
 */
export function getAllowedMarkdownImageOrigins(
  extraOrigins?: readonly string[]
): ReadonlySet<string> {
  const allowed = new Set<string>(DEFAULT_ALLOWED_MARKDOWN_IMAGE_ORIGINS);
  const isProd = process.env.NODE_ENV === "production";

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (supabaseUrl && supabaseUrl.trim()) {
    try {
      const parsed = new URL(supabaseUrl.trim());
      if (parsed.protocol === "https:" || (!isProd && parsed.protocol === "http:")) {
        allowed.add(parsed.origin);
      }
    } catch {
      // Ignore malformed env value
    }
  }

  if (typeof window !== "undefined" && window.location?.origin) {
    allowed.add(window.location.origin);
  }

  if (extraOrigins) {
    for (const raw of extraOrigins) {
      try {
        const parsed = new URL(raw);
        if (parsed.protocol === "https:" || (!isProd && parsed.protocol === "http:")) {
          allowed.add(parsed.origin);
        }
      } catch {
        // Ignore invalid origin entries
      }
    }
  }

  return allowed;
}

/**
 * Strictly validates whether a Markdown image URL may auto-render as an `<img>` element
 * (mitigating indirect prompt injection -> Markdown image exfiltration, D2-F03).
 *
 * Allows ONLY:
 * 1. Safe single-slash relative paths without `\\`, control chars, or WHATWG origin escape (`/\\attacker.com`).
 * 2. Strict raster base64 `data:image/(png|jpeg|jpg|webp|gif|avif);base64,...` URIs (no SVG/HTML).
 * 3. Absolute URLs whose origin matches `getAllowedMarkdownImageOrigins(allowedOrigins)`.
 */
export function isAllowedMarkdownImageUrl(
  url: unknown,
  allowedOrigins?: readonly string[]
): boolean {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed || hasControlChar(trimmed)) return false;

  if (trimmed.toLowerCase().startsWith("data:")) {
    return SAFE_DATA_IMAGE_REGEX.test(trimmed);
  }

  if (trimmed.startsWith("/")) {
    let decoded = trimmed;
    try {
      decoded = decodeURIComponent(trimmed);
    } catch {
      return false;
    }
    if (
      trimmed.startsWith("//") ||
      decoded.startsWith("//") ||
      trimmed.includes("\\") ||
      decoded.includes("\\") ||
      hasControlChar(decoded)
    ) {
      return false;
    }
    try {
      return new URL(trimmed, "https://vikini.invalid").origin === "https://vikini.invalid";
    } catch {
      return false;
    }
  }

  if (trimmed.includes("\\")) {
    return false;
  }

  try {
    const parsed = new URL(trimmed);
    const isProd = process.env.NODE_ENV === "production";
    if (parsed.protocol !== "https:" && (isProd || parsed.protocol !== "http:")) {
      return false;
    }
    return getAllowedMarkdownImageOrigins(allowedOrigins).has(parsed.origin);
  } catch {
    return false;
  }
}

/**
 * Validates if a URL is safe for use as an image source.
 * Allows http/https URLs and strictly raster base64 data:image/* URLs.
 * Blocks javascript:, data:text/html, and data:image/svg+xml.
 */
export function isValidImageUrl(url: unknown): boolean {
  if (typeof url !== "string" || !url.trim()) {
    return false;
  }

  const trimmed = url.trim();
  if (trimmed.toLowerCase().startsWith("data:")) {
    return SAFE_DATA_IMAGE_REGEX.test(trimmed);
  }

  return isValidUrl(trimmed);
}

/**
 * Sanitizes a URL, returning a fallback if the URL is invalid
 */
export function sanitizeUrl(url: unknown, fallback: string = "#"): string {
  return isValidUrl(url) ? (url as string).trim() : fallback;
}

/**
 * Sanitizes an image URL, returning a fallback if the URL is invalid
 */
export function sanitizeImageUrl(url: unknown, fallback: string = ""): string {
  return isValidImageUrl(url) ? (url as string).trim() : fallback;
}

/**
 * Safely opens an external HTTP(S) URL in a new tab with noopener,noreferrer.
 * Returns false and does nothing if the URL fails validation.
 */
export function openSafeExternalUrl(url: unknown): boolean {
  if (typeof window === "undefined") return false;
  if (!isValidUrl(url)) return false;
  window.open((url as string).trim(), "_blank", "noopener,noreferrer");
  return true;
}
