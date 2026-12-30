// Admin API route - User management (GET/POST/PATCH/DELETE with single & bulk support)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { requireAdminUser } from "@/lib/features/auth/requireApprovedUser";
import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import {
  ForbiddenError,
  ValidationError,
  NotFoundError,
  DatabaseError,
  AppError,
} from "@/lib/utils/errors";
import { success, errorFromAppError, error } from "@/lib/utils/apiResponse";
import { logAuditEvent } from "@/lib/features/admin/auditLog";
import { bumpAuthVersion } from "@/lib/features/auth/authRevocation";
import {
  adminUserIdSchema,
  createUserSchema,
  deleteUsersSchema,
  isValidUserRank,
  isValidUserSort,
  isValidUserStatus,
  patchUsersSchema,
  sanitizePostgrestSearch,
  type AdminUserRank,
  type UserSortOption,
  type UserStatusFilter,
} from "@/lib/features/admin/adminValidators";
import { enforceAdminMutationRateLimit } from "@/lib/features/admin/adminRateLimit.server";

interface ProfileRow {
  id: string;
  email: string;
  rank: AdminUserRank;
  is_blocked: boolean;
  created_at?: string;
}

interface ProfileUpdates {
  rank?: AdminUserRank;
  is_blocked?: boolean;
}

const DEFAULT_USERS_LIMIT = 1000;
const MAX_USERS_LIMIT = 1000;
const USER_PROFILE_COLUMNS = "id, email, rank, is_blocked, created_at";
const NON_NEGATIVE_INT_REGEX = /^\d+$/;

function parseListParams(req?: NextRequest): {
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

function isSelfIdentifier(id: string, adminUserId: string): boolean {
  return id.trim().toLowerCase() === adminUserId.trim().toLowerCase();
}

function isSelfProfile(profile: Pick<ProfileRow, "id" | "email">, adminUserId: string): boolean {
  const adminKey = adminUserId.trim().toLowerCase();
  return (
    profile.id.trim().toLowerCase() === adminKey ||
    (profile.email?.trim().toLowerCase() ?? "") === adminKey
  );
}

function deduplicateIds(rawIds: string[]): string[] {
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

async function resolveTargetProfiles(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  ids: string[]
): Promise<{ matchedProfiles: ProfileRow[]; notFoundIds: string[] }> {
  if (ids.length === 0) {
    return { matchedProfiles: [], notFoundIds: [] };
  }

  // Pass 1: single batch lookup by id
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

  // Pass 2 (only when needed): single batch lookup by lowercase email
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

// GET: List users with filtering, search, sorting, and backward-compatible pagination
export async function GET(req?: NextRequest) {
  try {
    await requireAdminUser();
    const { limit, offset, q, rank, status, sort } = parseListParams(req);

    const supabase = getSupabaseAdmin();
    let query = supabase.from("profiles").select(USER_PROFILE_COLUMNS, { count: "exact" });

    if (q) {
      query = query.ilike("email", `%${q}%`);
    }
    if (rank) {
      query = query.eq("rank", rank);
    }
    if (status === "active") {
      query = query.eq("is_blocked", false);
    } else if (status === "blocked") {
      query = query.eq("is_blocked", true);
    }

    if (sort === "oldest") {
      query = query.order("created_at", { ascending: true });
    } else if (sort === "email_asc") {
      query = query.order("email", { ascending: true });
    } else if (sort === "rank") {
      query = query.order("rank", { ascending: true }).order("created_at", { ascending: false });
    } else {
      query = query.order("created_at", { ascending: false });
    }

    const { data, count, error: dbError } = await query.range(offset, offset + limit - 1);
    if (dbError) throw new DatabaseError(dbError.message);

    const users = data || [];
    const total = typeof count === "number" ? count : users.length;
    const hasMore = offset + users.length < total;

    return success({
      users,
      pagination: {
        total,
        limit,
        offset,
        hasMore,
      },
    });
  } catch (err: unknown) {
    if (err instanceof AppError) return errorFromAppError(err);
    return error("Failed to list users", 500);
  }
}

// POST: Pre-approve / create a user profile by email
export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdminUser();
    const rl = await enforceAdminMutationRateLimit(admin.userId, "users");
    if (rl) return rl;

    let rawJson: unknown;
    try {
      rawJson = await req.json();
    } catch {
      throw new ValidationError("Invalid JSON body");
    }

    const parsed = createUserSchema.safeParse(rawJson);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.issues[0]?.message || "Invalid user payload");
    }

    const { email, rank } = parsed.data;
    const supabase = getSupabaseAdmin();

    const { data: existing, error: lookupError } = await supabase
      .from("profiles")
      .select("id")
      .eq("email", email)
      .maybeSingle();

    if (lookupError) {
      throw new DatabaseError(`Failed to check existing user: ${lookupError.message}`);
    }
    if (existing) {
      throw new AppError("User with this email already exists", 409, "USER_ALREADY_EXISTS");
    }

    const { data: created, error: insertError } = await supabase
      .from("profiles")
      .insert({
        id: email,
        email,
        rank,
        is_blocked: false,
      })
      .select(USER_PROFILE_COLUMNS)
      .single();

    if (insertError) {
      if (insertError.code === "23505") {
        throw new AppError("User with this email already exists", 409, "USER_ALREADY_EXISTS");
      }
      throw new DatabaseError(`Failed to create user: ${insertError.message}`);
    }

    await logAuditEvent({
      action: "CREATE_USER",
      adminId: admin.userId,
      adminEmail: admin.userId,
      targetId: created.id,
      targetEmail: created.email,
      details: { rank },
    });

    return success({ user: created }, 201);
  } catch (err: unknown) {
    if (err instanceof AppError) return errorFromAppError(err);
    return error("Failed to create user", 500);
  }
}

