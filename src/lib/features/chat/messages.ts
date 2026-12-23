// lib/features/chat/messages.ts
import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { encryptText, decryptText } from "@/lib/core/encryption";
import { logger } from "@/lib/utils/logger";
import { AppError, DatabaseError, NotFoundError, ForbiddenError } from "@/lib/utils/errors";
import { balanceThinkTags } from "@/lib/core/thinkTags";
import {
  extractMessageImageStoragePaths,
  filterUnreferencedUserStoragePaths,
  removeOwnedStoragePaths,
} from "@/lib/core/storageCleanup";
import type { GeneratedChatImage } from "./streamProtocolTypes";

const messagesLogger = logger.withContext("messages");

async function cleanupMessageStorageBestEffort(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  userId: string,
  paths: string[]
): Promise<void> {
  if (paths.length === 0) return;
  try {
    const unreferenced = await filterUnreferencedUserStoragePaths(supabase, userId, paths);
    if (unreferenced.length > 0) {
      await removeOwnedStoragePaths(supabase, userId, unreferenced);
    }
  } catch (err: unknown) {
    messagesLogger.warn({ userId, count: paths.length, err }, "Best-effort storage cleanup failed");
  }
}

/**
 * Typed metadata for messages - used for image generation and other features.
 * Avoids `any` type for type safety.
 */
export interface MessageMeta {
  type?: "image_gen" | "image_edit" | "text" | "chart";
  imageUrl?: string;
  generatedImages?: GeneratedChatImage[];
  prompt?: string;
  attachment?: {
    storagePath: string;
    mimeType?: string;
    filename?: string;
  };
  /** @deprecated Use thoughtSignatures array instead for multi-step function calling */
  thoughtSignature?: string;
  /** Gemini 3 thought signatures for multi-step reasoning continuity */
  thoughtSignatures?: string[];
  /** Token count from Gemini API (input tokens) */
  promptTokenCount?: number;
  /** Token count from Gemini API (output tokens) */
  candidatesTokenCount?: number;
  /** Token count from reasoning/thinking */
  thoughtsTokenCount?: number;
  /** Total tokens used in this response */
  totalTokenCount?: number;
  /** Optional metadata for dual-model compare winner commits */
  compare?: {
    mode: "dual";
    partnerModel: string;
    side: "a" | "b";
    latencyMs?: number;
  };
  /** IDs of files attached to this message */
  fileIds?: string[];
  [key: string]: unknown; // Allow additional properties
}

export interface Message {
  id: string;
  conversationId: string;
  role: string;
  content: string;
  createdAt: string | null;
  meta: MessageMeta;
}

interface MessageRow {
  id: string;
  conversation_id?: string;
  conversationId?: string;
  role: string;
  content: string;
  created_at?: string;
  createdAt?: string;
  meta?: Record<string, unknown>;
}

function encryptRequiredText(text: string): string {
  if (text.length === 0) return "";
  try {
    const encrypted = encryptText(text);
    if (!encrypted) {
      throw new Error("encryptText returned empty ciphertext");
    }
    return encrypted;
  } catch (e: unknown) {
    messagesLogger.error("Encryption failed (fail-closed):", e);
    throw new AppError("Failed to encrypt message", 500, "ENCRYPTION_ERROR");
  }
}

export function encryptMetaReasoning(meta: Record<string, unknown> = {}): Record<string, unknown> {
  if (typeof meta.reasoning === "string" && meta.reasoning.trim().length > 0) {
    return { ...meta, reasoning: encryptRequiredText(meta.reasoning) };
  }
  return meta;
}

