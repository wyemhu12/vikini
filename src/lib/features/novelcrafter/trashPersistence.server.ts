// /lib/features/novelcrafter/trashPersistence.server.ts
// AES-256-GCM encrypted 30-day soft-delete Trash Bin persistence with atomic claim-restore & rollback.

import crypto from "crypto";
import { decryptText } from "@/lib/core/encryption";
import { getTypedSupabaseAdmin } from "@/lib/core/supabase.server";
import type { Database } from "@/types/database.types";
import { AppError, DatabaseError, NotFoundError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import {
  encryptCodexJsonField,
  GCM_CIPHERTEXT_REGEX,
} from "./codexEncryption.server";
import { getEffectiveCodexEntries } from "./codexMigration";
import { MAX_CODEX_ENTRIES, type CodexEntry } from "./codexSchemas";
import { countChapterWords } from "./draftReconciler";
import {
  MAX_CHAPTER_SNAPSHOTS,
  MAX_CHAPTERS,
  MAX_TRASH_ITEMS_PER_STORY,
  NOVELCRAFTER_TRASH_RETENTION_DAYS,
} from "./storyConstants";
import {
  getStoryState,
  saveStoryState,
  verifyNovelcrafterConversationOwnership,
} from "./storyPersistence.server";
import {
  computeTrashRemainingDays,
  type TrashItemSummary,
  type TrashItemType,
} from "./trashSchemas";
import type { NovelcrafterChapter, NovelcrafterStoryState } from "./types";

const trashLogger = logger.withContext("trashPersistence");
const MS_PER_DAY = 86_400_000;

type TrashRow = Database["public"]["Tables"]["novelcrafter_trash_items"]["Row"];

function decryptTrashField<T>(ciphertext: unknown, fieldName: string): T {
  if (typeof ciphertext !== "string" || !GCM_CIPHERTEXT_REGEX.test(ciphertext)) {
    throw new AppError(
      `Trash field "${fieldName}" is corrupted`,
      500,
      "TRASH_ITEM_CORRUPTED"
    );
  }
  try {
    return JSON.parse(decryptText(ciphertext)) as T;
  } catch (err: unknown) {
    trashLogger.warn("Failed to decrypt trash field", {
      fieldName,
      reason: err instanceof Error ? err.name : "unknown",
    });
    throw new AppError(
      `Failed to decrypt trash field "${fieldName}"`,
      500,
      "TRASH_ITEM_CORRUPTED"
    );
  }
}

function toTrashItemSummary(row: TrashRow, nowMs = Date.now()): TrashItemSummary {
  const title = decryptTrashField<string>(row.title_encrypted, "trash.title");
  const preview = row.preview_encrypted
    ? decryptTrashField<string>(row.preview_encrypted, "trash.preview")
    : "";
  return {
    id: row.id,
    itemType: row.item_type === "codex" ? "codex" : "chapter",
    originalItemId: row.original_item_id,
    itemSubtype: row.item_subtype,
    title,
    preview,
    wordCount: row.word_count,
    deletedAt: row.deleted_at,
    expiresAt: row.expires_at,
    remainingDays: computeTrashRemainingDays(row.expires_at, nowMs),
  };
}

function buildEncryptedTrashFields(
  itemType: TrashItemType,
  item: NovelcrafterChapter | CodexEntry
): {
  originalItemId: string;
  itemSubtype: string | null;
  titleEncrypted: string;
  previewEncrypted: string | null;
  payloadEncrypted: string;
  wordCount: number;
} {
  if (itemType === "chapter") {
    const ch = item as NovelcrafterChapter;
    const safeTitle = ch.title.trim() || "Untitled";
    const trimmedPreview = ch.content.replace(/\s+/g, " ").trim().slice(0, 200);
    return {
      originalItemId: ch.id,
      itemSubtype: ch.actTitle?.trim() || null,
      titleEncrypted: encryptCodexJsonField(safeTitle, "trash.title"),
      previewEncrypted:
        trimmedPreview.length > 0
          ? encryptCodexJsonField(trimmedPreview, "trash.preview")
          : null,
      payloadEncrypted: encryptCodexJsonField(ch, "trash.payload"),
      wordCount: countChapterWords(ch.content),
    };
  }

  const entry = item as CodexEntry;
  const safeTitle = entry.name.trim() || "Untitled";
  const rawPreview = entry.summary || entry.description || "";
  const trimmedPreview = rawPreview.replace(/\s+/g, " ").trim().slice(0, 200);
  return {
    originalItemId: entry.id,
    itemSubtype: entry.category,
    titleEncrypted: encryptCodexJsonField(safeTitle, "trash.title"),
    previewEncrypted:
      trimmedPreview.length > 0
        ? encryptCodexJsonField(trimmedPreview, "trash.preview")
        : null,
    payloadEncrypted: encryptCodexJsonField(entry, "trash.payload"),
    wordCount: 0,
  };
}

async function pruneOverflowTrashItems(userId: string, conversationId: string): Promise<void> {
  const supabase = getTypedSupabaseAdmin();
  const { data: rows, error } = await supabase
    .from("novelcrafter_trash_items")
    .select("id")
    .eq("conversation_id", conversationId)
    .eq("user_id", userId)
    .order("deleted_at", { ascending: false })
    .range(MAX_TRASH_ITEMS_PER_STORY, MAX_TRASH_ITEMS_PER_STORY + 50);

  if (error || !rows || rows.length === 0) return;
  const idsToDrop = rows.map((r) => r.id);
  const { error: delError } = await supabase
    .from("novelcrafter_trash_items")
    .delete()
    .in("id", idsToDrop)
    .eq("user_id", userId);
  if (delError) {
    trashLogger.warn("Failed to prune overflow trash items:", delError.message);
  }
}

export async function listStoryTrashItems(
  userId: string,
  conversationId: string
): Promise<TrashItemSummary[]> {
  await verifyNovelcrafterConversationOwnership(userId, conversationId);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const supabase = getTypedSupabaseAdmin();

  const { data, error } = await supabase
    .from("novelcrafter_trash_items")
    .select("*")
    .eq("conversation_id", conversationId)
    .eq("user_id", userId)
    .gt("expires_at", nowIso)
    .order("deleted_at", { ascending: false })
    .limit(MAX_TRASH_ITEMS_PER_STORY);

  if (error) {
    trashLogger.error("Failed to list trash items:", error.message);
    throw new DatabaseError("Failed to load trash bin");
  }

  return (data ?? []).map((row) => toTrashItemSummary(row, nowMs));
}

export async function archiveItemToTrash(
  userId: string,
  conversationId: string,
  itemType: TrashItemType,
  item: NovelcrafterChapter | CodexEntry
): Promise<TrashItemSummary> {
  await verifyNovelcrafterConversationOwnership(userId, conversationId);
  const nowMs = Date.now();
  const deletedAt = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + NOVELCRAFTER_TRASH_RETENTION_DAYS * MS_PER_DAY).toISOString();
  const fields = buildEncryptedTrashFields(itemType, item);

  const supabase = getTypedSupabaseAdmin();
  const { data, error } = await supabase
    .from("novelcrafter_trash_items")
    .insert({
      conversation_id: conversationId,
      user_id: userId,
      item_type: itemType,
      original_item_id: fields.originalItemId,
      item_subtype: fields.itemSubtype,
      title_encrypted: fields.titleEncrypted,
      preview_encrypted: fields.previewEncrypted,
      payload_encrypted: fields.payloadEncrypted,
      word_count: fields.wordCount,
      deleted_at: deletedAt,
      expires_at: expiresAt,
    })
    .select("*")
    .single();

  if (error || !data) {
    trashLogger.error("Failed to archive item to trash:", error?.message || "no row");
    throw new DatabaseError("Failed to move item to trash");
  }

  await pruneOverflowTrashItems(userId, conversationId);
  return toTrashItemSummary(data, nowMs);
}

