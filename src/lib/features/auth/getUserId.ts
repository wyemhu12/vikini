// Canonical userId extraction — single source of truth
// All routes should use this instead of inline session extraction.

import { auth } from "./auth";
import { UnauthorizedError } from "@/lib/utils/errors";
import { safeParseCanonicalUserId, type CanonicalUserId } from "@/lib/core/brandedTypes";

/**
 * Extract the canonical userId (email, trimmed & lowercased) from the current session.
 * @throws UnauthorizedError if no valid session or email
 */
export async function getUserId(): Promise<CanonicalUserId> {
  const session = await auth();
  const parsed = safeParseCanonicalUserId(session?.user?.email);
  if (!parsed.success) {
    throw new UnauthorizedError();
  }
  return parsed.data;
}

/**
 * Extract the canonical userId and full session.
 * Use when you need both the userId and other session data (rank, name, etc.).
 * @throws UnauthorizedError if no valid session or email
 */
export async function getUserSession() {
  const session = await auth();
  const parsed = safeParseCanonicalUserId(session?.user?.email);
  if (!parsed.success) {
    throw new UnauthorizedError();
  }
  return {
    userId: parsed.data,
    session,
  };
}