// PATCH: Update rank or blocked status for single or bulk users
export async function PATCH(req: NextRequest) {
  try {
    const admin = await requireAdminUser();
    const rl = await enforceAdminMutationRateLimit(admin.userId, "users");
    if (rl) return rl;

    let rawJson: unknown;
    try {
      rawJson = await req.json();
    } catch {
      throw new ValidationError("Invalid JSON body");
    }

    const parsed = patchUsersSchema.safeParse(rawJson);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.issues[0]?.message || "Invalid update payload");
    }

    const data = parsed.data;
    const isBulk = "userIds" in data;
    const inputIds = deduplicateIds(isBulk ? data.userIds : [data.userId]);

    // Pre-lookup self-protection (0 DB queries/writes if self is included)
    if (inputIds.some((id) => isSelfIdentifier(id, admin.userId))) {
      throw new ForbiddenError("Cannot modify your own admin account");
    }

    const updates: ProfileUpdates = {};
    if (data.rank !== undefined) updates.rank = data.rank;
    if (data.is_blocked !== undefined) updates.is_blocked = data.is_blocked;

    const supabase = getSupabaseAdmin();
    const { matchedProfiles, notFoundIds } = await resolveTargetProfiles(supabase, inputIds);

    if (matchedProfiles.length === 0) {
      throw new NotFoundError("User");
    }

    // Post-lookup self-protection before writing (handles legacy UUID matching admin email)
    if (matchedProfiles.some((p) => isSelfProfile(p, admin.userId))) {
      throw new ForbiddenError("Cannot modify your own admin account");
    }

    const matchedIds = matchedProfiles.map((p) => p.id);
    if (isBulk) {
      const { error: dbError } = await supabase
        .from("profiles")
        .update(updates)
        .in("id", matchedIds);
      if (dbError) throw new DatabaseError(dbError.message);
    } else {
      const { error: dbError } = await supabase
        .from("profiles")
        .update(updates)
        .eq("id", matchedIds[0]);
      if (dbError) throw new DatabaseError(dbError.message);
    }

    const canonicalEmails = matchedProfiles.map(
      (p) => p.email?.toLowerCase() || p.id.toLowerCase()
    );
    await Promise.all(canonicalEmails.map((email) => bumpAuthVersion(email)));

    if (isBulk) {
      await logAuditEvent({
        action: "BULK_UPDATE_USERS",
        adminId: admin.userId,
        adminEmail: admin.userId,
        details: {
          count: matchedProfiles.length,
          targetEmails: canonicalEmails,
          updates,
        },
      });
    } else {
      let action = "UPDATE_USER_RANK";
      if (updates.is_blocked === true) action = "BLOCK_USER";
      else if (updates.is_blocked === false) action = "UNBLOCK_USER";

      const target = matchedProfiles[0];
      await logAuditEvent({
        action,
        adminId: admin.userId,
        adminEmail: admin.userId,
        targetId: target.id,
        targetEmail: target.email || undefined,
        details: updates as Record<string, unknown>,
      });
    }

    return success({
      success: true,
      updatedCount: matchedProfiles.length,
      notFoundIds,
    });
  } catch (err: unknown) {
    if (err instanceof AppError) return errorFromAppError(err);
    return error("Failed to update user", 500);
  }
}

