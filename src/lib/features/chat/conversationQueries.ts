// /lib/features/chat/conversationQueries.ts
// Conversation types, row mappers, read queries, pagination, and tenant ownership/access guards.

import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { CONVERSATION_DEFAULTS } from "@/lib/utils/constants";
import {
  DEFAULT_MODEL,
  SELECTABLE_MODELS,
  coerceStoredModel,
  type SelectableModel,
} from "@/lib/core/modelRegistry";
import { getCachedConversations, setCachedConversations } from "@/lib/core/cache";
import { DatabaseError, ForbiddenError, NotFoundError } from "@/lib/utils/errors";

// Backward-compatible exports (single source of truth: /lib/core/modelRegistry.ts)
export { DEFAULT_MODEL };
export const AVAILABLE_MODELS: readonly SelectableModel[] = SELECTABLE_MODELS;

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

export interface ConversationRow {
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

export interface ListConversationsOptions {
  limit?: number;
  offset?: number;
}

export interface PaginatedConversations {
  conversations: Conversation[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

const DEFAULT_CONVERSATIONS_LIMIT = 50;
const MAX_CONVERSATIONS_LIMIT = 200;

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
    model: coerceStoredModel(row.model ?? DEFAULT_MODEL),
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

  const q1 = await supabase
    .from("conversations")
    .select("*,gems(name,icon,color),personas(name,icon,color)")
    .eq("id", conversationId)
    .maybeSingle();

  if (!q1.error) return mapConversationRow(q1.data);

  const q2 = await supabase
    .from("conversations")
    .select("*")
    .eq("id", conversationId)
    .maybeSingle();
  if (q2.error) throw new DatabaseError(`getConversation failed: ${q2.error.message}`);
  return mapConversationRow(q2.data);
}

async function listConversationsSafe(
  userId: string,
  options: ListConversationsOptions = {}
): Promise<PaginatedConversations> {
  const supabase = getSupabaseAdmin();

  const limit = Math.min(
    Math.max(1, options.limit || DEFAULT_CONVERSATIONS_LIMIT),
    MAX_CONVERSATIONS_LIMIT
  );
  const offset = Math.max(0, options.offset || 0);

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

/** Retrieves a conversation by ID, including related gem/persona info if available. */
export async function getConversation(conversationId: string): Promise<Conversation | null> {
  return getConversationSafe(conversationId);
}

/** Get user's conversations using Redis cache for performance. */
export async function getUserConversations(userId: string): Promise<Conversation[]> {
  const cached = await getCachedConversations<Conversation[]>(userId);
  if (cached !== null) {
    return cached;
  }

  const result = await listConversationsSafe(userId, { limit: MAX_CONVERSATIONS_LIMIT });
  await setCachedConversations(userId, result.conversations);
  return result.conversations;
}

/** Get user's conversations with pagination (bypasses cache for accurate counts). */
export async function getUserConversationsPaginated(
  userId: string,
  options: ListConversationsOptions = {}
): Promise<PaginatedConversations> {
  return listConversationsSafe(userId, options);
}

/**
 * Asserts that the conversation exists and belongs to the given user.
 * Throws NotFoundError (404) if missing, ForbiddenError (403) if owned by another user.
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

export async function assertGemAccessible(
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

export async function assertPersonaAccessible(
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

export async function assertProjectOwned(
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
