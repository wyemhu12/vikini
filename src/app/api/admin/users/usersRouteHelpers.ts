// Shared query parsing, self-protection, and batch lookup helpers for /api/admin/users (D5-F05).
import type { NextRequest } from "next/server";
import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { DatabaseError, ValidationError } from "@/lib/utils/errors";
import {
  isValidUserRank,
  isValidUserSort,
  isValidUserStatus,
  sanitizePostgrestSearch,
  type AdminUserRank,
  type UserSortOption,
  type UserStatusFilter,
} from "@/lib/features/admin/adminValidators";

export interface ProfileRow {
  id: string;
  email: string;
  rank: AdminUserRank;
  is_blocked: boolean;
  created_at?: string;
}

export interface ProfileUpdates {
  rank?: AdminUserRank;
  is_blocked?: boolean;
}

export const DEFAULT_USERS_LIMIT = 1000;
export const MAX_USERS_LIMIT = 1000;
export const USER_PROFILE_COLUMNS = "id, email, rank, is_blocked, created_at";
const NON_NEGATIVE_INT_REGEX = /^\d+$/;

export function parseListParams(req?: NextRequest): {
  limit: number;
  offset: number;
  q: string;
  rank: AdminUserRank | null;
  status: UserStatusFilter | null;
  sort: UserSortOption;
} {
  const sp = req?.nextUrl?.searchParams;
  const limitRaw = sp?.get("limit");
  const offsetRaw = sp?.get("offset");
  const qRaw = sp?.get("q") ?? "";
  const rankRaw = sp?.get("rank");
  const statusRaw = sp?.get("status");
  const sortRaw = sp?.get("sort");

  let limit = DEFAULT_USERS_LIMIT;
  if (limitRaw !== null && limitRaw !== undefined && limitRaw !== "") {
    if (!NON_NEGATIVE_INT_REGEX.test(limitRaw)) {
      throw new ValidationError("limit must be a positive integer");
    }
    const parsedLimit = Number(limitRaw);
    if (!Number.isSafeInteger(parsedLimit) || parsedLimit <= 0) {
      throw new ValidationError("limit must be a positive integer");
    }
    limit = Math.min(parsedLimit, MAX_USERS_LIMIT);
  }

  let offset = 0;
  if (offsetRaw !== null && offsetRaw !== undefined && offsetRaw !== "") {
    if (!NON_NEGATIVE_INT_REGEX.test(offsetRaw)) {
      throw new ValidationError("offset must be a non-negative integer");
    }
    const parsedOffset = Number(offsetRaw);
    if (!Number.isSafeInteger(parsedOffset) || parsedOffset < 0) {
      throw new ValidationError("offset must be a non-negative integer");
    }
    offset = parsedOffset;
  }

  let rank: AdminUserRank | null = null;
  if (rankRaw !== null && rankRaw !== undefined && rankRaw !== "" && rankRaw !== "all") {
    if (!isValidUserRank(rankRaw)) {
      throw new ValidationError("Invalid rank filter");
    }
    rank = rankRaw;
  }

  let status: UserStatusFilter | null = null;
  if (statusRaw !== null && statusRaw !== undefined && statusRaw !== "" && statusRaw !== "all") {
    if (!isValidUserStatus(statusRaw)) {
      throw new ValidationError("Invalid status filter");
    }
    status = statusRaw;
  }

  let sort: UserSortOption = "newest";
  if (sortRaw !== null && sortRaw !== undefined && sortRaw !== "") {
    if (!isValidUserSort(sortRaw)) {
      throw new ValidationError("Invalid sort option");
    }
    sort = sortRaw;
  }

  return { limit, offset, q: sanitizePostgrestSearch(qRaw), rank, status, sort };
}

export function isSelfIdentifier(id: string, adminUserId: string): boolean {
  return id.trim().toLowerCase() === adminUserId.trim().toLowerCase();
}

export function isSelfProfile(
  profile: Pick<ProfileRow, "id" | "email">,
  adminUserId: string
): boolean {
  const adminKey = adminUserId.trim().toLowerCase();
  return (
    profile.id.trim().toLowerCase() === adminKey ||
    (profile.email?.trim().toLowerCase() ?? "") === adminKey
  );
}

export function deduplicateIds(rawIds: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of rawIds) {
    const trimmed = id.trim();
    const key = trimmed.toLowerCase();
    if (!trimmed || seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

export async function resolveTargetProfiles(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  ids: string[]
): Promise<{ matchedProfiles: ProfileRow[]; notFoundIds: string[] }> {
  if (ids.length === 0) {
    return { matchedProfiles: [], notFoundIds: [] };
  }

  const { data: byIdRows, error: byIdError } = await supabase
    .from("profiles")
    .select(USER_PROFILE_COLUMNS)
    .in("id", ids);

  if (byIdError) {
    throw new DatabaseError(`Failed to look up users: ${byIdError.message}`);
  }

  const byId = new Map<string, ProfileRow>();
  const byEmail = new Map<string, ProfileRow>();
  for (const row of (byIdRows ?? []) as ProfileRow[]) {
    byId.set(row.id, row);
    if (row.email) {
      byEmail.set(row.email.toLowerCase(), row);
    }
  }

  const remainingEmails: string[] = [];
  for (const rawId of ids) {
    if (!byId.has(rawId) && !byEmail.has(rawId.toLowerCase())) {
      remainingEmails.push(rawId.toLowerCase());
    }
  }

  if (remainingEmails.length > 0) {
    const uniqueEmails = Array.from(new Set(remainingEmails));
    const { data: byEmailRows, error: byEmailError } = await supabase
      .from("profiles")
      .select(USER_PROFILE_COLUMNS)
      .in("email", uniqueEmails);

    if (byEmailError) {
      throw new DatabaseError(`Failed to look up users: ${byEmailError.message}`);
    }

    for (const row of (byEmailRows ?? []) as ProfileRow[]) {
      byId.set(row.id, row);
      if (row.email) {
        byEmail.set(row.email.toLowerCase(), row);
      }
    }
  }

  const matchedById = new Map<string, ProfileRow>();
  const notFoundIds: string[] = [];
  for (const rawId of ids) {
    const target = byId.get(rawId) ?? byEmail.get(rawId.toLowerCase()) ?? null;
    if (!target) {
      notFoundIds.push(rawId);
      continue;
    }
    matchedById.set(target.id, target);
  }

  return {
    matchedProfiles: Array.from(matchedById.values()),
    notFoundIds,
  };
}
