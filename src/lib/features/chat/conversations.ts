// /lib/features/chat/conversations.ts
import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { deleteFilesByConversation } from "@/lib/features/files/fileService.server";
import { CONVERSATION_DEFAULTS } from "@/lib/utils/constants";
import {
  DEFAULT_MODEL,
  SELECTABLE_MODELS,
  coerceStoredModel,
  isSelectableModelId,
  type SelectableModel,
} from "@/lib/core/modelRegistry";
import {
  getCachedConversations,
  setCachedConversations,
  invalidateConversationsCache,
} from "@/lib/core/cache";
import { NotFoundError, ForbiddenError, DatabaseError } from "@/lib/utils/errors";
import { decryptText } from "@/lib/core/encryption";
import { assertModelAllowedForUser } from "@/lib/core/limits";
import { extractMessageImageStoragePaths, removeOwnedStoragePaths } from "./storageCleanup";
import { logger } from "@/lib/utils/logger";

const convoLogger = logger.withContext("conversations");

// ------------------------------
// Deduplication: Prevent race conditions when creating conversations
// ------------------------------

interface PendingCreate {
  promise: Promise<Conversation | null>;
  timestamp: number;
}

// Map of userId -> pending conversation creation promise
// This prevents duplicate conversations when users spam-click "New Chat"
const pendingCreates = new Map<string, PendingCreate>();

// Cleanup stale pending entries (older than 30 seconds)
const PENDING_TTL_MS = 30000;

function cleanupPendingCreates(): void {
  const now = Date.now();
  for (const [key, entry] of pendingCreates.entries()) {
    if (now - entry.timestamp > PENDING_TTL_MS) {
      pendingCreates.delete(key);
    }
  }
}

// ------------------------------
// Constants (single source of truth: /lib/core/modelRegistry.ts)
// ------------------------------

// Backward-compatible exports
export { DEFAULT_MODEL };
export const AVAILABLE_MODELS: readonly SelectableModel[] = SELECTABLE_MODELS;

// ------------------------------
// Types
// ------------------------------

export interface Conversation {
  id: string;
  userId: string;
  title: string;
  createdAt: string | null;
  updatedAt: string | null;
  lastMessagePreview: string | null;
  gemId: string | null;
  personaId?: string | null;
  model: string;
  projectId: string | null;
  parentConversationId?: string | null;
  forkedFromMessageId?: string | null;
  gem: {
    name: string;
    icon: string | null;
    color: string | null;
  } | null;
  persona: {
    name: string;
    icon: string | null;
    color: string | null;
  } | null;
}

interface ConversationRow {
  id: string;
  user_id?: string;
  userId?: string;
  user?: string;
  owner?: string;
  created_by?: string;
  title?: string;
  created_at?: string;
  createdAt?: string;
  updated_at?: string;
  updatedAt?: string;
  last_message_preview?: string;
  lastMessagePreview?: string;
  gem_id?: string | null;
  gemId?: string | null;
  model?: string;
  project_id?: string | null;
  projectId?: string | null;
  parent_conversation_id?: string | null;
  parentConversationId?: string | null;
  forked_from_message_id?: string | null;
  forkedFromMessageId?: string | null;
  gems?: {
    name: string;
    icon: string | null;
    color: string | null;
  } | null;
  persona_id?: string | null;
  personaId?: string | null;
  personas?: {
    name: string;
    icon: string | null;
    color: string | null;
  } | null;
}

interface ConversationPayload {
  title?: string;
  model?: string;
  lastMessagePreview?: string | null;
  gemId?: string | null;
  projectId?: string | null;
  parent_conversation_id?: string | null;
  forked_from_message_id?: string | null;
}

// ------------------------------
// Row mappers
// ------------------------------
export function mapConversationRow(row: ConversationRow | null): Conversation | null {
  if (!row) return null;

  return {
    id: row.id,
    userId: row.user_id ?? row.userId ?? row.user ?? row.owner ?? row.created_by ?? "",
    title: row.title ?? CONVERSATION_DEFAULTS.TITLE,
    createdAt: row.created_at ?? row.createdAt ?? null,
    updatedAt: row.updated_at ?? row.updatedAt ?? null,
    lastMessagePreview: row.last_message_preview ?? row.lastMessagePreview ?? null,
    gemId: row.gem_id ?? row.gemId ?? null,
    personaId: row.persona_id ?? row.personaId ?? null,
    // NEW: model field for per-chat model selection
    model: coerceStoredModel(row.model ?? DEFAULT_MODEL),
    // NEW: project_id for RAG knowledge base
    projectId: row.project_id ?? row.projectId ?? null,
    parentConversationId: row.parent_conversation_id ?? row.parentConversationId ?? null,
    forkedFromMessageId: row.forked_from_message_id ?? row.forkedFromMessageId ?? null,
    gem: row.gems
      ? {
          name: row.gems.name,
          icon: row.gems.icon,
          color: row.gems.color,
        }
      : null,
    persona: row.personas
      ? {
          name: row.personas.name,
          icon: row.personas.icon,
          color: row.personas.color,
        }
      : null,
  };
}

