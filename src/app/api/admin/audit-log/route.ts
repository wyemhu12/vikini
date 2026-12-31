// Admin API route - Audit log viewer with filtering, search, and pagination
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { requireAdminUser } from "@/lib/features/auth/requireApprovedUser";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { runWithRequestContext } from "@/lib/core/requestContext.server";
import { AppError, DatabaseError, ValidationError } from "@/lib/utils/errors";
import { success, errorFromAppError, error, rateLimitError } from "@/lib/utils/apiResponse";
import {
  isValidAuditAction,
  sanitizePostgrestSearch,
  type AdminAuditAction,
} from "@/lib/features/admin/adminValidators";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const NON_NEGATIVE_INT_REGEX = /^\d+$/;

function parseAuditQueryParams(req?: NextRequest): {
  limit: number;
  offset: number;
  action: AdminAuditAction | null;
  q: string;
} {
  const sp = req?.nextUrl?.searchParams;
  const limitRaw = sp?.get("limit");
  const offsetRaw = sp?.get("offset");
  const actionRaw = sp?.get("action");
  const qRaw = sp?.get("q") ?? "";

  let limit = DEFAULT_LIMIT;
  if (limitRaw !== null && limitRaw !== undefined && limitRaw !== "") {
    if (!NON_NEGATIVE_INT_REGEX.test(limitRaw)) {
      throw new ValidationError("limit must be a positive integer between 1 and 100");
    }
    const parsedLimit = Number(limitRaw);
    if (!Number.isSafeInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > MAX_LIMIT) {
      throw new ValidationError("limit must be a positive integer between 1 and 100");
    }
    limit = parsedLimit;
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

  let action: AdminAuditAction | null = null;
  if (actionRaw !== null && actionRaw !== undefined && actionRaw !== "" && actionRaw !== "all") {
    if (!isValidAuditAction(actionRaw)) {
      throw new ValidationError("Invalid audit action filter");
    }
    action = actionRaw;
  }

  return {
    limit,
    offset,
    action,
    q: sanitizePostgrestSearch(qRaw),
  };
}

// GET: Fetch audit logs (newest first, filtered & paginated)
export async function GET(req?: NextRequest) {
  return runWithRequestContext(req, async () => {
    try {
      const { userId } = await requireAdminUser({ req, route: "/api/admin/audit-log" });
      const rl = await consumeRateLimit(`admin-audit-log:${userId}`, {
        limit: 60,
        windowSeconds: 60,
      });
      if (!rl.allowed) {
        return rateLimitError("Too many audit log requests. Please wait.", rl.retryAfterSeconds);
      }
      const { limit, offset, action, q } = parseAuditQueryParams(req);

      const supabase = getSupabaseAdmin();
      let query = supabase.from("admin_audit_logs").select("*", { count: "exact" });

      if (action) {
        query = query.eq("action", action);
      }
      if (q) {
        query = query.or(
          `admin_email.ilike.%${q}%,target_email.ilike.%${q}%,target_id.ilike.%${q}%`
        );
      }

      const {
        data,
        count,
        error: dbError,
      } = await query.order("created_at", { ascending: false }).range(offset, offset + limit - 1);

      if (dbError) {
        // Table might not exist yet
        if (dbError.message.includes("does not exist") || dbError.code === "42P01") {
          return success({
            logs: [],
            tableExists: false,
            pagination: { total: 0, limit, offset, hasMore: false },
          });
        }
        throw new DatabaseError(dbError.message);
      }

      const logs = data || [];
      const total = typeof count === "number" ? count : logs.length;
      const hasMore = offset + logs.length < total;

      return success({
        logs,
        tableExists: true,
        pagination: {
          total,
          limit,
          offset,
          hasMore,
        },
      });
    } catch (err: unknown) {
      if (err instanceof AppError) return errorFromAppError(err);
      return error("Failed to fetch audit logs", 500);
    }
  });
}
