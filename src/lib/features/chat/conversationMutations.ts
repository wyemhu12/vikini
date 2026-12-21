// /lib/features/chat/conversationMutations.ts
// Conversation creation (with single-flight dedup), atomic updates, renames, and compare-commit touch.

import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { CONVERSATION_DEFAULTS } from "@/lib/utils/constants";
import { DEFAULT_MODEL, coerceStoredModel, isSelectableModelId } from "@/lib/core/modelRegistry";
import { invalidateConversationsCache } from "@/lib/core/cache";
import { decryptText } from "@/lib/core/encryption";
import { assertModelAllowedForUser } from "@/lib/core/limits";
import { DatabaseError, ForbiddenError, NotFoundError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import {
  assertGemAccessible,
  assertPersonaAccessible,
  assertProjectOwned,
  getConversationSafe,
  mapConversationRow,
  type Conversation,
} from "./conversationQueries";

const convoLogger = logger.withContext("conversations");

interface PendingCreate {
  promise: Promise<Conversation | null>;
  timestamp: number;
}

const pendingCreates = new Map<string, PendingCreate>();
const PENDING_TTL_MS = 30000;

function cleanupPendingCreates(): void {
  const now = Date.now();
  for (const [key, entry] of pendingCreates.entries()) {
    if (now - entry.timestamp > PENDING_TTL_MS) {
      pendingCreates.delete(key);
    }
  }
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

/**
 * Creates a new conversation, deduplicating concurrent default-titled ("New Chat") creations per user.
 * Supports both snake_case and camelCase schemas for backward compatibility.
 */
export async function saveConversation(
  userId: string,
  payload: ConversationPayload = {}
): Promise<Conversation | null> {
  cleanupPendingCreates();

  const title = typeof payload?.title === "string" ? payload.title : CONVERSATION_DEFAULTS.TITLE;
  const isDefaultTitle = title === CONVERSATION_DEFAULTS.TITLE;

  if (isDefaultTitle) {
    const dedupKey = `${userId}:new-chat`;
    const pending = pendingCreates.get(dedupKey);
    if (pending) {
      return pending.promise;
    }

    const createPromise = doSaveConversation(userId, payload);
    pendingCreates.set(dedupKey, {
      promise: createPromise,
      timestamp: Date.now(),
    });

    try {
      const result = await createPromise;
      return result;
    } finally {
      pendingCreates.delete(dedupKey);
    }
  }

  return doSaveConversation(userId, payload);
}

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

  if (Object.keys(updatePayload).length === 0) {
    return current;
  }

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

  const { data, error } = await supabase
    .from("conversations")
    .update({ gem_id: gemId || null, updated_at: new Date().toISOString() })
    .eq("id", conversationId)
    .select("*,gems(name,icon,color),personas(name,icon,color)")
    .single();

  if (error) throw new DatabaseError(`setConversationGem failed: ${error.message}`);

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

  const { data, error } = await supabase
    .from("conversations")
    .update({ persona_id: personaId || null, updated_at: new Date().toISOString() })
    .eq("id", conversationId)
    .select("*,gems(name,icon,color),personas(name,icon,color)")
    .single();

  if (error) throw new DatabaseError(`setConversationPersona failed: ${error.message}`);

  await invalidateConversationsCache(userId);
  return mapConversationRow(data);
}

export async function setConversationModel(
  userId: string,
  conversationId: string,
  model: string
): Promise<Conversation | null> {
  const supabase = getSupabaseAdmin();

  const current = await getConversationSafe(conversationId);
  if (!current) throw new NotFoundError("Conversation");
  if (current.userId !== userId) throw new ForbiddenError();

  const finalModel = isSelectableModelId(model) ? model : DEFAULT_MODEL;
  await assertModelAllowedForUser(userId, finalModel);

  const { data, error } = await supabase
    .from("conversations")
    .update({ model: finalModel, updated_at: new Date().toISOString() })
    .eq("id", conversationId)
    .select("*,gems(name,icon,color),personas(name,icon,color)")
    .single();

  if (error) throw new DatabaseError(`setConversationModel failed: ${error.message}`);

  await invalidateConversationsCache(userId);
  return mapConversationRow(data);
}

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

  const { data, error } = await supabase
    .from("conversations")
    .update({ project_id: projectId, updated_at: new Date().toISOString() })
    .eq("id", conversationId)
    .select("*,gems(name,icon,color),personas(name,icon,color)")
    .single();

  if (error) throw new DatabaseError(`setConversationProject failed: ${error.message}`);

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

  const { data, error } = await supabase
    .from("conversations")
    .update({ title, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("*,gems(name,icon,color),personas(name,icon,color)")
    .single();

  if (error) throw new DatabaseError(`renameConversation failed: ${error.message}`);

  await invalidateConversationsCache(userId);
  return mapConversationRow(data);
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
  return renameConversation(userId, id, title);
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