export async function getConversationSafe(conversationId: string): Promise<Conversation | null> {
  const supabase = getSupabaseAdmin();

  // Try join on gems (supabase can join by relationship)
  const q1 = await supabase
    .from("conversations")
    .select("*,gems(name,icon,color),personas(name,icon,color)")
    .eq("id", conversationId)
    .maybeSingle();

  if (!q1.error) return mapConversationRow(q1.data);

  // Fallback: no relation or join not supported
  const q2 = await supabase
    .from("conversations")
    .select("*")
    .eq("id", conversationId)
    .maybeSingle();
  if (q2.error) throw new DatabaseError(`getConversation failed: ${q2.error.message}`);
  return mapConversationRow(q2.data);
}

// Pagination options for listing conversations
export interface ListConversationsOptions {
  limit?: number;
  offset?: number;
}

// Default pagination values
const DEFAULT_CONVERSATIONS_LIMIT = 50;
const MAX_CONVERSATIONS_LIMIT = 200;

// Result type for paginated conversations
export interface PaginatedConversations {
  conversations: Conversation[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

async function listConversationsSafe(
  userId: string,
  options: ListConversationsOptions = {}
): Promise<PaginatedConversations> {
  const supabase = getSupabaseAdmin();

  // Validate and clamp pagination values
  const limit = Math.min(
    Math.max(1, options.limit || DEFAULT_CONVERSATIONS_LIMIT),
    MAX_CONVERSATIONS_LIMIT
  );
  const offset = Math.max(0, options.offset || 0);

  // Try primary schema: user_id with pagination
  const q1 = await supabase
    .from("conversations")
    .select("*,gems(name,icon,color),personas(name,icon,color)", { count: "exact" })
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (!q1.error) {
    const conversations = (q1.data || [])
      .map(mapConversationRow)
      .filter((c): c is Conversation => c !== null);
    const total = q1.count || 0;
    return {
      conversations,
      total,
      limit,
      offset,
      hasMore: offset + conversations.length < total,
    };
  }

  // Fallback schema: userId with pagination
  const q2 = await supabase
    .from("conversations")
    .select("*,gems(name,icon,color),personas(name,icon,color)", { count: "exact" })
    .eq("userId", userId)
    .order("updated_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (q2.error) throw new DatabaseError(`listConversations failed: ${q2.error.message}`);

  const conversations = (q2.data || [])
    .map(mapConversationRow)
    .filter((c): c is Conversation => c !== null);
  const total = q2.count || 0;

  return {
    conversations,
    total,
    limit,
    offset,
    hasMore: offset + conversations.length < total,
  };
}

// ------------------------------
// Conversations
// ------------------------------

/**
 * Retrieves a conversation by ID.
 *
 * Includes related gem information (name, icon, color) if available.
 *
 * @param conversationId - UUID of the conversation to retrieve
 * @returns Conversation object with gem info, or null if not found
 * @throws {Error} If database query fails
 *
 * @example
 * ```typescript
 * const conv = await getConversation('123e4567-e89b-12d3-a456-426614174000');
 * if (conv) {
 *   console.log(`Title: ${conv.title}, Model: ${conv.model}`);
 * }
 * ```
 */
export async function getConversation(conversationId: string): Promise<Conversation | null> {
  return getConversationSafe(conversationId);
}

/**
 * Creates a new conversation or updates an existing one.
 *
 * **Schema Compatibility:**
 * Supports both snake_case (`user_id`, `created_at`) and camelCase (`userId`, `createdAt`)
 * database schemas for backward compatibility.
 *
 * @param userId - User ID (email) who owns the conversation
 * @param payload - Conversation data:
 *   - `title`: Optional conversation title (defaults to "New Chat")
 *   - `model`: Optional AI model to use (defaults to DEFAULT_MODEL)
 *   - `lastMessagePreview`: Optional preview of last message
 *   - `gemId`: Optional gem ID to associate with conversation
 * @returns Created/updated conversation object, or null on error
 * @throws {Error} If database insert fails
 *
 * @example
 * ```typescript
 * const conv = await saveConversation('user@example.com', {
 *   title: 'My Chat',
 *   model: 'gemini-pro'
 * });
 * ```
 */
export async function saveConversation(
  userId: string,
  payload: ConversationPayload = {}
): Promise<Conversation | null> {
  // Cleanup stale pending entries
  cleanupPendingCreates();

  // Generate a deduplication key based on userId and title
  // This prevents duplicate "New Chat" creations when users spam-click
  const title = typeof payload?.title === "string" ? payload.title : CONVERSATION_DEFAULTS.TITLE;
  const isDefaultTitle = title === CONVERSATION_DEFAULTS.TITLE;

  // Only deduplicate for default-titled conversations (new chat scenario)
  // Custom-titled conversations should always be created
  if (isDefaultTitle) {
    const dedupKey = `${userId}:new-chat`;
    const pending = pendingCreates.get(dedupKey);

    if (pending) {
      // Return the existing pending promise to avoid duplicate creation
      return pending.promise;
    }

    // Create the promise and store it before execution
    const createPromise = doSaveConversation(userId, payload);
    pendingCreates.set(dedupKey, {
      promise: createPromise,
      timestamp: Date.now(),
    });

    try {
      const result = await createPromise;
      return result;
    } finally {
      // Clean up after completion (success or failure)
      pendingCreates.delete(dedupKey);
    }
  }

  // For custom-titled conversations, create directly
  return doSaveConversation(userId, payload);
}

async function assertGemAccessible(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  userId: string,
  gemId: string
): Promise<void> {
  const { data, error } = await supabase
    .from("gems")
    .select("id, user_id, is_premade")
    .eq("id", gemId)
    .maybeSingle();

  if (error) throw new DatabaseError(`assertGemAccessible failed: ${error.message}`);
  if (!data) throw new NotFoundError("Gem");
  const row = data as { id: string; user_id?: string | null; is_premade?: boolean | null };
  if (!row.is_premade && row.user_id !== userId) {
    throw new ForbiddenError("You do not have permission to use this gem");
  }
}

async function assertPersonaAccessible(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  userId: string,
  personaId: string
): Promise<void> {
  const { data, error } = await supabase
    .from("personas")
    .select("id, user_id, is_premade")
    .eq("id", personaId)
    .maybeSingle();

  if (error) throw new DatabaseError(`assertPersonaAccessible failed: ${error.message}`);
  if (!data) throw new NotFoundError("Persona");
  const row = data as { id: string; user_id?: string | null; is_premade?: boolean | null };
  if (!row.is_premade && row.user_id !== userId) {
    throw new ForbiddenError("You do not have permission to use this persona");
  }
}

async function assertProjectOwned(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  userId: string,
  projectId: string
): Promise<void> {
  const { data, error } = await supabase
    .from("projects")
    .select("id, user_id")
    .eq("id", projectId)
    .maybeSingle();

  if (error) throw new DatabaseError(`assertProjectOwned failed: ${error.message}`);
  if (!data) throw new NotFoundError("Project");
  const row = data as { id: string; user_id?: string | null };
  if (row.user_id !== userId) {
    throw new ForbiddenError("You do not have permission to use this project");
  }
}

/**
 * Internal function that performs the actual conversation creation.
 * Separated from saveConversation to enable deduplication logic.
 */
async function doSaveConversation(
  userId: string,
  payload: ConversationPayload = {}
): Promise<Conversation | null> {
  const supabase = getSupabaseAdmin();
  const title = typeof payload?.title === "string" ? payload.title : CONVERSATION_DEFAULTS.TITLE;
  const model = coerceStoredModel(payload?.model);
  if (payload?.model !== undefined) {
    await assertModelAllowedForUser(userId, model);
  }
  if (payload?.gemId) {
    await assertGemAccessible(supabase, userId, payload.gemId);
  }
  if (payload?.projectId) {
    await assertProjectOwned(supabase, userId, payload.projectId);
  }
  const now = new Date().toISOString();

  const attempt1 = await supabase
    .from("conversations")
    .insert({
      user_id: userId,
      title,
      model,
      created_at: now,
      updated_at: now,
      last_message_preview: payload?.lastMessagePreview ?? null,
      gem_id: payload?.gemId ?? null,
      project_id: payload?.projectId ?? null,
    })
    .select("*")
    .single();

  let result: Conversation | null = null;
  if (!attempt1.error) {
    result = mapConversationRow(attempt1.data);
  } else {
    // Fallback for different schema
    const attempt2 = await supabase
      .from("conversations")
      .insert({
        userId,
        title,
        model,
        createdAt: now,
        updatedAt: now,
        lastMessagePreview: payload?.lastMessagePreview ?? null,
        gemId: payload?.gemId ?? null,
        projectId: payload?.projectId ?? null,
      })
      .select("*")
      .single();

    if (attempt2.error) {
      throw new DatabaseError(`saveConversation failed: ${attempt2.error.message}`);
    }
    result = mapConversationRow(attempt2.data);
  }

  // Invalidate cache after creating conversation
  await invalidateConversationsCache(userId);

  return result;
}

export interface ConversationUpdatePatch {
  title?: string;
  gemId?: string | null;
  model?: string;
  projectId?: string | null;
  personaId?: string | null;
}

/**
 * Atomically validate and update multiple conversation fields in a single DB UPDATE
 * and a single Redis cache invalidation (replaces up to 5 sequential PATCH updates).
 */
export async function updateConversation(
  userId: string,
  conversationId: string,
  patch: ConversationUpdatePatch
): Promise<Conversation | null> {
  const supabase = getSupabaseAdmin();

  const current = await getConversationSafe(conversationId);
  if (!current) throw new NotFoundError("Conversation");
  if (current.userId !== userId) throw new ForbiddenError();

  const updatePayload: Record<string, unknown> = {};
  const validations: Array<Promise<void>> = [];

  if (typeof patch.title === "string") {
    updatePayload.title = patch.title;
  }

  if (patch.gemId !== undefined) {
    const normalizedGemId = patch.gemId || null;
    updatePayload.gem_id = normalizedGemId;
    if (normalizedGemId) {
      validations.push(assertGemAccessible(supabase, userId, normalizedGemId));
    }
  }

  if (patch.personaId !== undefined) {
    const normalizedPersonaId = patch.personaId || null;
    updatePayload.persona_id = normalizedPersonaId;
    if (normalizedPersonaId) {
      validations.push(assertPersonaAccessible(supabase, userId, normalizedPersonaId));
    }
  }

  if (patch.projectId !== undefined) {
    const normalizedProjectId = patch.projectId || null;
    updatePayload.project_id = normalizedProjectId;
    if (normalizedProjectId) {
      validations.push(assertProjectOwned(supabase, userId, normalizedProjectId));
    }
  }

  if (typeof patch.model === "string" && patch.model) {
    const finalModel = isSelectableModelId(patch.model) ? patch.model : DEFAULT_MODEL;
    updatePayload.model = finalModel;
    validations.push(assertModelAllowedForUser(userId, finalModel));
  }

  // No-op patch: return verified current conversation with 0 DB writes & 0 cache invalidations
  if (Object.keys(updatePayload).length === 0) {
    return current;
  }

  // Run all authorization/ownership checks BEFORE writing to DB
  if (validations.length > 0) {
    await Promise.all(validations);
  }

  updatePayload.updated_at = new Date().toISOString();

  const { data, error } = await supabase
    .from("conversations")
    .update(updatePayload)
    .eq("id", conversationId)
    .select("*,gems(name,icon,color),personas(name,icon,color)")
    .single();

  if (error) throw new DatabaseError(`updateConversation failed: ${error.message}`);

  await invalidateConversationsCache(userId);

  return mapConversationRow(data);
}

export async function setConversationGem(
  userId: string,
  conversationId: string,
  gemId: string | null
): Promise<Conversation | null> {
  const supabase = getSupabaseAdmin();

  const current = await getConversationSafe(conversationId);
  if (!current) throw new NotFoundError("Conversation");
  if (current.userId !== userId) throw new ForbiddenError();

  if (gemId) {
    await assertGemAccessible(supabase, userId, gemId);
  }

  // PERFORMANCE: Use RETURNING clause to avoid extra query
  const { data, error } = await supabase
    .from("conversations")
    .update({ gem_id: gemId || null, updated_at: new Date().toISOString() })
    .eq("id", conversationId)
    .select("*,gems(name,icon,color),personas(name,icon,color)")
    .single();

  if (error) throw new DatabaseError(`setConversationGem failed: ${error.message}`);

  // Invalidate cache after update
  await invalidateConversationsCache(userId);

  return mapConversationRow(data);
}

export async function setConversationPersona(
  userId: string,
  conversationId: string,
  personaId: string | null
): Promise<Conversation | null> {
  const supabase = getSupabaseAdmin();

  const current = await getConversationSafe(conversationId);
  if (!current) throw new NotFoundError("Conversation");
  if (current.userId !== userId) throw new ForbiddenError();

  if (personaId) {
    await assertPersonaAccessible(supabase, userId, personaId);
  }

  // PERFORMANCE: Use RETURNING clause to avoid extra query
  const { data, error } = await supabase
    .from("conversations")
    .update({ persona_id: personaId || null, updated_at: new Date().toISOString() })
    .eq("id", conversationId)
    .select("*,gems(name,icon,color),personas(name,icon,color)")
    .single();

  if (error) throw new DatabaseError(`setConversationPersona failed: ${error.message}`);

  // Invalidate cache after update
  await invalidateConversationsCache(userId);

  return mapConversationRow(data);
}

// NEW: Set model for a conversation
export async function setConversationModel(
  userId: string,
  conversationId: string,
  model: string
): Promise<Conversation | null> {
  const supabase = getSupabaseAdmin();

  const current = await getConversationSafe(conversationId);
  if (!current) throw new NotFoundError("Conversation");
  if (current.userId !== userId) throw new ForbiddenError();

  // Validate model is in allowed list
  const finalModel = isSelectableModelId(model) ? model : DEFAULT_MODEL;
  await assertModelAllowedForUser(userId, finalModel);

  // PERFORMANCE: Use RETURNING clause to avoid extra query
  const { data, error } = await supabase
    .from("conversations")
    .update({ model: finalModel, updated_at: new Date().toISOString() })
    .eq("id", conversationId)
    .select("*,gems(name,icon,color),personas(name,icon,color)")
    .single();

  if (error) throw new DatabaseError(`setConversationModel failed: ${error.message}`);

  // Invalidate cache after update
  await invalidateConversationsCache(userId);

  return mapConversationRow(data);
}

// NEW: Set project for a conversation (links KB for RAG)
export async function setConversationProject(
  userId: string,
  conversationId: string,
  projectId: string | null
): Promise<Conversation | null> {
  const supabase = getSupabaseAdmin();

  const current = await getConversationSafe(conversationId);
  if (!current) throw new NotFoundError("Conversation");
  if (current.userId !== userId) throw new ForbiddenError();

  if (projectId) {
    await assertProjectOwned(supabase, userId, projectId);
  }

  // PERFORMANCE: Use RETURNING clause to avoid extra query
  const { data, error } = await supabase
    .from("conversations")
    .update({ project_id: projectId, updated_at: new Date().toISOString() })
    .eq("id", conversationId)
    .select("*,gems(name,icon,color),personas(name,icon,color)")
    .single();

  if (error) throw new DatabaseError(`setConversationProject failed: ${error.message}`);

  // Invalidate cache after update
  await invalidateConversationsCache(userId);

  return mapConversationRow(data);
}

export async function renameConversation(
  userId: string,
  id: string,
  title: string
): Promise<Conversation | null> {
  const supabase = getSupabaseAdmin();

  const current = await getConversationSafe(id);
  if (!current) throw new NotFoundError("Conversation");
  if (current.userId !== userId) throw new ForbiddenError();

  // PERFORMANCE: Use RETURNING clause to avoid extra query
  const { data, error } = await supabase
    .from("conversations")
    .update({ title, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("*,gems(name,icon,color),personas(name,icon,color)")
    .single();

  if (error) throw new DatabaseError(`renameConversation failed: ${error.message}`);

  // Invalidate cache after update
  await invalidateConversationsCache(userId);

  return mapConversationRow(data);
}

export async function deleteConversation(
  userId: string,
  conversationId: string
): Promise<{ ok: boolean }> {
  const supabase = getSupabaseAdmin();

  const current = await getConversationSafe(conversationId);
  if (!current) throw new NotFoundError("Conversation");
  if (current.userId !== userId) throw new ForbiddenError();

  // Collect all Studio/Gallery image storage paths BEFORE deleting DB cascade
  const imagePathsToCleanup: string[] = [];
  try {
    const { data: msgRows } = await supabase
      .from("messages")
      .select("meta")
      .eq("conversation_id", conversationId);
    if (Array.isArray(msgRows)) {
      for (const row of msgRows) {
        imagePathsToCleanup.push(...extractMessageImageStoragePaths(row.meta));
      }
    }
  } catch {
    /* message meta lookup is best-effort */
  }

  // Delete all files (dual storage: Supabase + Gemini) before deleting conversation row
  try {
    await deleteFilesByConversation(userId, conversationId);
  } catch {
    /* file cleanup is best-effort */
  }

  const { error } = await supabase.from("conversations").delete().eq("id", conversationId);
  if (error) throw new DatabaseError(`deleteConversation failed: ${error.message}`);

  // Best-effort cleanup of generated Studio/Gallery multi-asset files AFTER DB deletion succeeds
  if (imagePathsToCleanup.length > 0) {
    const PAGE_SIZE = 1000;
    const MAX_PAGES = 20;
    const targetPaths = new Set(imagePathsToCleanup);
    const referencedPaths = new Set<string>();
    let scanComplete = false;

    try {
      for (let page = 0; page < MAX_PAGES; page++) {
        const offset = page * PAGE_SIZE;
        const { data: refRows, error: refErr } = await supabase
          .from("messages")
          .select("meta, conversations!messages_conversation_id_fkey!inner(user_id)")
          .eq("conversations.user_id", userId)
          .or(
            "meta->attachment->>storagePath.not.is.null,meta->svgAsset->>storagePath.not.is.null,meta->sourceAsset->>storagePath.not.is.null,meta->layers.not.is.null"
          )
          .order("id", { ascending: true })
          .range(offset, offset + PAGE_SIZE - 1);

        if (refErr) {
          convoLogger.warn(
            "Failed to scan shared image references before storage cleanup:",
            refErr
          );
          break;
        }

        const rows = Array.isArray(refRows) ? refRows : [];
        for (const row of rows) {
          for (const p of extractMessageImageStoragePaths(row.meta)) {
            if (targetPaths.has(p)) {
              referencedPaths.add(p);
            }
          }
        }

        if (referencedPaths.size === targetPaths.size || rows.length < PAGE_SIZE) {
          scanComplete = true;
          break;
        }
      }
    } catch (scanErr: unknown) {
      convoLogger.warn("Unexpected error scanning shared image references:", scanErr);
    }

    if (scanComplete) {
      const unreferencedPaths = imagePathsToCleanup.filter((p) => !referencedPaths.has(p));
      if (unreferencedPaths.length > 0) {
        try {
          await removeOwnedStoragePaths(supabase, userId, unreferencedPaths);
        } catch (cleanupErr: unknown) {
          convoLogger.warn("Best-effort storage cleanup failed:", cleanupErr);
        }
      }
    } else {
      convoLogger.warn("Skipping storage cleanup: shared image reference scan incomplete.");
    }
  }

  // Invalidate cache after deletion
  await invalidateConversationsCache(userId);

  return { ok: true };
}

// ------------------------------
// Compatibility exports (expected by your routes)
// ------------------------------

/**
 * Get user's conversations (backward compatible - returns all conversations).
 * Uses caching for performance.
 */
export async function getUserConversations(userId: string): Promise<Conversation[]> {
  // Try to get from cache first
  const cached = await getCachedConversations<Conversation[]>(userId);
  if (cached !== null) {
    return cached;
  }

  // Cache miss: fetch from database (get all for caching)
  const result = await listConversationsSafe(userId, { limit: MAX_CONVERSATIONS_LIMIT });

  // Store in cache (non-blocking) - only cache the conversations array
  await setCachedConversations(userId, result.conversations);

  return result.conversations;
}

/**
 * Get user's conversations with pagination.
 * Does not use caching to ensure accurate counts.
 *
 * @param userId - The user's ID
 * @param options - Pagination options (limit, offset)
 * @returns Paginated conversations with metadata
 */
export async function getUserConversationsPaginated(
  userId: string,
  options: ListConversationsOptions = {}
): Promise<PaginatedConversations> {
  return listConversationsSafe(userId, options);
}

export async function updateConversationTitle(
  userId: string,
  conversationId: string,
  title: string
): Promise<Conversation | null> {
  return renameConversation(userId, conversationId, title);
}

export async function setConversationAutoTitle(
  userId: string,
  id: string,
  title: string
): Promise<Conversation | null> {
  // same as renameConversation but kept for semantic clarity
  return renameConversation(userId, id, title);
}

/**
 * Branch a conversation from a specific message node into a new conversation.
 * Keeps only the target turn (user prompt + assistant answer) visible to the user,
 * while preserving older history with `isContextOnly: true` so the AI can still read it
 * (leveraging KV prompt caching) without cluttering the user's interface.
 */
export async function branchConversation(
  userId: string,
  sourceConversationId: string,
  messageId: string,
  titlePrefix = "[Nhánh]"
): Promise<Conversation> {
  const supabase = getSupabaseAdmin();

  // 1. Get source conversation and verify ownership
  const sourceConvo = await getConversationSafe(sourceConversationId);
  if (!sourceConvo) {
    throw new NotFoundError("Conversation");
  }
  if (sourceConvo.userId !== userId) {
    throw new ForbiddenError("You do not have access to this conversation");
  }

  // 2. Fetch the target branch message to verify it belongs to this conversation
  const { data: targetMsg, error: targetMsgErr } = await supabase
    .from("messages")
    .select("id, role, content, meta, created_at")
    .eq("id", messageId)
    .eq("conversation_id", sourceConversationId)
    .maybeSingle();

  if (targetMsgErr) {
    throw new DatabaseError(`Failed to fetch target message: ${targetMsgErr.message}`);
  }
  if (!targetMsg) {
    throw new NotFoundError("Message");
  }

  // 3. Determine the cutoff timestamp and the turn's starting timestamp
  let cutoffTimestamp = targetMsg.created_at;
  let turnStartTimestamp = targetMsg.created_at;

  if (targetMsg.role === "assistant") {
    // If target is an assistant answer, find the preceding user prompt for this turn
    const { data: precedingUserMsg } = await supabase
      .from("messages")
      .select("id, role, created_at")
      .eq("conversation_id", sourceConversationId)
      .eq("role", "user")
      .lte("created_at", targetMsg.created_at)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (precedingUserMsg?.created_at) {
      turnStartTimestamp = precedingUserMsg.created_at;
    }
  } else if (targetMsg.role === "user") {
    // If target is a user prompt, find the next assistant response if one exists
    const { data: nextAssistantMsg } = await supabase
      .from("messages")
      .select("id, role, created_at")
      .eq("conversation_id", sourceConversationId)
      .gt("created_at", targetMsg.created_at)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (nextAssistantMsg?.role === "assistant" && nextAssistantMsg.created_at) {
      cutoffTimestamp = nextAssistantMsg.created_at;
    }
  }

  // 4. Fetch bounded recent messages in the source conversation up to the cutoff timestamp
  const MAX_BRANCH_MESSAGES = 500;
  const BRANCH_INSERT_BATCH_SIZE = 100;

  const { data: rawSourceMessages, error: msgsErr } = await supabase
    .from("messages")
    .select("role, content, meta, created_at")
    .eq("conversation_id", sourceConversationId)
    .lte("created_at", cutoffTimestamp)
    .order("created_at", { ascending: false })
    .limit(MAX_BRANCH_MESSAGES);

  if (msgsErr) {
    throw new DatabaseError(`Failed to fetch source messages: ${msgsErr.message}`);
  }

  const sourceMessages = (rawSourceMessages || []).toReversed();

  // 5. Generate contextual title and lastMessagePreview
  let newTitle = `${titlePrefix} ${sourceConvo.title}`.trim();
  let previewText = sourceConvo.lastMessagePreview;

  if (sourceMessages && sourceMessages.length > 0) {
    const visibleMsgs = sourceMessages.filter(
      (m) => (m.created_at ?? "") >= (turnStartTimestamp ?? "")
    );

    const questionMsg = visibleMsgs.find((m) => m.role === "user");
    if (questionMsg?.content) {
      try {
        const decryptedQ = decryptText(questionMsg.content);
        if (decryptedQ && decryptedQ.trim()) {
          const firstLine = decryptedQ.trim().split("\n")[0]?.trim();
          if (firstLine) {
            const shortQ = firstLine.length > 45 ? `${firstLine.slice(0, 45)}...` : firstLine;
            newTitle = `${titlePrefix} ${shortQ}`;
          }
        }
      } catch {
        // keep default newTitle
      }
    }

    const lastVis = visibleMsgs[visibleMsgs.length - 1];
    if (lastVis?.content) {
      try {
        const decryptedAns = decryptText(lastVis.content);
        if (decryptedAns) {
          previewText = decryptedAns.slice(0, 80);
        }
      } catch {
        // keep default preview
      }
    }
  }

  // 6. Create the new branched conversation
  const insertPayload: Record<string, unknown> = {
    user_id: userId,
    title: newTitle,
    model: sourceConvo.model,
    gem_id: sourceConvo.gemId,
    persona_id: sourceConvo.personaId,
    project_id: sourceConvo.projectId,
    parent_conversation_id: sourceConversationId,
    forked_from_message_id: messageId,
    last_message_preview: previewText,
  };

  const { data: newConvoRow, error: createConvoErr } = await supabase
    .from("conversations")
    .insert(insertPayload)
    .select("*,gems(name,icon,color),personas(name,icon,color)")
    .single();

  if (createConvoErr || !newConvoRow) {
    throw new DatabaseError(
      `Failed to create branched conversation: ${createConvoErr?.message || "Unknown error"}`
    );
  }

  const newConvo = mapConversationRow(newConvoRow);
  if (!newConvo) {
    throw new DatabaseError("Failed to map created conversation");
  }

  // 7. Clone messages into the new conversation
  // Messages BEFORE turnStartTimestamp get isContextOnly: true (hidden from user, readable by AI)
  // Messages IN the turn (>= turnStartTimestamp) get isContextOnly: false (visible to user)
  if (sourceMessages && sourceMessages.length > 0) {
    const messagesToInsert = sourceMessages.map((msg) => {
      const isOlderContext = (msg.created_at ?? "") < (turnStartTimestamp ?? "");
      const existingMeta =
        msg.meta && typeof msg.meta === "object" ? (msg.meta as Record<string, unknown>) : {};

      return {
        conversation_id: newConvo.id,
        role: msg.role,
        content: msg.content, // Content is already encrypted AES in DB, preserve it
        meta: {
          ...existingMeta,
          ...(isOlderContext ? { isContextOnly: true } : {}),
        },
        created_at: msg.created_at,
      };
    });

    for (let i = 0; i < messagesToInsert.length; i += BRANCH_INSERT_BATCH_SIZE) {
      const batch = messagesToInsert.slice(i, i + BRANCH_INSERT_BATCH_SIZE);
      const { error: insertMsgsErr } = await supabase.from("messages").insert(batch);

      if (insertMsgsErr) {
        throw new DatabaseError(
          `Failed to copy messages to branched conversation: ${insertMsgsErr.message}`
        );
      }
    }
  }

  // 8. Invalidate cache
  try {
    await invalidateConversationsCache(userId);
  } catch {
    // Non-fatal cache invalidation error
  }

  return newConvo;
}

/**
 * Asserts that the conversation exists and belongs to the given user.
 * Throws NotFoundError (404) if the conversation is not found in database.
 * Throws ForbiddenError (403) if the conversation belongs to a different user.
 */
export async function assertConversationOwner(
  conversationId: string,
  userId: string
): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("conversations")
    .select("id, user_id")
    .eq("id", conversationId)
    .single();

  if (error || !data) {
    throw new NotFoundError("Conversation");
  }
  if (data.user_id !== userId) {
    throw new ForbiddenError("You don't have permission to access this conversation");
  }
}

/**
 * Touch conversation metadata after committing a dual-model compare winner.
 * Uses 2 separate UPDATEs so custom titles on Turn 2+ still update timestamp/preview,
 * while default titles are upgraded with pure 0-LLM titleFromUserMessage() without
 * overwriting concurrent user renames.
 */
export async function touchConversationAfterCompareCommit(
  userId: string,
  conversationId: string,
  winnerContent: string
): Promise<void> {
  const supabase = getSupabaseAdmin();
  const trimmedPreview = winnerContent.trim().slice(0, 80);
  const updatePayload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
    ...(trimmedPreview ? { last_message_preview: trimmedPreview } : {}),
  };

  const { error: touchErr } = await supabase
    .from("conversations")
    .update(updatePayload)
    .eq("id", conversationId)
    .eq("user_id", userId);

  if (touchErr) {
    convoLogger.warn("touchConversationAfterCompareCommit preview update failed:", touchErr);
  }

  try {
    const { data: firstUserRow } = await supabase
      .from("messages")
      .select("content")
      .eq("conversation_id", conversationId)
      .eq("role", "user")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (firstUserRow?.content) {
      const { titleFromUserMessage } = await import("@/lib/core/autoTitleEngine");
      const decryptedUser = decryptText(firstUserRow.content);
      const derivedTitle = titleFromUserMessage(decryptedUser);
      if (derivedTitle && derivedTitle !== CONVERSATION_DEFAULTS.TITLE) {
        const defaultTitles = [
          CONVERSATION_DEFAULTS.TITLE,
          CONVERSATION_DEFAULTS.TITLE.toLowerCase(),
          "Cuộc trò chuyện mới",
          "",
        ];
        await supabase
          .from("conversations")
          .update({ title: derivedTitle })
          .eq("id", conversationId)
          .eq("user_id", userId)
          .in("title", defaultTitles);
      }
    }
  } catch (err: unknown) {
    convoLogger.warn("touchConversationAfterCompareCommit title update failed:", err);
  }

  try {
    await invalidateConversationsCache(userId);
  } catch {
    // Non-fatal cache invalidation error
  }
}