async function rollbackClaimedTrashRow(row: TrashRow): Promise<void> {
  try {
    const supabase = getTypedSupabaseAdmin();
    const { error } = await supabase.from("novelcrafter_trash_items").insert({
      id: row.id,
      conversation_id: row.conversation_id,
      user_id: row.user_id,
      item_type: row.item_type,
      original_item_id: row.original_item_id,
      item_subtype: row.item_subtype,
      title_encrypted: row.title_encrypted,
      preview_encrypted: row.preview_encrypted,
      payload_encrypted: row.payload_encrypted,
      word_count: row.word_count,
      deleted_at: row.deleted_at,
      expires_at: row.expires_at,
    });
    if (error) {
      trashLogger.error("Failed to rollback claimed trash row:", error.message);
    }
  } catch (rollbackErr: unknown) {
    trashLogger.error("Unexpected rollback failure for trash row:", rollbackErr);
  }
}

export async function restoreTrashItemToStory(
  userId: string,
  conversationId: string,
  trashItemId: string
): Promise<{
  state: NovelcrafterStoryState;
  restoredItemType: TrashItemType;
  restoredItemId: string;
}> {
  await verifyNovelcrafterConversationOwnership(userId, conversationId);
  const nowIso = new Date().toISOString();
  const supabase = getTypedSupabaseAdmin();

  // Atomic claim-first delete prevents double-restore TOCTOU races across concurrent tabs/requests.
  const { data: claimedRow, error: claimError } = await supabase
    .from("novelcrafter_trash_items")
    .delete()
    .eq("id", trashItemId)
    .eq("conversation_id", conversationId)
    .eq("user_id", userId)
    .gt("expires_at", nowIso)
    .select("*")
    .maybeSingle();

  if (claimError) {
    trashLogger.error("Failed to claim trash item for restore:", claimError.message);
    throw new DatabaseError("Failed to restore trash item");
  }
  if (!claimedRow) {
    throw new NotFoundError("Trash item");
  }

  try {
    const itemType: TrashItemType = claimedRow.item_type === "codex" ? "codex" : "chapter";
    const storyState = await getStoryState(userId, conversationId);
    let nextState: NovelcrafterStoryState;
    let restoredItemId: string;

    if (itemType === "chapter") {
      if (storyState.chapters.length >= MAX_CHAPTERS) {
        throw new AppError(
          `Cannot restore chapter: story limit (${MAX_CHAPTERS}) reached`,
          409,
          "TRASH_RESTORE_LIMIT_REACHED"
        );
      }
      const rawChapter = decryptTrashField<NovelcrafterChapter>(
        claimedRow.payload_encrypted,
        "trash.payload"
      );
      const idCollides = storyState.chapters.some((ch) => ch.id === rawChapter.id);
      restoredItemId = idCollides
        ? `ch-${crypto.randomUUID().slice(0, 8)}`
        : rawChapter.id;
      const clampedSnapshots = Array.isArray(rawChapter.snapshots)
        ? rawChapter.snapshots.slice(0, MAX_CHAPTER_SNAPSHOTS)
        : undefined;
      const restoredChapter: NovelcrafterChapter = {
        ...rawChapter,
        id: restoredItemId,
        version: idCollides ? 1 : (rawChapter.version ?? 1),
        updatedAt: Date.now(),
        ...(clampedSnapshots ? { snapshots: clampedSnapshots } : {}),
      };
      nextState = {
        ...storyState,
        chapters: [...storyState.chapters, restoredChapter],
      };
    } else {
      const currentEntries = getEffectiveCodexEntries(storyState.storyBible);
      if (currentEntries.length >= MAX_CODEX_ENTRIES) {
        throw new AppError(
          `Cannot restore Codex entry: limit (${MAX_CODEX_ENTRIES}) reached`,
          409,
          "TRASH_RESTORE_LIMIT_REACHED"
        );
      }
      const rawEntry = decryptTrashField<CodexEntry>(
        claimedRow.payload_encrypted,
        "trash.payload"
      );
      const idCollides = currentEntries.some((entry) => entry.id === rawEntry.id);
      restoredItemId = idCollides
        ? `codex-${crypto.randomUUID().slice(0, 8)}`
        : rawEntry.id;
      const restoredEntry: CodexEntry = {
        ...rawEntry,
        id: restoredItemId,
      };
      nextState = {
        ...storyState,
        storyBible: {
          ...storyState.storyBible,
          codexEntries: [...currentEntries, restoredEntry],
          codexMigrated: true,
          characterCards: [],
          worldElements: [],
          characters: "",
          worldbuilding: "",
        },
      };
    }

    const savedState = await saveStoryState(userId, conversationId, nextState);
    return {
      state: savedState,
      restoredItemType: itemType,
      restoredItemId,
    };
  } catch (err: unknown) {
    await rollbackClaimedTrashRow(claimedRow);
    throw err;
  }
}

