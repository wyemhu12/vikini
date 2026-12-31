// Audit log helper - writes admin actions to admin_audit_logs table
import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { DatabaseError } from "@/lib/utils/errors";
import { extractRequestClientMeta, logger } from "@/lib/utils/logger";

export interface AuditEvent {
  action: string;
  adminId: string;
  adminEmail?: string;
  targetId?: string;
  targetEmail?: string;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
  userAgent?: string | null;
  req?: { headers?: Headers | { get?: (name: string) => string | null } } | null;
  strict?: boolean;
}

/**
 * Extract bounded client IP and User-Agent metadata from a Request-like object for audit logs.
 */
export function extractAuditRequestMetadata(req?: AuditEvent["req"]): {
  ipAddress: string | null;
  userAgent: string | null;
} {
  return extractRequestClientMeta(req);
}

/**
 * Log an admin action to `admin_audit_logs`.
 * Emits structured audit stdout, stores client IP / User-Agent (with 42703 rolling-deploy fallback),
 * logs DB write failures at `error` level (so production error tracking alerts), and optionally fails closed.
 */
export async function logAuditEvent(event: AuditEvent): Promise<void> {
  const logCtx = logger.withContext("AuditLog");
  const reqMeta =
    event.ipAddress !== undefined || event.userAgent !== undefined
      ? {
          ipAddress: event.ipAddress ?? null,
          userAgent: event.userAgent ?? null,
        }
      : extractAuditRequestMetadata(event.req);

  logCtx.audit(event.action, event.adminId, {
    targetId: event.targetId,
    targetEmail: event.targetEmail,
    ...(reqMeta.ipAddress ? { ipAddress: reqMeta.ipAddress } : {}),
    details: event.details,
  });

  const baseRow = {
    action: event.action,
    admin_id: event.adminId,
    admin_email: event.adminEmail || null,
    target_id: event.targetId || null,
    target_email: event.targetEmail || null,
    details: event.details || {},
  };

  try {
    const supabase = getSupabaseAdmin();
    const firstAttempt = await supabase.from("admin_audit_logs").insert({
      ...baseRow,
      ip_address: reqMeta.ipAddress,
      user_agent: reqMeta.userAgent,
    });

    let finalError = firstAttempt.error as { code?: string; message?: string } | null;

    // Rolling-deploy compatibility: retry without new columns if migration has not landed yet.
    if (finalError && finalError.code === "42703") {
      const fallbackAttempt = await supabase.from("admin_audit_logs").insert(baseRow);
      finalError = fallbackAttempt.error as { code?: string; message?: string } | null;
    }

    if (finalError) {
      logCtx.error("Failed to write audit log to DB", {
        action: event.action,
        code: finalError.code,
        error: finalError.message,
      });
      if (event.strict) {
        throw new DatabaseError(`Failed to write audit log: ${finalError.message ?? "unknown"}`);
      }
    }
  } catch (err: unknown) {
    if (err instanceof DatabaseError && event.strict) {
      throw err;
    }
    const message = err instanceof Error ? err.message : "Unknown error";
    logCtx.error("Audit log DB write failed", { action: event.action, error: message });
    if (event.strict) {
      throw new DatabaseError(`Failed to write audit log: ${message}`);
    }
  }
}
