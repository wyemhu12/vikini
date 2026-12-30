// /lib/features/gems/gems.ts
import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getCachedGems, setCachedGems, invalidateGemsCache } from "@/lib/core/cache";
import { NotFoundError, ForbiddenError, DatabaseError } from "@/lib/utils/errors";

interface GemPayload {
  name?: string;
  description?: string;
  instruction?: string;
  instructions?: string;
  icon?: string;
  color?: string;
  [key: string]: unknown;
}

interface NormalizedGemPayload {
  name: string;
  description: string;
  instruction: string;
  icon: string;
  color: string;
}

interface GemVersion {
  version: number;
  instructions: string;
}

interface GemRow {
  id: string;
  name?: string;
  description?: string;
  instruction?: string;
  instructions?: string;
  icon?: string;
  color?: string;
  is_premade?: boolean;
  isPremade?: boolean;
  user_id?: string;
  userId?: string;
  latestVersion?: number;
  [key: string]: unknown;
}

interface TryInsertGemVersionParams {
  gemId: string;
  instructions: string;
  createdBy: string;
}

// ------------------------------
// Helpers
// ------------------------------
function normalizeGemPayload(payload: unknown): NormalizedGemPayload {
  const body = payload && typeof payload === "object" ? (payload as GemPayload) : {};

  const instruction =
    typeof body.instructions === "string"
      ? body.instructions
      : typeof body.instruction === "string"
        ? body.instruction
        : "";

  return {
    name: typeof body.name === "string" ? body.name : "New GEM",
    description: typeof body.description === "string" ? body.description : "",
    instruction,
    icon: typeof body.icon === "string" ? body.icon : (body.icon ?? ""),
    color: typeof body.color === "string" ? body.color : (body.color ?? ""),
  };
}

async function tryGetLatestGemVersion(
  supabase: SupabaseClient,
  gemId: string
): Promise<GemVersion | null> {
  // Returns { version, instructions } or null. Safe to call even if table doesn't exist.
  const q = await supabase
    .from("gem_versions")
    .select("version,instructions")
    .eq("gem_id", gemId)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (q.error) return null;

  return {
    version: typeof q.data?.version === "number" ? q.data.version : 0,
    instructions: typeof q.data?.instructions === "string" ? q.data.instructions : "",
  };
}

async function tryInsertGemVersion(
  supabase: SupabaseClient,
  { gemId, instructions, createdBy }: TryInsertGemVersionParams
): Promise<GemVersion | null> {
  // Determine next version (max + 1)
  const prev = await supabase
    .from("gem_versions")
    .select("version")
    .eq("gem_id", gemId)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (prev.error) return null;

  const nextVersion = (typeof prev.data?.version === "number" ? prev.data.version : 0) + 1;

  // Prefer schema: gem_id, version, instructions, created_by
  const ins1 = await supabase
    .from("gem_versions")
    .insert({
      gem_id: gemId,
      version: nextVersion,
      instructions,
      created_by: createdBy,
    })
    .select("gem_id,version,instructions")
    .single();

  if (!ins1.error) return ins1.data as GemVersion;

  // Fallback: no created_by column
  const ins2 = await supabase
    .from("gem_versions")
    .insert({
      gem_id: gemId,
      version: nextVersion,
      instructions,
    })
    .select("gem_id,version,instructions")
    .single();

  if (ins2.error) return null;
  return ins2.data as GemVersion;
}

// ------------------------------
// Exports
// ------------------------------

export async function listGems(): Promise<GemRow[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("gems")
    .select("*")
    .order("name", { ascending: true });
  if (error) throw new DatabaseError(`listGems failed: ${error.message}`);
  return (data || []) as GemRow[];
}

