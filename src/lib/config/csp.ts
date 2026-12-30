import crypto from "node:crypto";

export const API_CSP_HEADER = "default-src 'none'; frame-ancestors 'none'";
export const DEFAULT_SUPABASE_IMAGE_ORIGIN = "https://otqhztwogsvsfeuwhrom.supabase.co";
export const GOOGLE_AVATAR_IMAGE_HOST = "https://*.googleusercontent.com";

export interface BuildPageCspHeaderOptions {
  nonce: string;
  isDev: boolean;
  supabaseUrl?: string;
}

function parseAllowedSupabaseOrigin(rawUrl: string | undefined, isDev: boolean): string | null {
  if (!rawUrl || rawUrl.trim() === "") return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === "https:") return parsed.origin;
    if (isDev && parsed.protocol === "http:") return parsed.origin;
    return null;
  } catch {
    return null;
  }
}

/**
 * Generates a cryptographically strong base64 nonce for per-request CSP headers.
 * Server-only: uses `node:crypto`. Do NOT import this module from client bundles.
 */
export function generateCspNonce(): string {
  return crypto.randomBytes(16).toString("base64");
}

/**
 * Builds the strict Content-Security-Policy header value for HTML page responses.
 */
export function buildPageCspHeader({
  nonce,
  isDev,
  supabaseUrl,
}: BuildPageCspHeaderOptions): string {
  const validatedSupabaseOrigin = parseAllowedSupabaseOrigin(supabaseUrl, isDev);

  const imgSrc = new Set<string>([
    "'self'",
    "data:",
    "blob:",
    DEFAULT_SUPABASE_IMAGE_ORIGIN,
    GOOGLE_AVATAR_IMAGE_HOST,
  ]);
  const connectSrc = new Set<string>([
    "'self'",
    "https://*.supabase.co",
    "https://*.googleapis.com",
    "https://*.google.com",
    "wss://generativelanguage.googleapis.com",
  ]);

  if (isDev) {
    connectSrc.add("ws:");
    connectSrc.add("wss:");
  }
  if (validatedSupabaseOrigin) {
    imgSrc.add(validatedSupabaseOrigin);
    connectSrc.add(validatedSupabaseOrigin);
  }

  const scriptSrc = isDev
    ? `'self' 'nonce-${nonce}' 'strict-dynamic' 'unsafe-eval'`
    : `'self' 'nonce-${nonce}' 'strict-dynamic'`;

  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "worker-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    `img-src ${Array.from(imgSrc).join(" ")}`,
    "font-src 'self' data:",
    `connect-src ${Array.from(connectSrc).join(" ")}`,
    "frame-ancestors 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join("; ");
}
