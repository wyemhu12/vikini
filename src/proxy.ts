import { NextResponse, type NextRequest } from "next/server";
import { buildPageCspHeader, generateCspNonce } from "@/lib/config/csp";

/**
 * Next.js 16 Proxy attaching a unique per-request CSP nonce (`x-nonce` + `Content-Security-Policy`)
 * to every HTML page request (including prefetch requests).
 *
 * `/api/*` routes are excluded here and receive `API_CSP_HEADER` from `next.config.ts` so responses
 * never emit duplicate intersecting CSP headers.
 */
export function proxy(request: NextRequest): NextResponse {
  const nonce = generateCspNonce();
  const cspHeader = buildPageCspHeader({
    nonce,
    isDev: process.env.NODE_ENV !== "production",
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", cspHeader);

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
  response.headers.set("Content-Security-Policy", cspHeader);
  return response;
}

// Deliberately DO NOT add `missing` prefetch header filters: `GET /` with `Purpose: prefetch`
// or `Next-Router-Prefetch: 1` must still receive CSP after removing CSP from `/:path*` in next.config.ts.
export const config = {
  matcher: ["/((?!api(?:/|$)|_next/static|_next/image|favicon\\.ico).*)"],
};