// DELETE: Remove single or bulk users from profiles (without blocking; preserves history)
export async function DELETE(req: NextRequest) {
  try {
    const admin = await requireAdminUser();
    const rl = await enforceAdminMutationRateLimit(admin.userId, "users");
    if (rl) return rl;

    const rawBody = await req.text();
    let isBulk = false;
    let inputIds: string[];

    if (rawBody.trim().length > 0) {
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawBody);
      } catch {
        throw new ValidationError("Invalid JSON body");
      }

      const parsed = deleteUsersSchema.safeParse(parsedJson);
      if (!parsed.success) {
        throw new ValidationError(parsed.error.issues[0]?.message || "Invalid delete payload");
      }

      if ("userIds" in parsed.data) {
        isBulk = true;
        inputIds = deduplicateIds(parsed.data.userIds);
      } else {
        isBulk = false;
        inputIds = deduplicateIds([parsed.data.userId]);
      }
    } else {
      const queryUserId = req.nextUrl.searchParams.get("userId");
      if (!queryUserId || !queryUserId.trim()) {
        throw new ValidationError("Missing userId or userIds");
      }
      const parsedId = adminUserIdSchema.safeParse(queryUserId);
      if (!parsedId.success) {
        throw new ValidationError(parsedId.error.issues[0]?.message || "Invalid userId format");
      }
      inputIds = deduplicateIds([parsedId.data]);
    }

    // Pre-lookup self-protection
    if (inputIds.some((id) => isSelfIdentifier(id, admin.userId))) {
      throw new ForbiddenError("Cannot remove your own admin account");
    }

    const supabase = getSupabaseAdmin();
    const { matchedProfiles, notFoundIds } = await resolveTargetProfiles(supabase, inputIds);

    if (matchedProfiles.length === 0) {
      throw new NotFoundError("User");
    }

    // Post-lookup self-protection
    if (matchedProfiles.some((p) => isSelfProfile(p, admin.userId))) {
      throw new ForbiddenError("Cannot remove your own admin account");
    }

    const matchedIds = matchedProfiles.map((p) => p.id);
    const { data: deletedRows, error: dbError } = await supabase
      .from("profiles")
      .delete()
      .in("id", matchedIds)
      .select("id, email, rank, is_blocked");

    if (dbError) {
      throw new DatabaseError(`Failed to remove user: ${dbError.message}`);
    }

    // TOCTOU guard: concurrent deletion already removed all targeted rows
    if (!deletedRows || deletedRows.length === 0) {
      throw new NotFoundError("User");
    }

    const actuallyDeleted = deletedRows as ProfileRow[];
    const deletedEmails = actuallyDeleted.map((p) => p.email?.toLowerCase() || p.id.toLowerCase());
    await Promise.all(deletedEmails.map((email) => bumpAuthVersion(email)));

    if (isBulk) {
      await logAuditEvent({
        action: "BULK_DELETE_USERS",
        adminId: admin.userId,
        adminEmail: admin.userId,
        details: {
          count: actuallyDeleted.length,
          targetEmails: deletedEmails,
        },
      });
    } else {
      const target = actuallyDeleted[0];
      await logAuditEvent({
        action: "DELETE_USER",
        adminId: admin.userId,
        adminEmail: admin.userId,
        targetId: target.id,
        targetEmail: target.email || undefined,
        details: {
          previousRank: target.rank,
          wasBlocked: target.is_blocked,
        },
      });
    }

    return success({
      deleted: true,
      deletedCount: actuallyDeleted.length,
      notFoundIds,
    });
  } catch (err: unknown) {
    if (err instanceof AppError) return errorFromAppError(err);
    return error("Failed to remove user", 500);
  }
}
