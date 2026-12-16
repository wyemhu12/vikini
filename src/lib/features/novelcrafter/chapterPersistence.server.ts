// /lib/features/novelcrafter/chapterPersistence.server.ts
// Server-side single-chapter partial save with transparent legacy bootstrap and atomic optimistic concurrency.

import { invalidateConversationsCache } from "@/lib/core/cache";
import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { AppError, DatabaseError, NotFoundError, ValidationError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import { readLegacyStoryState } from "./legacyStoryStorage.server";
import {
  computeChapterContentChars,
  decryptChapterRow,
  encryptChapterPayloadForRpc,
  encryptChapterSnapshotsForRpc,
  StaleChapterConflictError,
  StaleStoryConflictError,
  type NormalizedChapterRow,
  type NormalizedSnapshotRow,
} from "./storyEncryption.server";
import {
  DESTRUCTIVE_SAVE_MIN_CHARS,
  saveStoryState,
  verifyNovelcrafterConversationOwnership,
} from "./storyPersistence.server";
import type { NovelcrafterChapter, NovelcrafterChapterPatch } from "./types";

export { StaleChapterConflictError };

const chapterDbLogger = logger.withContext("novelcrafterChapterPersistence");

export interface PatchStoryChapterResult {
  chapter: NovelcrafterChapter;
  storyVersion: number;
  updatedAt: number;
}

interface AtomicPatchRpcResult {
  ok: boolean;
  code?: string;
  chapterVersion?: number;
  storyVersion?: number;
}

interface LoadedTargetChapter {
  storyExists: boolean;
  storyVersion: number;
  chapterRow: NormalizedChapterRow | null;
  snapshotRows: NormalizedSnapshotRow[];
}

async function loadNormalizedTargetChapter(
  conversationId: string,
  clientChapterId: string
): Promise<LoadedTargetChapter> {
  const supabase = getSupabaseAdmin();
  const { data: storyData, error: storyError } = await supabase
    .from("novelcrafter_stories")
    .select("version")
    .eq("conversation_id", conversationId)
    .limit(1);

  if (storyError) {
    chapterDbLogger.error("Failed to query novelcrafter_stories:", storyError);
    throw new DatabaseError("Failed to load chapter state");
  }
  const storyRow = Array.isArray(storyData)
    ? (storyData[0] as { version?: number } | undefined)
    : undefined;
  if (!storyRow || typeof storyRow.version !== "number") {
    return { storyExists: false, storyVersion: 0, chapterRow: null, snapshotRows: [] };
  }

  const { data: chapterData, error: chapterError } = await supabase
    .from("novelcrafter_chapters")
    .select("*")
    .eq("conversation_id", conversationId)
    .eq("client_chapter_id", clientChapterId)
    .limit(1);

  if (chapterError) {
    chapterDbLogger.error("Failed to query novelcrafter_chapters:", chapterError);
    throw new DatabaseError("Failed to load chapter state");
  }
  const chapterRow = Array.isArray(chapterData)
    ? ((chapterData[0] as NormalizedChapterRow | undefined) ?? null)
    : null;
  if (!chapterRow) {
    return {
      storyExists: true,
      storyVersion: storyRow.version,
      chapterRow: null,
      snapshotRows: [],
    };
  }

  const { data: snapData, error: snapError } = await supabase
    .from("novelcrafter_snapshots")
    .select("*")
    .eq("conversation_id", conversationId)
    .eq("client_chapter_id", clientChapterId)
    .order("sort_order", { ascending: true });

  if (snapError) {
    chapterDbLogger.error("Failed to query novelcrafter_snapshots:", snapError);
    throw new DatabaseError("Failed to load chapter snapshots");
  }

  return {
    storyExists: true,
    storyVersion: storyRow.version,
    chapterRow,
    snapshotRows: (snapData ?? []) as NormalizedSnapshotRow[],
  };
}

function mergeChapterPatch(
  current: NovelcrafterChapter,
  patch: NovelcrafterChapterPatch,
  nowMs: number
): NovelcrafterChapter {
  const nextTitle = patch.title !== undefined ? patch.title.trim() || current.title : current.title;
  const next: NovelcrafterChapter = {
    ...current,
    title: nextTitle,
    scenes: patch.scenes !== undefined ? patch.scenes : current.scenes,
    extraInstructions:
      patch.extraInstructions !== undefined ? patch.extraInstructions : current.extraInstructions,
    content: patch.content !== undefined ? patch.content : current.content,
    feedbackItems: patch.feedbackItems !== undefined ? patch.feedbackItems : current.feedbackItems,
    updatedAt: Math.max(patch.updatedAt ?? 0, current.updatedAt, nowMs),
  };

  if (patch.actTitle !== undefined) {
    const trimmedAct = patch.actTitle?.trim() ?? "";
    if (trimmedAct) next.actTitle = trimmedAct;
    else delete next.actTitle;
  }

  if (patch.summary !== undefined) {
    if (patch.summary === null) delete next.summary;
    else next.summary = patch.summary;
  }

  if (patch.snapshots !== undefined) {
    if (patch.snapshots.length > 0) next.snapshots = patch.snapshots;
    else delete next.snapshots;
  }

  return next;
}

function assertNotDestructiveChapterPatch(
  previousChapter: NovelcrafterChapter,
  mergedChapter: NovelcrafterChapter,
  allowDestructive?: boolean
): void {
  if (allowDestructive) return;
  const previousChars = computeChapterContentChars(previousChapter);
  const nextChars = computeChapterContentChars(mergedChapter);
  if (previousChars >= DESTRUCTIVE_SAVE_MIN_CHARS && nextChars < previousChars * 0.1) {
    const err = new AppError(
      "Destructive save rejected: chapter content dropped by more than 90%",
      409,
      "DESTRUCTIVE_SAVE_REJECTED"
    ) as AppError & { previousChars: number; nextChars: number; reason: "content_drop" };
    err.previousChars = previousChars;
    err.nextChars = nextChars;
    err.reason = "content_drop";
    throw err;
  }
}

export async function patchStoryChapter(
  userId: string,
  conversationId: string,
  chapterId: string,
  expectedVersion: number,
  patch: NovelcrafterChapterPatch,
  options?: { allowDestructive?: boolean }
): Promise<PatchStoryChapterResult> {
  const trimmedChapterId = chapterId.trim();
  if (!trimmedChapterId || trimmedChapterId.length > 100) {
    throw new ValidationError("Invalid chapterId");
  }
  await verifyNovelcrafterConversationOwnership(userId, conversationId);

  let loaded = await loadNormalizedTargetChapter(conversationId, trimmedChapterId);

  if (!loaded.storyExists) {
    const legacy = await readLegacyStoryState(conversationId);
    if (!legacy || legacy.corrupted || !legacy.state) {
      throw new NotFoundError("Story chapter");
    }
    const legacyChapter = legacy.state.chapters.find((c) => c.id === trimmedChapterId);
    if (!legacyChapter) {
      throw new NotFoundError("Story chapter");
    }
    const legacyChVersion = legacyChapter.version ?? 1;
    if (expectedVersion < legacyChVersion) {
      throw new StaleChapterConflictError(legacyChapter, legacy.version);
    }

    const previewMerged = mergeChapterPatch(legacyChapter, patch, Date.now());
    assertNotDestructiveChapterPatch(legacyChapter, previewMerged, options?.allowDestructive);

    try {
      // Preserve exact legacy version (no +1) so nc_patch_chapter_atomic bumps v5 -> v6 cleanly.
      await saveStoryState(userId, conversationId, legacy.state, {
        allowDestructive: true,
        preserveLegacyVersion: true,
      });
    } catch (err: unknown) {
      if (!(err instanceof StaleStoryConflictError)) throw err;
    }

    loaded = await loadNormalizedTargetChapter(conversationId, trimmedChapterId);
  }

  if (!loaded.chapterRow) {
    throw new NotFoundError("Story chapter");
  }

  const currentChapter = decryptChapterRow(loaded.chapterRow, loaded.snapshotRows);
  if (expectedVersion < (currentChapter.version ?? 1)) {
    throw new StaleChapterConflictError(currentChapter, loaded.storyVersion);
  }

  const now = Date.now();
  const mergedChapter = mergeChapterPatch(currentChapter, patch, now);
  assertNotDestructiveChapterPatch(currentChapter, mergedChapter, options?.allowDestructive);

  const rpcChapter = encryptChapterPayloadForRpc(mergedChapter, loaded.chapterRow.sort_order);
  const rpcSnapshots =
    patch.snapshots !== undefined
      ? encryptChapterSnapshotsForRpc(trimmedChapterId, mergedChapter.snapshots)
      : null;

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.rpc("nc_patch_chapter_atomic", {
    p_conversation_id: conversationId,
    p_user_id: userId,
    p_client_chapter_id: trimmedChapterId,
    p_expected_chapter_version: expectedVersion,
    p_chapter: rpcChapter,
    p_snapshots: rpcSnapshots,
  });

  if (error) {
    chapterDbLogger.error("nc_patch_chapter_atomic failed:", error);
    throw new DatabaseError("Failed to patch story chapter");
  }

  const rpcRes = (data ?? { ok: false }) as AtomicPatchRpcResult;
  if (!rpcRes.ok) {
    if (rpcRes.code === "NOT_FOUND") throw new NotFoundError("Story chapter");
    if (rpcRes.code === "STALE_CHAPTER_STATE") {
      const fresh = await loadNormalizedTargetChapter(conversationId, trimmedChapterId);
      if (fresh.chapterRow) {
        const freshChapter = decryptChapterRow(fresh.chapterRow, fresh.snapshotRows);
        throw new StaleChapterConflictError(freshChapter, fresh.storyVersion);
      }
      throw new StaleChapterConflictError(currentChapter, loaded.storyVersion);
    }
    throw new DatabaseError("Failed to patch story chapter");
  }

  await invalidateConversationsCache(userId);

  const nextChapterVersion =
    typeof rpcRes.chapterVersion === "number" && rpcRes.chapterVersion >= 1
      ? rpcRes.chapterVersion
      : (currentChapter.version ?? 1) + 1;
  const nextStoryVersion =
    typeof rpcRes.storyVersion === "number" && rpcRes.storyVersion >= 1
      ? rpcRes.storyVersion
      : loaded.storyVersion + 1;

  return {
    chapter: { ...mergedChapter, version: nextChapterVersion },
    storyVersion: nextStoryVersion,
    updatedAt: mergedChapter.updatedAt,
  };
}
