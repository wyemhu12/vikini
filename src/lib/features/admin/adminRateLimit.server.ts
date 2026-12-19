// Server-only rate limiter helper for Admin mutation routes (AF-02 isolated).
import type { NextResponse } from "next/server";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { rateLimitError } from "@/lib/utils/apiResponse";

export type AdminRateLimitScope = "users" | "rank-configs" | "gems" | "personas";

const ADMIN_MUTATION_LIMIT = 60;
const ADMIN_MUTATION_WINDOW_SECONDS = 60;

/**
 * Enforce sliding-window rate limiting for admin mutation routes.
 * Returns a 429 NextResponse (with Retry-After) when exceeded, or null when allowed.
 */
export async function enforceAdminMutationRateLimit(
  adminUserId: string,
  scope: AdminRateLimitScope
): Promise<NextResponse | null> {
  const key = `admin:${scope}:${adminUserId.trim().toLowerCase()}`;
  const result = await consumeRateLimit(key, {
    limit: ADMIN_MUTATION_LIMIT,
    windowSeconds: ADMIN_MUTATION_WINDOW_SECONDS,
  });

  if (!result.allowed) {
    return rateLimitError(
      "Too many admin requests. Please try again shortly.",
      result.retryAfterSeconds
    );
  }

  return null;
}
