// Pure shared admin constants, Zod v4 schemas, and PostgREST search sanitizer.
// Zero server-only imports so both API routes and client components can import safely (AF-02).
import { z } from "zod";

export const ADMIN_USER_RANKS = ["not_whitelisted", "basic", "pro", "admin"] as const;
export type AdminUserRank = (typeof ADMIN_USER_RANKS)[number];

export const PREAPPROVE_RANKS = ["basic", "pro", "admin"] as const;
export type PreapproveRank = (typeof PREAPPROVE_RANKS)[number];

export const USER_SORT_OPTIONS = ["newest", "oldest", "email_asc", "rank"] as const;
export type UserSortOption = (typeof USER_SORT_OPTIONS)[number];

export const USER_STATUS_FILTERS = ["active", "blocked"] as const;
export type UserStatusFilter = (typeof USER_STATUS_FILTERS)[number];

export const ADMIN_AUDIT_ACTIONS = [
  "CREATE_USER",
  "UPDATE_USER_RANK",
  "BLOCK_USER",
  "UNBLOCK_USER",
  "DELETE_USER",
  "BULK_UPDATE_USERS",
  "BULK_DELETE_USERS",
  "UPDATE_RANK_CONFIG",
  "CREATE_GEM",
  "UPDATE_GEM",
  "DELETE_GEM",
  "CREATE_PERSONA",
  "UPDATE_PERSONA",
  "DELETE_PERSONA",
] as const;
export type AdminAuditAction = (typeof ADMIN_AUDIT_ACTIONS)[number];

export const MAX_BULK_USER_IDS = 100;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidAdminUserId(id: unknown): id is string {
  if (typeof id !== "string") return false;
  const trimmed = id.trim();
  return EMAIL_REGEX.test(trimmed) || UUID_REGEX.test(trimmed);
}

export const adminUserIdSchema = z
  .string()
  .trim()
  .min(1, "userId is required")
  .refine((val) => isValidAdminUserId(val), {
    message: "Invalid userId format",
  });

export const createUserSchema = z
  .object({
    email: z.string().trim().toLowerCase().pipe(z.email("Invalid email address")),
    rank: z.enum(PREAPPROVE_RANKS).default("basic"),
  })
  .strict();

export const patchUsersSchema = z
  .union([
    z
      .object({
        userId: adminUserIdSchema,
        rank: z.enum(ADMIN_USER_RANKS).optional(),
        is_blocked: z.boolean().optional(),
      })
      .strict(),
    z
      .object({
        userIds: z.array(adminUserIdSchema).min(1).max(MAX_BULK_USER_IDS),
        rank: z.enum(ADMIN_USER_RANKS).optional(),
        is_blocked: z.boolean().optional(),
      })
      .strict(),
  ])
  .refine((v) => v.rank !== undefined || v.is_blocked !== undefined, {
    message: "No valid fields to update",
  });

export const deleteUsersSchema = z.union([
  z.object({ userId: adminUserIdSchema }).strict(),
  z.object({ userIds: z.array(adminUserIdSchema).min(1).max(MAX_BULK_USER_IDS) }).strict(),
]);

export function isValidAuditAction(action: string): action is AdminAuditAction {
  return (ADMIN_AUDIT_ACTIONS as readonly string[]).includes(action);
}

export function isValidUserRank(rank: unknown): rank is AdminUserRank {
  return typeof rank === "string" && (ADMIN_USER_RANKS as readonly string[]).includes(rank);
}

export function isValidUserSort(sort: string): sort is UserSortOption {
  return (USER_SORT_OPTIONS as readonly string[]).includes(sort);
}

export function isValidUserStatus(status: string): status is UserStatusFilter {
  return (USER_STATUS_FILTERS as readonly string[]).includes(status);
}

/**
 * Strips PostgREST filter delimiters (comma, parens, quotes, asterisk, backslash)
 * and escapes SQL LIKE wildcards (% and _).
 */
export function sanitizePostgrestSearch(raw: string): string {
  return raw
    .trim()
    .slice(0, 100)
    .replace(/[,()\\*"]/g, "")
    .replace(/[%_]/g, "\\$&");
}
