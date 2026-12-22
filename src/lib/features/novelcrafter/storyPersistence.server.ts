// /lib/features/novelcrafter/storyPersistence.server.ts
// Server-side 5-table encrypted persistence with read-only legacy fallback, atomic RPC migration, and stale-state concurrency.

import { invalidateConversationsCache } from "@/lib/core/cache";
import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { getConversation } from "@/lib/features/chat/conversations";
import { MODEL_IDS, UUID_REGEX } from "@/lib/utils/constants";
import { AppError, DatabaseError, NotFoundError, ValidationError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import { sanitizeStoryState } from "./promptBuilder";
import {
  backupCorruptedLegacyRow,
  NOVELCRAFTER_CORRUPTED_BACKUP_META_TYPE,
  readLegacyStoryState,
} from "./legacyStoryStorage.server";
import {
  computeTotalStoryContentChars,
  decryptNormalizedBundleToStoryState,
  encryptStoryStateForAtomicRpc,
  StaleStoryConflictError,
  type NormalizedChapterRow,
  type NormalizedCodexRow,
  type NormalizedHistoryCardRow,
  type NormalizedSnapshotRow,
  type NormalizedStoryDbBundle,
  type NormalizedStoryRow,
} from "./storyEncryption.server";
import {
  createDefaultStoryState,
  STALE_STORY_STATE_MESSAGE,
  type NovelcrafterStoryState,
} from "./types";

export {
  computeTotalStoryContentChars,
  NOVELCRAFTER_CORRUPTED_BACKUP_META_TYPE,
  StaleStoryConflictError,
};

const dbLogger = logger.withContext("novelcrafterPersistence");
export const DESTRUCTIVE_SAVE_MIN_CHARS = 2_000 as const;

interface AtomicSaveRpcResult {
  ok: boolean;
  code?: string;
  version?: number;
  chapterVersions?: Record<string, number>;
}

export async function verifyNovelcrafterConversationOwnership(
  userId: string,
  conversationId: string
): Promise<void> {
  if (!conversationId || !UUID_REGEX.test(conversationId)) {
    throw new ValidationError("Invalid conversationId");
  }
  const convo = await getConversation(conversationId);
  if (!convo || convo.userId !== userId || convo.model !== MODEL_IDS.NOVELCRAFTER) {
    throw new NotFoundError("Story conversation");
  }
}

export async function readNormalizedStoryBundle(
  conversationId: string
): Promise<NormalizedStoryDbBundle | null> {
  const supabase = getSupabaseAdmin();
  const { data: storyData, error: storyError } = await supabase
    .from("novelcrafter_stories")
    .select("*")
    .eq("conversation_id", conversationId)
    .limit(1);

  if (storyError) {
    dbLogger.error("Failed to query novelcrafter_stories:", storyError);
    throw new DatabaseError("Failed to load story state");
  }
  const storyRow = Array.isArray(storyData)
    ? (storyData[0] as NormalizedStoryRow | undefined)
    : undefined;
  if (!storyRow) return null;

  const [chaptersRes, codexRes, snapshotsRes, historyRes] = await Promise.all([
    supabase
      .from("novelcrafter_chapters")
      .select("*")
      .eq("conversation_id", conversationId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("novelcrafter_codex_entries")
      .select("*")
      .eq("conversation_id", conversationId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("novelcrafter_snapshots")
      .select("*")
      .eq("conversation_id", conversationId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("novelcrafter_history_cards")
      .select("*")
      .eq("conversation_id", conversationId)
      .order("sort_order", { ascending: true }),
  ]);

  if (chaptersRes.error || codexRes.error || snapshotsRes.error || historyRes.error) {
    dbLogger.error("Failed to query normalized child tables:", {
      chaptersErr: chaptersRes.error,
      codexErr: codexRes.error,
      snapshotsErr: snapshotsRes.error,
      historyErr: historyRes.error,
    });
    throw new DatabaseError("Failed to load story state");
  }

  return {
    story: storyRow,
    chapters: (chaptersRes.data ?? []) as NormalizedChapterRow[],
    codexEntries: (codexRes.data ?? []) as NormalizedCodexRow[],
    snapshots: (snapshotsRes.data ?? []) as NormalizedSnapshotRow[],
    historyCards: (historyRes.data ?? []) as NormalizedHistoryCardRow[],
  };
}

function throwDestructiveRejection(
  previousChars: number,
  nextChars: number,
  reason: "corrupted_remote" | "content_drop"
): never {
  const msg =
    reason === "corrupted_remote"
      ? "Destructive save rejected: existing remote story state is corrupted and requires explicit confirmation before overwrite"
      : "Destructive save rejected: content dropped by more than 90%";
  const err = new AppError(msg, 409, "DESTRUCTIVE_SAVE_REJECTED") as AppError & {
    previousChars: number;
    nextChars: number;
    reason: "corrupted_remote" | "content_drop";
  };
  err.previousChars = previousChars;
  err.nextChars = nextChars;
  err.reason = reason;
  throw err;
}

export async function getStoryState(
  userId: string,
  conversationId: string
): Promise<NovelcrafterStoryState> {
  await verifyNovelcrafterConversationOwnership(userId, conversationId);

  const bundle = await readNormalizedStoryBundle(conversationId);
  if (bundle) {
    try {
      return decryptNormalizedBundleToStoryState(bundle);
    } catch (err: unknown) {
      dbLogger.error("Failed to decrypt normalized 5-table story bundle:", err);
      throw err instanceof AppError
        ? err
        : new AppError("Story state is unreadable", 500, "STORY_STATE_CORRUPTED");
    }
  }

  // Strictly read-only fallback to legacy messages storage
  const legacy = await readLegacyStoryState(conversationId);
  if (!legacy || !legacy.row.content) {
    return createDefaultStoryState();
  }
  if (legacy.corrupted || !legacy.state) {
    throw new AppError("Story state is unreadable", 500, "STORY_STATE_CORRUPTED");
  }
  return legacy.state;
}

function applyRpcVersionsToSavedState(
  stateToSave: NovelcrafterStoryState,
  rpcResult: AtomicSaveRpcResult
): NovelcrafterStoryState {
  const versionMap = rpcResult.chapterVersions ?? {};
  const nextVersion =
    typeof rpcResult.version === "number" && rpcResult.version >= 1
      ? rpcResult.version
      : stateToSave.version;
  return {
    ...stateToSave,
    version: nextVersion,
    chapters: stateToSave.chapters.map((ch) => ({
      ...ch,
      version:
        typeof versionMap[ch.id] === "number" && versionMap[ch.id] >= 1
          ? versionMap[ch.id]
          : (ch.version ?? 1),
    })),
  };
}

export async function saveStoryState(
  userId: string,
  conversationId: string,
  incomingState: NovelcrafterStoryState,
  options?: { allowDestructive?: boolean; preserveLegacyVersion?: boolean }
): Promise<NovelcrafterStoryState> {
  await verifyNovelcrafterConversationOwnership(userId, conversationId);

  const sanitized = sanitizeStoryState(incomingState);
  const nextChars = computeTotalStoryContentChars(sanitized);
  const bundle = await readNormalizedStoryBundle(conversationId);
  const supabase = getSupabaseAdmin();
  const now = Date.now();

  if (bundle) {
    let serverState: NovelcrafterStoryState | null = null;
    let existingCorrupted = false;
    try {
      serverState = decryptNormalizedBundleToStoryState(bundle);
    } catch (err: unknown) {
      dbLogger.warn("Existing normalized story failed decryption during save", {
        conversationId,
        reason: err instanceof Error ? err.name : "unknown",
      });
      existingCorrupted = true;
    }

    if (!existingCorrupted && serverState) {
      if (sanitized.version < serverState.version) {
        throw new StaleStoryConflictError(serverState);
      }
      const serverChaptersById = new Map(serverState.chapters.map((c) => [c.id, c]));
      for (const ch of sanitized.chapters) {
        const existingCh = serverChaptersById.get(ch.id);
        if (existingCh && (existingCh.version ?? 1) > (ch.version ?? 1)) {
          throw new StaleStoryConflictError(serverState);
        }
      }
    }

    if (!options?.allowDestructive) {
      if (existingCorrupted) {
        const fallbackChars =
          bundle.story.content_chars > 0 ? bundle.story.content_chars : DESTRUCTIVE_SAVE_MIN_CHARS;
        throwDestructiveRejection(fallbackChars, nextChars, "corrupted_remote");
      }
      const prevChars = bundle.story.content_chars;
      if (prevChars >= DESTRUCTIVE_SAVE_MIN_CHARS && nextChars < prevChars * 0.1) {
        throwDestructiveRejection(prevChars, nextChars, "content_drop");
      }
    }

    const nextVersion = Math.max(sanitized.version, bundle.story.version) + 1;
    let chaptersForSave = sanitized.chapters;
    let expectedStoryVersion = sanitized.version;

    if (existingCorrupted && options?.allowDestructive) {
      expectedStoryVersion = bundle.story.version;
      const remoteChapterVersions = new Map(
        bundle.chapters.map((c) => [
          c.client_chapter_id,
          typeof c.version === "number" && Number.isFinite(c.version) && c.version >= 1
            ? Math.floor(c.version)
            : 1,
        ])
      );
      chaptersForSave = sanitized.chapters.map((ch) => {
        const remoteVer = remoteChapterVersions.get(ch.id);
        return remoteVer !== undefined
          ? { ...ch, version: Math.max(ch.version ?? 1, remoteVer) }
          : ch;
      });
    }

    const stateToSave: NovelcrafterStoryState = {
      ...sanitized,
      chapters: chaptersForSave,
      version: nextVersion,
      updatedAt: Math.max(sanitized.updatedAt, now),
    };
    const encoded = encryptStoryStateForAtomicRpc(userId, conversationId, stateToSave);
    const { data, error } = await supabase.rpc("nc_save_story_atomic", {
      p_conversation_id: conversationId,
      p_user_id: userId,
      p_story: encoded.storyRow,
      p_chapters: encoded.chapterRows,
      p_codex: encoded.codexRows,
      p_snapshots: encoded.snapshotRows,
      p_history: encoded.historyRows,
      p_expected_version: expectedStoryVersion,
    });

    if (error) {
      dbLogger.error("nc_save_story_atomic failed:", error);
      throw new DatabaseError("Failed to save story state");
    }

    const rpcRes = (data ?? { ok: false }) as AtomicSaveRpcResult;
    if (!rpcRes.ok) {
      if (rpcRes.code === "NOT_FOUND") throw new NotFoundError("Story conversation");
      if (rpcRes.code === "STALE_STORY_STATE") {
        const latest = await readNormalizedStoryBundle(conversationId);
        throwStaleStoryConflict(latest);
      }
      throw new DatabaseError("Failed to save story state");
    }

    await invalidateConversationsCache(userId);
    return applyRpcVersionsToSavedState(stateToSave, rpcRes);
  }

  // Not yet in normalized tables -> check legacy messages row & run atomic lazy migration
  const legacy = await readLegacyStoryState(conversationId);
  if (legacy) {
    if (!legacy.corrupted && legacy.state && sanitized.version < legacy.version) {
      throw new StaleStoryConflictError(legacy.state);
    }
    if (!options?.allowDestructive) {
      if (legacy.corrupted) {
        throwDestructiveRejection(legacy.previousChars, nextChars, "corrupted_remote");
      }
      if (
        legacy.previousChars >= DESTRUCTIVE_SAVE_MIN_CHARS &&
        nextChars < legacy.previousChars * 0.1
      ) {
        throwDestructiveRejection(legacy.previousChars, nextChars, "content_drop");
      }
    } else if (legacy.corrupted) {
      await backupCorruptedLegacyRow(conversationId, legacy, now);
    }
  }

  const nextVersion = options?.preserveLegacyVersion
    ? legacy
      ? Math.max(1, legacy.version)
      : 1
    : legacy
      ? Math.max(sanitized.version, legacy.version) + 1
      : Math.max(1, sanitized.version);

  const stateToSave: NovelcrafterStoryState = {
    ...sanitized,
    version: nextVersion,
    updatedAt: options?.preserveLegacyVersion
      ? sanitized.updatedAt
      : Math.max(sanitized.updatedAt, now),
  };

  const encoded = encryptStoryStateForAtomicRpc(userId, conversationId, stateToSave, {
    migratedFromMessages: Boolean(legacy),
  });

  const { data, error } = await supabase.rpc("nc_save_story_atomic", {
    p_conversation_id: conversationId,
    p_user_id: userId,
    p_story: encoded.storyRow,
    p_chapters: encoded.chapterRows,
    p_codex: encoded.codexRows,
    p_snapshots: encoded.snapshotRows,
    p_history: encoded.historyRows,
    p_expected_version: null,
  });

  if (error) {
    dbLogger.error("nc_save_story_atomic bootstrap failed:", error);
    throw new DatabaseError("Failed to save story state");
  }

  const rpcRes = (data ?? { ok: false }) as AtomicSaveRpcResult;
  if (!rpcRes.ok) {
    if (rpcRes.code === "NOT_FOUND") throw new NotFoundError("Story conversation");
    if (rpcRes.code === "STALE_STORY_STATE") {
      const latest = await readNormalizedStoryBundle(conversationId);
      throwStaleStoryConflict(latest);
    }
    throw new DatabaseError("Failed to save story state");
  }

  await invalidateConversationsCache(userId);
  return applyRpcVersionsToSavedState(stateToSave, rpcRes);
}

function throwStaleStoryConflict(latest: NormalizedStoryDbBundle | null): never {
  if (latest) {
    try {
      throw new StaleStoryConflictError(decryptNormalizedBundleToStoryState(latest));
    } catch (err: unknown) {
      if (err instanceof StaleStoryConflictError) {
        throw err;
      }
      dbLogger.warn("Failed to decrypt latest story bundle during stale conflict:", err);
    }
  }
  throw new AppError(STALE_STORY_STATE_MESSAGE, 409, "STALE_STORY_STATE");
}
