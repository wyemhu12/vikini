// /lib/features/novelcrafter/legacyStoryStorage.server.ts
// Read-only dual-read reader and corrupted-row backup writer for legacy messages story_state rows.

import { decryptText } from "@/lib/core/encryption";
import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { AppError, DatabaseError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import { sanitizeStoryState } from "./promptBuilder";
import { computeTotalStoryContentChars } from "./storyEncryption.server";
import type { NovelcrafterStoryState } from "./types";

const legacyLogger = logger.withContext("novelcrafterLegacyStorage");

export const NOVELCRAFTER_STATE_META_TYPE = "story_state" as const;
export const NOVELCRAFTER_CORRUPTED_BACKUP_META_TYPE = "story_state_corrupted_backup" as const;
export const LEGACY_DESTRUCTIVE_MIN_CHARS = 2_000 as const;

export interface RawLegacyStateMessageRow {
  id: string;
  content: string | null;
  meta: Record<string, unknown> | null;
  created_at: string;
}

export interface LegacyStorySnapshot {
  row: RawLegacyStateMessageRow;
  version: number;
  corrupted: boolean;
  previousChars: number;
  state: NovelcrafterStoryState | null;
}

function getNumericMetaField(
  meta: Record<string, unknown> | null,
  key: "version" | "updatedAt"
): number {
  const val = meta?.[key];
  return typeof val === "number" && Number.isFinite(val) ? val : 0;
}

export async function fetchLegacyStoryRows(
  conversationId: string
): Promise<RawLegacyStateMessageRow[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("messages")
    .select("id, content, meta, created_at")
    .eq("conversation_id", conversationId)
    .eq("meta->>novelcrafterType", NOVELCRAFTER_STATE_META_TYPE)
    .order("created_at", { ascending: false });

  if (error) {
    legacyLogger.error("Failed to query legacy story_state message:", error);
    throw new DatabaseError("Failed to load story state");
  }

  const rows = [...((data ?? []) as RawLegacyStateMessageRow[])];
  rows.sort((a, b) => {
    const versionDiff =
      getNumericMetaField(b.meta, "version") - getNumericMetaField(a.meta, "version");
    if (versionDiff !== 0) return versionDiff;
    const updatedAtDiff =
      getNumericMetaField(b.meta, "updatedAt") - getNumericMetaField(a.meta, "updatedAt");
    if (updatedAtDiff !== 0) return updatedAtDiff;
    const aCreated = String(a.created_at ?? "");
    const bCreated = String(b.created_at ?? "");
    return bCreated > aCreated ? 1 : bCreated < aCreated ? -1 : 0;
  });

  return rows;
}

export async function readLegacyStoryState(
  conversationId: string,
  defaultChapterTitle = "Chapter 1"
): Promise<LegacyStorySnapshot | null> {
  const rows = await fetchLegacyStoryRows(conversationId);
  const topRow = rows[0];
  if (!topRow) return null;

  const meta = topRow.meta;
  const rawMetaVersion = meta?.version;
  const version =
    typeof rawMetaVersion === "number" && Number.isFinite(rawMetaVersion)
      ? Math.max(0, Math.trunc(rawMetaVersion))
      : 0;
  const metaChars =
    typeof meta?.contentChars === "number" &&
    Number.isFinite(meta.contentChars) &&
    meta.contentChars >= 0
      ? meta.contentChars
      : -1;

  if (!topRow.content) {
    return {
      row: topRow,
      version,
      corrupted: false,
      previousChars: metaChars >= 0 ? metaChars : 0,
      state: null,
    };
  }

  try {
    const decrypted = decryptText(topRow.content);
    const parsed: unknown = JSON.parse(decrypted);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new AppError("Story state is unreadable", 500, "STORY_STATE_CORRUPTED");
    }
    const sanitized = sanitizeStoryState(parsed, defaultChapterTitle);
    return {
      row: topRow,
      version: Math.max(version, sanitized.version),
      corrupted: false,
      previousChars: metaChars >= 0 ? metaChars : computeTotalStoryContentChars(sanitized),
      state: sanitized,
    };
  } catch (err: unknown) {
    legacyLogger.error("Failed to decrypt or parse legacy story_state row:", err);
    return {
      row: topRow,
      version,
      corrupted: true,
      previousChars: metaChars > 0 ? metaChars : LEGACY_DESTRUCTIVE_MIN_CHARS,
      state: null,
    };
  }
}

export async function backupCorruptedLegacyRow(
  conversationId: string,
  legacySnapshot: LegacyStorySnapshot,
  nowMs = Date.now()
): Promise<void> {
  if (!legacySnapshot.row.content) return;
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("messages").insert({
    conversation_id: conversationId,
    role: "system",
    content: legacySnapshot.row.content,
    meta: {
      novelcrafterType: NOVELCRAFTER_CORRUPTED_BACKUP_META_TYPE,
      isContextOnly: true,
      corruptedAt: nowMs,
      sourceRowId: legacySnapshot.row.id,
      corruptedVersion: legacySnapshot.version,
      previousMeta: legacySnapshot.row.meta,
    },
  });

  if (error) {
    legacyLogger.error("Failed to back up corrupted legacy story_state row:", error);
    throw new DatabaseError("Failed to preserve corrupted story state backup");
  }
}