export function decryptMetaReasoning(meta?: Record<string, unknown>): Record<string, unknown> {
  if (!meta || typeof meta.reasoning !== "string" || !meta.reasoning) return meta || {};
  try {
    const decrypted = decryptText(meta.reasoning);
    return { ...meta, reasoning: decrypted };
  } catch (e) {
    messagesLogger.warn("Failed to decrypt meta.reasoning:", e);
    // Identify ciphertext format from encryption.ts (IV:tag:data or IV:data) (m-38)
    const isCiphertextHex =
      /^[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$/i.test(meta.reasoning) ||
      /^[0-9a-f]{32}:[0-9a-f]+$/i.test(meta.reasoning);
    if (isCiphertextHex) {
      const { reasoning: _discarded, ...cleanMeta } = meta;
      return cleanMeta;
    }
    // If it's legacy plaintext (e.g. contains colons like "Step 1: ..."), preserve safely
    return { ...meta };
  }
}

function mapMessageRow(row: MessageRow | null): Message | null {
  if (!row) return null;

  // Safe Decrypt: Không bao giờ crash khi map dữ liệu
  let content = row.content;
  try {
    content = decryptText(row.content);
  } catch (e) {
    messagesLogger.warn("Map Error:", e);
  }

  let mappedMeta: Record<string, unknown> = row.meta || {};
  try {
    mappedMeta = decryptMetaReasoning(row.meta);
  } catch (metaErr) {
    messagesLogger.warn("Failed to decrypt meta:", metaErr);
  }

  return {
    id: row.id,
    conversationId: row.conversation_id ?? row.conversationId ?? "",
    role: row.role,
    content: content,
    createdAt: row.created_at ?? row.createdAt ?? null,
    meta: mappedMeta,
  };
}

export async function saveMessage(
  userId: string,
  conversationId: string,
  role: string,
  content: string,
  meta: Record<string, unknown> = {}
): Promise<Message | null> {
  const supabase = getSupabaseAdmin();

  // 1. Fail-closed encrypt (never persist plaintext on encryption failure)
  const contentToSave = encryptRequiredText(content);
  const encryptedMeta = encryptMetaReasoning(meta);

  // 2. Insert DB with Logging
  const { data, error } = await supabase
    .from("messages")
    .insert({
      conversation_id: conversationId,
      role,
      content: contentToSave,
      meta: encryptedMeta,
    })
    .select("*")
    .single();

  if (error) {
    // In lỗi chi tiết ra Log Vercel để bạn debug nếu cần
    messagesLogger.error("[Supabase Error] saveMessage:", error);
    throw new Error(error.message);
  }

  return mapMessageRow(data);
}

/**
 * In-memory tombstone cache to prevent race conditions where a delayed serverless
 * abort save inserts a message that was just deleted by regenerate/edit/delete.
 * Key: clientMessageId, Value: timestamp (TTL 60s).
 */
const deletedClientMessageIds = new Map<string, number>();
const TOMBSTONE_TTL_MS = 60_000;

export function recordTombstone(clientMessageId: string | undefined): void {
  if (!clientMessageId) return;
  const now = Date.now();
  if (deletedClientMessageIds.size > 200) {
    for (const [id, ts] of deletedClientMessageIds.entries()) {
      if (now - ts > TOMBSTONE_TTL_MS) {
        deletedClientMessageIds.delete(id);
      }
    }
  }
  deletedClientMessageIds.set(clientMessageId, now);
}

export function isTombstoned(clientMessageId: string | undefined): boolean {
  if (!clientMessageId) return false;
  const ts = deletedClientMessageIds.get(clientMessageId);
  if (!ts) return false;
  if (Date.now() - ts > TOMBSTONE_TTL_MS) {
    deletedClientMessageIds.delete(clientMessageId);
    return false;
  }
  return true;
}

export interface UpsertResult {
  message: Message | null;
  alreadyComplete?: boolean;
}

async function applyExistingUpsertUpdate(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  existingRow: MessageRow,
  role: string,
  balancedContent: string,
  enrichedMeta: Record<string, unknown>
): Promise<UpsertResult> {
  if (existingRow.role !== role) {
    throw new AppError(
      "clientMessageId is already associated with a different message role",
      409,
      "CONFLICT"
    );
  }

  const existingMeta = existingRow.meta || {};
  const existingIsPartial = existingMeta.isPartial === true;
  const incomingIsPartial = enrichedMeta.isPartial === true;

  // Rule: Complete always wins over Partial.
  // If DB already has a complete message, and incoming is partial, do not overwrite with partial.
  if (!existingIsPartial && incomingIsPartial) {
    messagesLogger.info(
      `[upsertMessage] Skipped partial update because complete message already exists: ${existingRow.id}`
    );
    return {
      message: mapMessageRow(existingRow),
      alreadyComplete: true,
    };
  }

  // Preserve server-authoritative generated image metadata when an incoming partial/update omits it
  const mergedMeta: Record<string, unknown> = { ...enrichedMeta };
  for (const field of [
    "generatedImages",
    "imageUrl",
    "attachment",
    "prompt",
    "originalOptions",
  ] as const) {
    if (mergedMeta[field] === undefined && existingMeta[field] !== undefined) {
      mergedMeta[field] = existingMeta[field];
    }
  }

  // Fail-closed encrypt new content
  const contentToSave = encryptRequiredText(balancedContent);
  const encryptedMeta = encryptMetaReasoning(mergedMeta);

  const { data: updated, error: updateError } = await supabase
    .from("messages")
    .update({
      content: contentToSave,
      meta: encryptedMeta,
    })
    .eq("id", existingRow.id)
    .select("*")
    .single();

  if (updateError) {
    messagesLogger.error("[Supabase Error] upsertMessage update:", updateError);
    throw new Error(updateError.message);
  }

  return { message: mapMessageRow(updated) };
}

export async function upsertMessage(
  userId: string,
  conversationId: string,
  role: string,
  content: string,
  meta: Record<string, unknown> = {},
  clientMessageId?: string
): Promise<UpsertResult> {
  const effectiveClientId = (clientMessageId || meta.clientMessageId) as string | undefined;

  // 1. Check tombstone: if this clientMessageId was recently deleted, reject insertion
  if (effectiveClientId && isTombstoned(effectiveClientId)) {
    messagesLogger.info(
      `[upsertMessage] Rejected insert for tombstoned clientMessageId: ${effectiveClientId}`
    );
    return { message: null };
  }

  const supabase = getSupabaseAdmin();

  // 2. Ensure meta has clientMessageId
  const enrichedMeta: Record<string, unknown> = {
    ...meta,
    ...(effectiveClientId ? { clientMessageId: effectiveClientId } : {}),
  };

  // 3. Balance think tags on the content before saving
  const balancedContent = balanceThinkTags(content);

  // 4. If we have a clientMessageId, check if an existing message row exists with this clientMessageId
  if (effectiveClientId) {
    const { data: existingRows } = await supabase
      .from("messages")
      .select("*")
      .eq("conversation_id", conversationId)
      .eq("meta->>clientMessageId", effectiveClientId)
      .limit(1);

    const existingRow = existingRows?.[0] as MessageRow | undefined;

    if (existingRow) {
      return applyExistingUpsertUpdate(supabase, existingRow, role, balancedContent, enrichedMeta);
    }
  }

  // 5. No existing message found: insert new message, handling concurrent PG 23505 race cleanly
  const contentToSave = encryptRequiredText(balancedContent);
  const encryptedMeta = encryptMetaReasoning(enrichedMeta);

  const { data: insertedRow, error: insertError } = await supabase
    .from("messages")
    .insert({
      conversation_id: conversationId,
      role,
      content: contentToSave,
      meta: encryptedMeta,
    })
    .select("*")
    .single();

  if (insertError) {
    if (insertError.code === "23505" && effectiveClientId) {
      const { data: racedRows } = await supabase
        .from("messages")
        .select("*")
        .eq("conversation_id", conversationId)
        .eq("meta->>clientMessageId", effectiveClientId)
        .limit(1);

      const racedRow = racedRows?.[0] as MessageRow | undefined;
      if (!racedRow) {
        return { message: null };
      }
      return applyExistingUpsertUpdate(supabase, racedRow, role, balancedContent, enrichedMeta);
    }
    messagesLogger.error("[Supabase Error] upsertMessage insert:", insertError);
    throw new Error(insertError.message);
  }

  return { message: mapMessageRow(insertedRow) };
}

export async function deleteMessageByClientMessageId(
  userId: string,
  conversationId: string,
  clientMessageId: string
): Promise<void> {
  recordTombstone(clientMessageId);

  const supabase = getSupabaseAdmin();

  // Verify conversation ownership
  const { data: conv } = await supabase
    .from("conversations")
    .select("id")
    .eq("id", conversationId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!conv) {
    messagesLogger.warn(
      { userId, conversationId },
      "Unauthorized attempt to delete message in unowned conversation"
    );
    return;
  }

  const { data: targetMsg } = await supabase
    .from("messages")
    .select("id, meta")
    .eq("conversation_id", conversationId)
    .eq("meta->>clientMessageId", clientMessageId)
    .maybeSingle();

  if (!targetMsg) return;

  const meta = targetMsg.meta as MessageMeta | undefined;
  const pathsToRemove = extractMessageImageStoragePaths(meta);

  const deleteRes = await supabase.from("messages").delete().eq("id", targetMsg.id);
  if (deleteRes?.error) {
    throw new DatabaseError(
      `deleteMessageByClientMessageId delete failed: ${deleteRes.error.message}`
    );
  }

  await cleanupMessageStorageBestEffort(supabase, userId, pathsToRemove);
}

export const DEFAULT_GET_MESSAGES_LIMIT = 500;
export const MAX_GET_MESSAGES_LIMIT = 1000;

export async function getMessages(
  conversationId: string,
  limit: number = DEFAULT_GET_MESSAGES_LIMIT
): Promise<Message[]> {
  const supabase = getSupabaseAdmin();
  const numericLimit = Number(limit);
  const safeLimit = Number.isFinite(numericLimit)
    ? Math.min(Math.max(1, Math.floor(numericLimit)), MAX_GET_MESSAGES_LIMIT)
    : DEFAULT_GET_MESSAGES_LIMIT;

  const { data, error } = await supabase
    .from("messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(safeLimit);

  if (error) throw new Error(error.message);
  const rows = (data || []).map(mapMessageRow).filter((m): m is Message => m !== null);
  rows.reverse();
  return rows;
}

export async function getRecentMessages(
  conversationId: string,
  limit: number = 50
): Promise<Message[]> {
  const supabase = getSupabaseAdmin();
  const n = Number(limit) > 0 ? Number(limit) : 50;

  const { data, error } = await supabase
    .from("messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(n);

  if (error) throw new Error(error.message);

  const rows = (data || []).map(mapMessageRow).filter((m): m is Message => m !== null);
  rows.reverse();
  return rows;
}

export async function deleteLastAssistantMessage(
  userId: string,
  conversationId: string
): Promise<void> {
  const supabase = getSupabaseAdmin();

  // Verify conversation exists and belongs to the caller (distinguish 403 vs not-found)
  const { data: conv, error: convError } = await supabase
    .from("conversations")
    .select("id, user_id")
    .eq("id", conversationId)
    .maybeSingle();

  if (convError) {
    throw new DatabaseError(
      `deleteLastAssistantMessage conversation lookup failed: ${convError.message}`
    );
  }
  if (!conv) return;
  if (conv.user_id !== userId) {
    throw new ForbiddenError("You do not have permission to delete messages in this conversation");
  }

  const { data: lastMsg, error: msgError } = await supabase
    .from("messages")
    .select("id, meta")
    .eq("conversation_id", conversationId)
    .eq("role", "assistant")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (msgError) {
    throw new DatabaseError(`deleteLastAssistantMessage lookup failed: ${msgError.message}`);
  }

  if (lastMsg) {
    const meta = lastMsg.meta as MessageMeta | undefined;
    if (meta?.clientMessageId) {
      recordTombstone(meta.clientMessageId as string);
    }
    const pathsToRemove = extractMessageImageStoragePaths(meta);
    const deleteRes = await supabase.from("messages").delete().eq("id", lastMsg.id);
    if (deleteRes?.error) {
      throw new DatabaseError(
        `deleteLastAssistantMessage delete failed: ${deleteRes.error.message}`
      );
    }
    await cleanupMessageStorageBestEffort(supabase, userId, pathsToRemove);
  }
}

export async function deleteMessage(userId: string, messageId: string): Promise<void> {
  const supabase = getSupabaseAdmin();

  // 1. Fetch message and verify conversation ownership
  const { data: msg, error } = await supabase
    .from("messages")
    .select("id, meta, conversation_id, conversations!messages_conversation_id_fkey!inner(user_id)")
    .eq("id", messageId)
    .maybeSingle();

  if (error || !msg) {
    throw new NotFoundError("Message");
  }

  const conv = msg.conversations as unknown as { user_id: string };
  if (conv.user_id !== userId) {
    throw new ForbiddenError("You do not have permission to delete this message");
  }

  const meta = msg.meta as MessageMeta | undefined;
  if (meta?.clientMessageId) {
    recordTombstone(meta.clientMessageId as string);
  }
  const pathsToRemove = extractMessageImageStoragePaths(meta);

  // 2. Delete message from DB FIRST
  const deleteRes = await supabase.from("messages").delete().eq("id", messageId);
  if (deleteRes?.error) {
    throw new DatabaseError(`deleteMessage failed: ${deleteRes.error.message}`);
  }

  // 3. Best-effort storage cleanup AFTER DB deletion succeeds
  await cleanupMessageStorageBestEffort(supabase, userId, pathsToRemove);
}

export async function deleteMessagesIncludingAndAfter(
  userId: string,
  conversationId: string,
  messageId: string
): Promise<void> {
  const supabase = getSupabaseAdmin();

  // Verify conversation ownership
  const { data: conv } = await supabase
    .from("conversations")
    .select("id")
    .eq("id", conversationId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!conv) {
    messagesLogger.warn(
      { userId, conversationId },
      "Unauthorized attempt to truncate messages in unowned conversation"
    );
    return;
  }

  // 1. Get target message to find its creation time
  const { data: targetMsg } = await supabase
    .from("messages")
    .select("created_at")
    .eq("id", messageId)
    .eq("conversation_id", conversationId) // Ensure it belongs to the convo
    .maybeSingle();

  if (!targetMsg) return;

  // 2. Identify messages with generated images to clean up and record tombstones for all clientMessageIds
  const { data: messagesToDelete } = await supabase
    .from("messages")
    .select("meta")
    .eq("conversation_id", conversationId)
    .gte("created_at", targetMsg.created_at);

  const pathsToRemove: string[] = [];
  if (messagesToDelete && messagesToDelete.length > 0) {
    for (const msg of messagesToDelete) {
      const meta = msg.meta as MessageMeta;
      if (meta?.clientMessageId) {
        recordTombstone(meta.clientMessageId as string);
      }
      pathsToRemove.push(...extractMessageImageStoragePaths(meta));
    }
  }

  // 3. Delete target message and everything created after it in this conversation FIRST
  const deleteRes = await supabase
    .from("messages")
    .delete()
    .eq("conversation_id", conversationId)
    .gte("created_at", targetMsg.created_at);
  if (deleteRes?.error) {
    throw new DatabaseError(`deleteMessagesIncludingAndAfter failed: ${deleteRes.error.message}`);
  }

  // 4. Best-effort storage cleanup AFTER DB deletion succeeds
  await cleanupMessageStorageBestEffort(supabase, userId, pathsToRemove);
}
// ... existing code ...

/**
 * Deletes a SINGLE message by ID.
 * Used for Gallery/Studio mode where we don't want to wipe future history.
 */
export async function deleteSingleMessage(userId: string, messageId: string) {
  const supabase = getSupabaseAdmin();

  // Verify ownership matches by joining with conversations table
  // Since we are using admin client, we MUST manually verify user_id of the conversation
  const { data: msg, error } = await supabase
    .from("messages")
    .select("conversation_id, meta, conversations!messages_conversation_id_fkey!inner(user_id)")
    .eq("id", messageId)
    .single();

  if (error || !msg) {
    messagesLogger.error("deleteSingleMessage Fetch Error:", error);
    throw new Error("Message not found");
  }

  // Type assertion for joined data
  const conversation = msg.conversations as unknown as { user_id: string };

  if (conversation.user_id !== userId) {
    messagesLogger.error(
      `deleteSingleMessage Unauthorized: ReqUser=${userId} vs ConvUser=${conversation.user_id}`
    );
    throw new Error("Unauthorized or message not found");
  }

  const pathsToRemove = extractMessageImageStoragePaths(msg.meta);

  // 1. Delete Record from DB FIRST
  const deleteRes = await supabase.from("messages").delete().eq("id", messageId);
  if (deleteRes?.error) {
    throw new DatabaseError(`deleteSingleMessage failed: ${deleteRes.error.message}`);
  }

  // 2. Best-effort storage cleanup on 'attachments' AFTER DB deletion succeeds
  await cleanupMessageStorageBestEffort(supabase, userId, pathsToRemove);
}
