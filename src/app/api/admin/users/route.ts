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
  patchUsersSchema,
} from "@/lib/features/admin/adminValidators";
import { enforceAdminMutationRateLimit } from "@/lib/features/admin/adminRateLimit.server";
import {
  USER_PROFILE_COLUMNS,
  deduplicateIds,
  isSelfIdentifier,
  isSelfProfile,
  parseListParams,
  resolveTargetProfiles,
  type ProfileRow,
  type ProfileUpdates,
} from "./usersRouteHelpers";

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