export async function getGemInstructionsForConversation(
  userId: string,
  conversationId: string,
  preloadedGemId?: string | null
): Promise<string> {
  const supabase = getSupabaseAdmin();

  if (!conversationId) return "";

  let gemId: string | null | undefined = preloadedGemId;
  if (gemId === undefined) {
    const { data: convo, error: convoErr } = await supabase
      .from("conversations")
      .select("gem_id,user_id")
      .eq("id", conversationId)
      .maybeSingle();

    if (convoErr) {
      throw new DatabaseError(
        `getGemInstructionsForConversation convo failed: ${convoErr.message}`
      );
    }
    if (!convo) return "";

    // If user_id exists on the row, enforce ownership (defense-in-depth; chat route already authenticates).
    const convoRow = convo as { user_id?: string; gem_id?: string };
    if (typeof convoRow.user_id === "string" && convoRow.user_id !== userId) {
      throw new ForbiddenError();
    }

    gemId = convoRow?.gem_id;
  }

  if (!gemId) return "";

  // Defense-in-depth: verify gem ownership/premade status before reading instructions
  const { data: gem, error: gemErr } = await supabase
    .from("gems")
    .select("id, user_id, is_premade")
    .eq("id", gemId)
    .maybeSingle();

  if (gemErr) {
    throw new DatabaseError(`getGemInstructionsForConversation gem failed: ${gemErr.message}`);
  }
  if (!gem) return "";

  const gemRow = gem as {
    id?: string;
    user_id?: string | null;
    is_premade?: boolean | null;
  };
  if (!gemRow.is_premade && gemRow.user_id !== userId) {
    throw new ForbiddenError("You do not have permission to access this gem");
  }

  // Fail-closed read of latest gem_versions instructions (table `gems` stores metadata only)
  const { data: latestVersion, error: versionErr } = await supabase
    .from("gem_versions")
    .select("version,instructions")
    .eq("gem_id", gemId)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (versionErr) {
    throw new DatabaseError(
      `getGemInstructionsForConversation version failed: ${versionErr.message}`
    );
  }

  const versionRow = latestVersion as { version?: number; instructions?: string } | null;
  return typeof versionRow?.instructions === "string" ? versionRow.instructions : "";
}

export async function getGemsForUser(userId: string): Promise<GemRow[]> {
  // Try to get from cache first
  const cached = await getCachedGems<GemRow[]>(userId);
  if (cached !== null) {
    return cached;
  }

  const supabase = getSupabaseAdmin();

  // Parallel parameterized `.eq()` queries (no PostgREST `.or()` string interpolation).
  const [premadeRes, ownRes] = await Promise.all([
    supabase.from("gems").select("*").eq("is_premade", true).order("name", { ascending: true }),
    supabase.from("gems").select("*").eq("user_id", userId).order("name", { ascending: true }),
  ]);

  let gems: GemRow[] | null = null;
  if (!premadeRes.error && !ownRes.error) {
    const byId = new Map<string, GemRow>();
    for (const row of (premadeRes.data || []) as GemRow[]) {
      byId.set(row.id, row);
    }
    for (const row of (ownRes.data || []) as GemRow[]) {
      if (!byId.has(row.id)) byId.set(row.id, row);
    }
    gems = Array.from(byId.values()).sort((a, b) =>
      String(a.name ?? "").localeCompare(String(b.name ?? ""))
    );
  } else {
    // Fail-closed fallback: retry user-owned gems with camelCase owner column if needed
    const camelOwnRes = await supabase
      .from("gems")
      .select("*")
      .eq("userId", userId)
      .order("name", { ascending: true });
    if (camelOwnRes.error) {
      const msg = ownRes.error?.message || premadeRes.error?.message || camelOwnRes.error.message;
      throw new DatabaseError(`getGemsForUser failed: ${msg}`);
    }
    const byId = new Map<string, GemRow>();
    if (!premadeRes.error) {
      for (const row of (premadeRes.data || []) as GemRow[]) {
        byId.set(row.id, row);
      }
    }
    for (const row of (camelOwnRes.data || []) as GemRow[]) {
      if (!byId.has(row.id)) byId.set(row.id, row);
    }
    gems = Array.from(byId.values()).sort((a, b) =>
      String(a.name ?? "").localeCompare(String(b.name ?? ""))
    );
  }

  // Enrich with latest gem_versions when available
  const ids = (gems || []).map((g) => g?.id).filter(Boolean) as string[];

  const fallbackEnriched = (gems || []).map(
    (g): GemRow => ({
      ...g,
      latestVersion: 0,
      instructions:
        (typeof g?.instructions === "string" && g.instructions) ||
        (typeof g?.instruction === "string" && g.instruction) ||
        "",
    })
  );

  if (!ids.length) {
    // Store in cache (non-blocking)
    await setCachedGems(userId, fallbackEnriched);
    return fallbackEnriched;
  }

  const vq = await supabase
    .from("gem_versions")
    .select("gem_id,version,instructions")
    .in("gem_id", ids)
    .order("version", { ascending: false });

  if (vq.error || !Array.isArray(vq.data)) {
    // Store in cache (non-blocking)
    await setCachedGems(userId, fallbackEnriched);
    return fallbackEnriched;
  }

  const latestByGem = new Map<string, GemVersion>();
  for (const row of vq.data) {
    const versionRow = row as { gem_id?: string; version?: number; instructions?: string };
    const gemId = versionRow?.gem_id;
    if (!gemId || latestByGem.has(gemId)) continue;
    latestByGem.set(gemId, {
      version: typeof versionRow?.version === "number" ? versionRow.version : 0,
      instructions: typeof versionRow?.instructions === "string" ? versionRow.instructions : "",
    });
  }

  const result = (gems || []).map((g): GemRow => {
    const latest = latestByGem.get(g.id);
    const fallback =
      (typeof g?.instructions === "string" && g.instructions) ||
      (typeof g?.instruction === "string" && g.instruction) ||
      "";
    return {
      ...g,
      latestVersion: latest ? latest.version : 0,
      instructions: latest ? latest.instructions : fallback,
    };
  });

  // Store in cache (non-blocking)
  await setCachedGems(userId, result);

  return result;
}