export async function deleteTrashItems(
  userId: string,
  conversationId: string,
  options: { id?: string; all?: boolean }
): Promise<{ deletedCount: number }> {
  await verifyNovelcrafterConversationOwnership(userId, conversationId);
  const supabase = getTypedSupabaseAdmin();

  if (options.all) {
    const { data, error } = await supabase
      .from("novelcrafter_trash_items")
      .delete()
      .eq("conversation_id", conversationId)
      .eq("user_id", userId)
      .select("id");
    if (error) {
      trashLogger.error("Failed to empty trash bin:", error.message);
      throw new DatabaseError("Failed to empty trash bin");
    }
    return { deletedCount: data?.length ?? 0 };
  }

  if (!options.id) {
    throw new AppError("Missing trash item id", 400, "VALIDATION_ERROR");
  }

  const { data, error } = await supabase
    .from("novelcrafter_trash_items")
    .delete()
    .eq("id", options.id)
    .eq("conversation_id", conversationId)
    .eq("user_id", userId)
    .select("id");

  if (error) {
    trashLogger.error("Failed to delete trash item:", error.message);
    throw new DatabaseError("Failed to delete trash item");
  }
  return { deletedCount: data?.length ?? 0 };
}

export async function cleanupExpiredNovelcrafterTrash(): Promise<number> {
  const nowIso = new Date().toISOString();
  const supabase = getTypedSupabaseAdmin();
  const { data, error } = await supabase
    .from("novelcrafter_trash_items")
    .delete()
    .lte("expires_at", nowIso)
    .select("id");

  if (error) {
    trashLogger.error("Failed to cleanup expired Novelcrafter trash:", error.message);
    throw new DatabaseError("Failed to cleanup expired trash");
  }
  return data?.length ?? 0;
}
