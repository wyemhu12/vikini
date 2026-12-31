// Server-side gate for endpoints that call paid AI providers.
// Reads rank from the database (not the JWT) so approval/revocation takes effect immediately.

import { getUserId } from "./getUserId";
import { getUserProfileStrict, type UserRank } from "@/lib/core/limits";
import { APPROVED_RANKS } from "@/lib/utils/constants";
import {
  AccessPendingError,
  ForbiddenError,
  UnauthorizedError,
  UserBlockedError,
} from "@/lib/utils/errors";
import { anonymizeIdentifierForLog, extractRequestClientMeta, logger } from "@/lib/utils/logger";

const authGateLogger = logger.withContext("AdminAuthGate");

export const MAX_TRACKED_PROBE_ACTORS = 1_024;
const PROBE_WINDOW_MS = 60_000;
const PROBE_BURST_THRESHOLD = 5;

const probeBuckets = new Map<string, number[]>();

export interface ApprovedUser {
  userId: string;
  rank: Exclude<UserRank, "not_whitelisted">;
}

export interface AdminUser {
  userId: string;
  rank: "admin";
}

export interface AdminAuthRequestContext {
  req?: { headers?: Headers | { get?: (name: string) => string | null }; method?: string } | null;
  route?: string;
}

function isApprovedRank(rank: string): rank is ApprovedUser["rank"] {
  return APPROVED_RANKS.has(rank);
}

function normalizeAdminContext(
  context?: AdminAuthRequestContext | AdminAuthRequestContext["req"]
): AdminAuthRequestContext | undefined {
  if (!context || typeof context !== "object") return undefined;
  if ("req" in context || "route" in context) {
    return context as AdminAuthRequestContext;
  }
  return { req: context as AdminAuthRequestContext["req"] };
}

function sweepAndRecordProbe(actorKey: string, nowMs: number): number {
  const cutoff = nowMs - PROBE_WINDOW_MS;
  for (const [key, timestamps] of probeBuckets.entries()) {
    const active = timestamps.filter((ts) => ts > cutoff);
    if (active.length === 0) {
      probeBuckets.delete(key);
    } else if (active.length !== timestamps.length) {
      probeBuckets.set(key, active);
    }
  }

  if (!probeBuckets.has(actorKey) && probeBuckets.size >= MAX_TRACKED_PROBE_ACTORS) {
    const oldestKey = probeBuckets.keys().next().value;
    if (oldestKey !== undefined) {
      probeBuckets.delete(oldestKey);
    }
  }

  const current = probeBuckets.get(actorKey) ?? [];
  current.push(nowMs);
  probeBuckets.set(actorKey, current);
  return current.length;
}

function recordAdminUnauthorizedEvent(params: {
  context?: AdminAuthRequestContext;
  attemptedUserId?: string;
  status: 401 | 403;
  reason: string;
}): void {
  const { context, attemptedUserId, status, reason } = params;
  if (!context) return;
  const meta = extractRequestClientMeta(context.req);
  const rawActor = attemptedUserId || meta.ipAddress || "anonymous";
  const actorHash = anonymizeIdentifierForLog(rawActor) ?? "usr_0000000000000000";
  const route = context.route || "/api/admin";
  const method = context.req?.method || "UNKNOWN";
  const count = sweepAndRecordProbe(actorHash, Date.now());

  const fields = {
    actorHash,
    route,
    method,
    status,
    reason,
    attemptCount: count,
    windowMs: PROBE_WINDOW_MS,
  };

  if (count >= PROBE_BURST_THRESHOLD) {
    authGateLogger.error("ADMIN_UNAUTHORIZED_BURST", fields);
  } else {
    authGateLogger.warn("ADMIN_UNAUTHORIZED_ACCESS", fields);
  }
}

export function resetAdminUnauthorizedProbeWindowForTests(): void {
  probeBuckets.clear();
}

/**
 * Require a signed-in, approved, non-blocked user.
 * @throws UnauthorizedError (401) when there is no session
 * @throws ServiceUnavailableError (503) when the profile cannot be read
 * @throws UserBlockedError (403) when the account is blocked
 * @throws AccessPendingError (403) when the account is missing or not yet approved
 */
export async function requireApprovedUser(): Promise<ApprovedUser> {
  const userId = await getUserId();
  const profile = await getUserProfileStrict(userId);

  if (!profile) throw new AccessPendingError();
  if (profile.is_blocked) throw new UserBlockedError();
  if (!isApprovedRank(profile.rank)) throw new AccessPendingError();

  return { userId, rank: profile.rank };
}

/**
 * Require a signed-in, non-blocked administrator verified directly against the database.
 * Never trusts stale JWT claims so demotions/blocks take effect immediately.
 * Optionally logs structured 401/403 security events and burst alerts (bounded heap).
 * @throws UnauthorizedError (401) when there is no session
 * @throws ServiceUnavailableError (503) when the profile cannot be read
 * @throws UserBlockedError (403) when the account is blocked
 * @throws ForbiddenError (403) when the account is missing or not an admin
 */
export async function requireAdminUser(
  context?: AdminAuthRequestContext | AdminAuthRequestContext["req"]
): Promise<AdminUser> {
  const normCtx = normalizeAdminContext(context);
  let userId: string;
  try {
    userId = await getUserId();
  } catch (err: unknown) {
    if (err instanceof UnauthorizedError) {
      recordAdminUnauthorizedEvent({ context: normCtx, status: 401, reason: "unauthenticated" });
    }
    throw err;
  }

  const profile = await getUserProfileStrict(userId);

  if (!profile) {
    recordAdminUnauthorizedEvent({
      context: normCtx,
      attemptedUserId: userId,
      status: 403,
      reason: "profile_missing",
    });
    throw new ForbiddenError("Admin access required");
  }
  if (profile.is_blocked) {
    recordAdminUnauthorizedEvent({
      context: normCtx,
      attemptedUserId: userId,
      status: 403,
      reason: "user_blocked",
    });
    throw new UserBlockedError();
  }
  if (profile.rank !== "admin") {
    recordAdminUnauthorizedEvent({
      context: normCtx,
      attemptedUserId: userId,
      status: 403,
      reason: `rank_${profile.rank}`,
    });
    throw new ForbiddenError("Admin access required");
  }

  return { userId, rank: "admin" };
}