export async function createGem(userId: string, payload: unknown): Promise<GemRow> {
  const supabase = getSupabaseAdmin();
  const body = normalizeGemPayload(payload);

  // Insert gem (prefer owner column user_id; fall back to userId)
  let created: GemRow | null = null;

  const attempt1 = await supabase
    .from("gems")
    .insert({
      user_id: userId,
      name: body.name,
      description: body.description,
      icon: body.icon,
      color: body.color,
    })
    .select("*")
    .single();

  if (!attempt1.error) {
    created = attempt1.data as GemRow;
  } else {
    const attempt2 = await supabase
      .from("gems")
      .insert({
        userId,
        name: body.name,
        description: body.description,
        icon: body.icon,
        color: body.color,
      })
      .select("*")
      .single();

    if (attempt2.error) throw new DatabaseError(`createGem failed: ${attempt2.error.message}`);
    created = attempt2.data as GemRow;
  }

  // Create initial version when gem_versions exists (non-fatal if not)
  let latestVersion = 0;
  let instructions =
    (typeof created?.instructions === "string" && created.instructions) ||
    (typeof created?.instruction === "string" && created.instruction) ||
    "";

  if (created?.id) {
    const ins = await tryInsertGemVersion(supabase, {
      gemId: created.id,
      instructions: body.instruction,
      createdBy: userId,
    });

    if (ins) {
      latestVersion = typeof ins.version === "number" ? ins.version : 1;
      instructions = typeof ins.instructions === "string" ? ins.instructions : instructions;
    }
  }

  const result = { ...created, latestVersion, instructions };

  // Invalidate cache after creating gem
  await invalidateGemsCache(userId);

  return result;
}

