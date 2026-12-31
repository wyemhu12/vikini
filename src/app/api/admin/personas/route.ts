// Admin API route - Personas management
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/lib/features/auth/requireApprovedUser";
import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { runWithRequestContext } from "@/lib/core/requestContext.server";
import { logAuditEvent } from "@/lib/features/admin/auditLog";
import { enforceAdminMutationRateLimit } from "@/lib/features/admin/adminRateLimit.server";
import { ValidationError, DatabaseError, NotFoundError, AppError } from "@/lib/utils/errors";
import { success, errorFromAppError, error } from "@/lib/utils/apiResponse";

const adminPersonaBaseSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  description: z.string().max(1000).optional().nullable(),
  tone: z.string().max(64).optional(),
  icon: z.string().max(64).optional().nullable(),
  color: z.string().max(64).optional().nullable(),
  useEmojis: z.boolean().optional(),
  use_emojis: z.boolean().optional(),
  useHeadersLists: z.boolean().optional(),
  use_headers_lists: z.boolean().optional(),
  userContext: z.string().max(5000).optional().nullable(),
  user_context: z.string().max(5000).optional().nullable(),
  customInstructions: z.string().max(10000).optional().nullable(),
  custom_instructions: z.string().max(10000).optional().nullable(),
});

const createPersonaSchema = adminPersonaBaseSchema;
const updatePersonaSchema = adminPersonaBaseSchema.extend({
  id: z.string().trim().min(1, "ID is required"),
});

async function parsePersonaJson(req: NextRequest): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new ValidationError("Invalid JSON body");
  }
}

function parseWithSchema<T>(schema: z.ZodType<T>, raw: unknown): T {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new ValidationError(first?.message || "Invalid request payload");
  }
  return result.data;
}

// GET: List all premade personas
export async function GET(req?: NextRequest) {
  return runWithRequestContext(req, async () => {
    try {
      await requireAdminUser({ req, route: "/api/admin/personas" });

      const supabase = getSupabaseAdmin();
      const { data, error: dbError } = await supabase
        .from("personas")
        .select("*")
        .eq("is_premade", true)
        .order("name");

      if (dbError) throw new DatabaseError(dbError.message);

      return success({ personas: data || [] });
    } catch (err: unknown) {
      if (err instanceof AppError) return errorFromAppError(err);
      return error("Failed to list personas", 500);
    }
  });
}

// POST: Create a new premade persona
export async function POST(req: NextRequest) {
  return runWithRequestContext(req, async () => {
    try {
      const admin = await requireAdminUser({ req, route: "/api/admin/personas" });
      const rl = await enforceAdminMutationRateLimit(admin.userId, "personas");
      if (rl) return rl;
      const adminEmail = admin.userId;

      const parsed = parseWithSchema(createPersonaSchema, await parsePersonaJson(req));
      const { name, description, tone, icon, color } = parsed;
      const use_emojis = parsed.useEmojis ?? parsed.use_emojis;
      const use_headers_lists = parsed.useHeadersLists ?? parsed.use_headers_lists;
      const user_context = parsed.userContext ?? parsed.user_context;
      const custom_instructions = parsed.customInstructions ?? parsed.custom_instructions;

      const supabase = getSupabaseAdmin();
      const { data, error: dbError } = await supabase
        .from("personas")
        .insert({
          name,
          description,
          tone: tone ?? "default",
          use_emojis: use_emojis ?? true,
          use_headers_lists: use_headers_lists ?? true,
          user_context,
          custom_instructions,
          icon,
          color,
          is_premade: true,
          user_id: "SYSTEM",
        })
        .select()
        .single();

      if (dbError) throw new DatabaseError(dbError.message);

      await logAuditEvent({
        action: "CREATE_PERSONA",
        adminId: adminEmail,
        adminEmail,
        targetId: data.id,
        req,
        details: { name, before: null, after: data },
      });

      return success({ persona: data });
    } catch (err: unknown) {
      if (err instanceof AppError) return errorFromAppError(err);
      return error("Failed to create persona", 500);
    }
  });
}

// PUT: Update an existing premade persona
export async function PUT(req: NextRequest) {
  return runWithRequestContext(req, async () => {
    try {
      const admin = await requireAdminUser({ req, route: "/api/admin/personas" });
      const rl = await enforceAdminMutationRateLimit(admin.userId, "personas");
      if (rl) return rl;
      const adminEmail = admin.userId;

      const parsed = parseWithSchema(updatePersonaSchema, await parsePersonaJson(req));
      const { id, name, description, tone, icon, color } = parsed;
      const use_emojis = parsed.useEmojis ?? parsed.use_emojis;
      const use_headers_lists = parsed.useHeadersLists ?? parsed.use_headers_lists;
      const user_context = parsed.userContext ?? parsed.user_context;
      const custom_instructions = parsed.customInstructions ?? parsed.custom_instructions;

      const supabase = getSupabaseAdmin();

      const updatePayload = {
        name,
        description,
        tone,
        use_emojis,
        use_headers_lists,
        user_context,
        custom_instructions,
        icon,
        color,
      };

      const beforeRes = (await supabase
        .from("personas")
        .select("*")
        .eq("id", id)
        .eq("is_premade", true)
        .maybeSingle()) as { data?: unknown; error?: { message: string } | null } | undefined;
      if (beforeRes?.error) {
        throw new DatabaseError(beforeRes.error.message);
      }
      const beforePersona = beforeRes?.data;

      const { data, error: dbError } = await supabase
        .from("personas")
        .update(updatePayload)
        .eq("id", id)
        .eq("is_premade", true)
        .select()
        .maybeSingle();

      if (dbError) throw new DatabaseError(dbError.message);
      if (!data) throw new NotFoundError("Persona");

      await logAuditEvent({
        action: "UPDATE_PERSONA",
        adminId: adminEmail,
        adminEmail,
        targetId: id,
        req,
        details: { before: beforePersona ?? null, after: data, updates: updatePayload },
      });

      return success({ persona: data });
    } catch (err: unknown) {
      if (err instanceof AppError) return errorFromAppError(err);
      return error("Failed to update persona", 500);
    }
  });
}

// DELETE: Delete a premade persona
export async function DELETE(req: NextRequest) {
  return runWithRequestContext(req, async () => {
    try {
      const admin = await requireAdminUser({ req, route: "/api/admin/personas" });
      const rl = await enforceAdminMutationRateLimit(admin.userId, "personas");
      if (rl) return rl;
      const adminEmail = admin.userId;

      const { searchParams } = new URL(req.url);
      const personaId = searchParams.get("id");

      if (!personaId) {
        throw new ValidationError("Missing persona ID");
      }

      const supabase = getSupabaseAdmin();
      const { data: deleted, error: dbError } = await supabase
        .from("personas")
        .delete()
        .eq("id", personaId)
        .eq("is_premade", true)
        .select("*")
        .maybeSingle();

      if (dbError) throw new DatabaseError(dbError.message);
      if (!deleted) throw new NotFoundError("Persona");

      await logAuditEvent({
        action: "DELETE_PERSONA",
        adminId: adminEmail,
        adminEmail,
        targetId: personaId,
        req,
        details: { before: deleted, after: null },
      });

      return success({ success: true });
    } catch (err: unknown) {
      if (err instanceof AppError) return errorFromAppError(err);
      return error("Failed to delete persona", 500);
    }
  });
}