export async function updateGem(userId: string, gemId: string, payload: unknown): Promise<GemRow> {
  const supabase = getSupabaseAdmin();
  const payloadObj = payload && typeof payload === "object" ? (payload as GemPayload) : {};

  // Enforce ownership + premade read-only (defense-in-depth)
  const { data: existing, error: existingErr } = await supabase
    .from("gems")
    .select("*")
    .eq("id", gemId)
    .maybeSingle();

  if (existingErr) throw new DatabaseError(`updateGem read failed: ${existingErr.message}`);
  if (!existing) throw new NotFoundError("Gem");

  const existingRow = existing as GemRow;
  const isPremade = existingRow?.is_premade === true || existingRow?.isPremade === true;
  if (isPremade) throw new ForbiddenError("Premade gem is read-only");

  const owner =
    (typeof existingRow?.user_id === "string" && existingRow.user_id) ||
    (typeof existingRow?.userId === "string" && existingRow.userId) ||
    "";
  if (owner && owner !== userId) throw new ForbiddenError();

  // Only patch fields explicitly supplied by the caller so partial PATCH never wipes metadata
  const patch: Record<string, unknown> = {};
  if (typeof payloadObj.name === "string") patch.name = payloadObj.name;
  if (typeof payloadObj.description === "string") patch.description = payloadObj.description;
  if (typeof payloadObj.icon === "string") patch.icon = payloadObj.icon;
  if (typeof payloadObj.color === "string") patch.color = payloadObj.color;

  let updated: GemRow | null = null;

  if (Object.keys(patch).length > 0) {
    const attempt1 = await supabase
      .from("gems")
      .update(patch)
      .eq("id", gemId)
      .eq("user_id", userId)
      .select("*")
      .single();

    if (!attempt1.error) {
      updated = attempt1.data as GemRow;
    } else {
      const attempt2 = await supabase
        .from("gems")
        .update(patch)
        .eq("id", gemId)
        .eq("userId", userId)
        .select("*")
        .single();

      if (attempt2.error) throw new DatabaseError(`updateGem failed: ${attempt2.error.message}`);
      updated = attempt2.data as GemRow;
    }
  } else {
    updated = existingRow;
  }

  // Create a new gem_versions row when instructions are provided (non-fatal if gem_versions doesn't exist)
  let latestVersion = 0;
  let instructions =
    (typeof updated?.instructions === "string" && updated.instructions) ||
    (typeof updated?.instruction === "string" && updated.instruction) ||
    "";

  const instructionsText =
    typeof payloadObj.instructions === "string"
      ? payloadObj.instructions
      : typeof payloadObj.instruction === "string"
        ? payloadObj.instruction
        : undefined;

  if (instructionsText !== undefined) {
    const ins = await tryInsertGemVersion(supabase, {
      gemId,
      instructions: instructionsText,
      createdBy: userId,
    });

    if (ins) {
      latestVersion = typeof ins.version === "number" ? ins.version : 0;
      instructions = typeof ins.instructions === "string" ? ins.instructions : instructions;
    }
  }

  // If version insert didn't happen, still try to read latest version for consistency
  if (!latestVersion) {
    const latest = await tryGetLatestGemVersion(supabase, gemId);
    if (latest) {
      latestVersion = typeof latest.version === "number" ? latest.version : 0;
      instructions = typeof latest.instructions === "string" ? latest.instructions : instructions;
    }
  }

  const result = { ...updated, latestVersion, instructions };

  // Invalidate cache after updating gem
  await invalidateGemsCache(userId);

  return result;
}

export async function deleteGem(userId: string, gemId: string): Promise<{ ok: boolean }> {
  const supabase = getSupabaseAdmin();

  // Enforce ownership + premade read-only (defense-in-depth)
  const { data: existing, error: existingErr } = await supabase
    .from("gems")
    .select("*")
    .eq("id", gemId)
    .maybeSingle();

  if (existingErr) throw new DatabaseError(`deleteGem read failed: ${existingErr.message}`);
  if (!existing) return { ok: true };

  const existingRow = existing as GemRow;
  const isPremade = existingRow?.is_premade === true || existingRow?.isPremade === true;
  if (isPremade) throw new ForbiddenError("Premade gem is read-only");

  const owner =
    (typeof existingRow?.user_id === "string" && existingRow.user_id) ||
    (typeof existingRow?.userId === "string" && existingRow.userId) ||
    "";
  if (owner && owner !== userId) throw new ForbiddenError();

  const attempt1 = await supabase.from("gems").delete().eq("id", gemId).eq("user_id", userId);
  if (!attempt1.error) {
    // Invalidate cache after deleting gem
    await invalidateGemsCache(userId);
    return { ok: true };
  }

  const attempt2 = await supabase.from("gems").delete().eq("id", gemId).eq("userId", userId);
  if (attempt2.error) throw new DatabaseError(`deleteGem failed: ${attempt2.error.message}`);

  // Invalidate cache after deleting gem
  await invalidateGemsCache(userId);

  return { ok: true };
}
