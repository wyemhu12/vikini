// /lib/core/userAccountLifecycle.server.ts
// Server-only GDPR Art. 17 erasure and Art. 20 data portability service.
// AF-03 clean: imports only core singletons and utils (0 upward imports from features/ or app/).

import { getSupabaseAdmin } from "./supabase.server";
import { getSharedRedis } from "./redis.server";
import { getGenAIClient } from "./genaiClient";
import { invalidateConversationsCache, invalidateGemsCache } from "./cache";
import { decryptEncryptedText, decryptText } from "./encryption";
import { isGcmEncryptedText, parseEncryptedText } from "./brandedTypes";
import { extractMessageImageStoragePaths } from "./storageCleanup";
import { DatabaseError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/utils/errors";
import { anonymizeIdentifierForLog, logger } from "@/lib/utils/logger";

const lifecycleLogger = logger.withContext("userAccountLifecycle");

const AUTH_VERSION_TTL_SECONDS = 31 * 24 * 60 * 60; // 31 days (matches authRevocation.ts)
const STORAGE_REMOVE_BATCH_SIZE = 100;
const REDIS_SCAN_COUNT = 100;
const REDIS_MAX_SCAN_ITERATIONS = 50;
const REDIS_DEL_BATCH_SIZE = 100;
const DB_IN_BATCH_SIZE = 200;

export interface PurgeUserAccountParams {
  userId: string;
  profileIds?: readonly string[];
  requireProfileRow?: boolean;
}

export interface PurgeUserAccountResult {
  purged: boolean;
  canonicalEmail: string;
  deletedProfiles: Array<{
    id: string;
    email: string;
    rank: string;
    is_blocked: boolean;
  }>;
  deletedCounts: Record<string, number>;
  premadeAttributionScrubbed: {
    gems: number;
    gemVersions: number;
  };
  storagePathsRemoved: number;
  geminiFilesDeleted: number;
}

export interface UserAccountExportResponse {
  schemaVersion: "vikini.gdpr-export.v1";
  exportedAt: string;
  dataSubjectId: string;
  profile: Record<string, unknown> | null;
  projects: Array<Record<string, unknown>>;
  knowledgeDocuments: Array<Record<string, unknown>>;
  gems: Array<Record<string, unknown>>;
  gemRuns: Array<Record<string, unknown>>;
  personas: Array<Record<string, unknown>>;
  researchTasks: Array<Record<string, unknown>>;
  conversations: Array<{
    conversation: Record<string, unknown>;
    messages: Array<Record<string, unknown>>;
  }>;
  novelcrafter: {
    stories: Array<Record<string, unknown>>;
    promptStudioSettings: Record<string, unknown> | null;
    trashItems: Array<Record<string, unknown>>;
  };
  files: Array<Record<string, unknown>>;
  usage: {
    dailyMessageCounts: Array<Record<string, unknown>>;
    dailyLiveUsage: Array<Record<string, unknown>>;
    dailyResearchCounts: Array<Record<string, unknown>>;
  };
  byokKeys: Array<{
    provider: string;
    key_hint: string;
    created_at: string;
    updated_at: string;
  }>;
}

interface ProfileLookupRow {
  id: string;
  email: string;
  rank: string;
  is_blocked: boolean;
}

interface FileCleanupRow {
  id?: string;
  storage_path: string | null;
  bucket: string | null;
  gemini_file_name: string | null;
}

interface DbErrorLike {
  code?: string;
  message?: string;
}

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Escape Redis SCAN glob metacharacters so literal emails cannot match other users' keys. */
export function escapeRedisGlob(value: string): string {
  return value.replace(/([*?[\]\\])/g, "\\$1");
}

function toDbErrorMessage(err: unknown): string {
  if (err && typeof err === "object" && "message" in err && typeof err.message === "string") {
    return err.message;
  }
  return err instanceof Error ? err.message : "unknown database error";
}

function chunkArray<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function isOwnedStoragePath(path: string, canonicalEmail: string): boolean {
  const clean = path.trim();
  if (!clean) return false;
  if (clean.includes("..") || clean.startsWith("../") || clean.includes("/../")) {
    return false;
  }
  return clean.startsWith(`${canonicalEmail}/`);
}

function safeDecryptString(raw: unknown, contextLabel: string): string | null {
  if (typeof raw !== "string" || raw.length === 0) return null;
  try {
    if (isGcmEncryptedText(raw)) {
      return decryptEncryptedText(parseEncryptedText(raw));
    }
    return decryptText(raw);
  } catch (err: unknown) {
    lifecycleLogger.warn("Failed to decrypt field during GDPR export", {
      contextLabel,
      error: err instanceof Error ? err.message : "unknown",
    });
    return null;
  }
}

function safeDecryptJson(raw: unknown, contextLabel: string): unknown {
  const decrypted = safeDecryptString(raw, contextLabel);
  if (decrypted === null) return null;
  try {
    return JSON.parse(decrypted) as unknown;
  } catch {
    return decrypted;
  }
}

function decryptMessageRow(row: Record<string, unknown>): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...row };
  if (typeof row.content === "string") {
    const decryptedContent = safeDecryptString(row.content, "message.content");
    copy.content = decryptedContent ?? "";
  }
  if (row.meta && typeof row.meta === "object" && !Array.isArray(row.meta)) {
    const metaCopy: Record<string, unknown> = { ...(row.meta as Record<string, unknown>) };
    if (typeof metaCopy.reasoning === "string" && metaCopy.reasoning.length > 0) {
      metaCopy.reasoning = safeDecryptString(metaCopy.reasoning, "message.meta.reasoning");
    }
    copy.meta = metaCopy;
  }
  return copy;
}

async function assertNotDeletingSoleActiveAdmin(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  targetProfiles: readonly ProfileLookupRow[]
): Promise<void> {
  const deletingActiveAdmins = targetProfiles.filter(
    (p) => p.rank === "admin" && p.is_blocked === false
  );
  if (deletingActiveAdmins.length === 0) {
    return;
  }

  const { data: activeAdmins, error } = await supabase
    .from("profiles")
    .select("id")
    .eq("rank", "admin")
    .eq("is_blocked", false);

  if (error) {
    throw new DatabaseError(`Failed to verify remaining admins: ${error.message}`);
  }

  const rows = Array.isArray(activeAdmins) ? activeAdmins : [];
  const deletingIds = new Set(deletingActiveAdmins.map((p) => p.id));
  const remaining = rows.filter((row) => !deletingIds.has(String((row as { id?: unknown }).id)));

  if (remaining.length <= 0) {
    throw new ForbiddenError("Cannot delete the sole active admin account");
  }
}

async function resolveProfilesToDelete(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  canonicalEmail: string,
  profileIds?: readonly string[]
): Promise<ProfileLookupRow[]> {
  const seen = new Map<string, ProfileLookupRow>();

  const collect = (rows: unknown) => {
    if (!Array.isArray(rows)) return;
    for (const raw of rows) {
      if (!raw || typeof raw !== "object") continue;
      const r = raw as Partial<ProfileLookupRow>;
      if (typeof r.id !== "string" || !r.id) continue;
      seen.set(r.id, {
        id: r.id,
        email: typeof r.email === "string" ? r.email : canonicalEmail,
        rank: typeof r.rank === "string" ? r.rank : "not_whitelisted",
        is_blocked: typeof r.is_blocked === "boolean" ? r.is_blocked : false,
      });
    }
  };

  if (profileIds && profileIds.length > 0) {
    const cleanIds = Array.from(new Set(profileIds.map((id) => id.trim()).filter(Boolean)));
    if (cleanIds.length > 0) {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, email, rank, is_blocked")
        .in("id", cleanIds);
      if (error) {
        throw new DatabaseError(`Failed to load target profiles: ${error.message}`);
      }
      collect(data);
    }
  }

  const { data: emailMatches, error: emailErr } = await supabase
    .from("profiles")
    .select("id, email, rank, is_blocked")
    .eq("email", canonicalEmail);
  if (emailErr) {
    throw new DatabaseError(`Failed to load user profile by email: ${emailErr.message}`);
  }
  collect(emailMatches);

  return Array.from(seen.values());
}

async function deleteRowsByEq(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  table: string,
  column: string,
  value: string
): Promise<number> {
  const res = await supabase
    .from(table as "files")
    .delete()
    .eq(column as "user_id", value)
    .select("id");
  if (res.error) {
    throw new DatabaseError(`Failed to delete from ${table}: ${toDbErrorMessage(res.error)}`);
  }
  return Array.isArray(res.data) ? res.data.length : 0;
}

async function deleteRowsByEqNoId(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  table: string,
  column: string,
  value: string
): Promise<number> {
  const res = await supabase
    .from(table as "daily_message_counts")
    .delete()
    .eq(column as "user_id", value)
    .select(column as "user_id");
  if (res.error) {
    throw new DatabaseError(`Failed to delete from ${table}: ${toDbErrorMessage(res.error)}`);
  }
  return Array.isArray(res.data) ? res.data.length : 0;
}

async function deleteRowsByIn(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  table: string,
  column: string,
  ids: readonly string[]
): Promise<number> {
  if (ids.length === 0) return 0;
  let total = 0;
  for (const batch of chunkArray(ids, DB_IN_BATCH_SIZE)) {
    const res = await supabase
      .from(table as "messages")
      .delete()
      .in(column as "conversation_id", batch)
      .select("id");
    if (res.error) {
      throw new DatabaseError(`Failed to delete from ${table}: ${toDbErrorMessage(res.error)}`);
    }
    total += Array.isArray(res.data) ? res.data.length : 0;
  }
  return total;
}

async function scanAndDeleteRedisPattern(
  redis: NonNullable<ReturnType<typeof getSharedRedis>>,
  pattern: string
): Promise<void> {
  let cursor: string | number = 0;
  let iterations = 0;

  while (iterations < REDIS_MAX_SCAN_ITERATIONS) {
    iterations += 1;
    const result = (await redis.scan(cursor, {
      match: pattern,
      count: REDIS_SCAN_COUNT,
    })) as [string | number, string[]];
    const nextCursor = result[0];
    const keys = result[1];

    if (Array.isArray(keys) && keys.length > 0) {
      for (const batch of chunkArray(keys, REDIS_DEL_BATCH_SIZE)) {
        if (batch.length > 0) {
          await redis.del(...batch);
        }
      }
    }

    cursor = nextCursor;
    if (String(nextCursor) === "0") {
      return;
    }
  }

  lifecycleLogger.warn("Redis SCAN hit iteration cap during account purge", {
    iterations: REDIS_MAX_SCAN_ITERATIONS,
  });
}

async function cleanupRedisForUser(canonicalEmail: string): Promise<void> {
  await Promise.all([
    invalidateConversationsCache(canonicalEmail),
    invalidateGemsCache(canonicalEmail),
  ]);

  const redis = getSharedRedis();
  if (!redis) return;

  try {
    await redis.del(
      `live:active:${canonicalEmail}`,
      `live:pending:${canonicalEmail}`,
      `cache:conversations:${canonicalEmail}`,
      `cache:gems:${canonicalEmail}`
    );

    const escaped = escapeRedisGlob(canonicalEmail);
    await scanAndDeleteRedisPattern(redis, `batch-gen:${escaped}:*`);
    await scanAndDeleteRedisPattern(redis, `rl:*:${escaped}`);

    // Match authRevocation.ts contract: epoch ms string/number with 31-day TTL (never r.incr)
    await redis.setex(`auth:version:${canonicalEmail}`, AUTH_VERSION_TTL_SECONDS, Date.now());
  } catch (err: unknown) {
    lifecycleLogger.warn("Redis cleanup encountered error during account purge", {
      userHash: anonymizeIdentifierForLog(canonicalEmail),
      error: err instanceof Error ? err.message : "unknown",
    });
  }
}

async function cleanupExternalFiles(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  canonicalEmail: string,
  conversationIds: readonly string[]
): Promise<{ storagePathsRemoved: number; geminiFilesDeleted: number }> {
  const bucketPaths = new Map<string, Set<string>>();
  const addPath = (bucket: string, rawPath: string | null | undefined) => {
    if (typeof rawPath !== "string") return;
    if (!isOwnedStoragePath(rawPath, canonicalEmail)) return;
    const clean = rawPath.trim();
    const existing = bucketPaths.get(bucket);
    if (existing) {
      existing.add(clean);
    } else {
      bucketPaths.set(bucket, new Set([clean]));
    }
  };

  const geminiFileNames = new Set<string>();

  const { data: fileRows, error: filesErr } = await supabase
    .from("files")
    .select("storage_path, bucket, gemini_file_name")
    .eq("user_id", canonicalEmail);
  if (filesErr) {
    throw new DatabaseError(`Failed to load user files for deletion: ${filesErr.message}`);
  }
  for (const row of (Array.isArray(fileRows) ? fileRows : []) as FileCleanupRow[]) {
    addPath(row.bucket?.trim() || "attachments", row.storage_path);
    if (typeof row.gemini_file_name === "string" && row.gemini_file_name.trim()) {
      geminiFileNames.add(row.gemini_file_name.trim());
    }
  }

  for (const batch of chunkArray(conversationIds, DB_IN_BATCH_SIZE)) {
    const { data: msgRows, error: msgErr } = await supabase
      .from("messages")
      .select("meta")
      .in("conversation_id", batch)
      .not("meta", "is", null);
    if (msgErr) {
      throw new DatabaseError(`Failed to load message storage refs: ${msgErr.message}`);
    }
    if (Array.isArray(msgRows)) {
      for (const row of msgRows) {
        const meta = (row as { meta?: unknown }).meta;
        for (const p of extractMessageImageStoragePaths(meta)) {
          addPath("attachments", p);
        }
      }
    }
  }

  let geminiFilesDeleted = 0;
  if (geminiFileNames.size > 0) {
    let ai: ReturnType<typeof getGenAIClient> | null = null;
    try {
      ai = getGenAIClient();
    } catch (err: unknown) {
      lifecycleLogger.warn("Gemini client unavailable during account purge", {
        error: err instanceof Error ? err.message : "unknown",
      });
    }
    if (ai) {
      for (const name of geminiFileNames) {
        try {
          await ai.files.delete({ name });
          geminiFilesDeleted += 1;
        } catch (err: unknown) {
          lifecycleLogger.warn("Failed to delete Gemini file during account purge", {
            error: err instanceof Error ? err.message : "unknown",
          });
        }
      }
    }
  }

  let storagePathsRemoved = 0;
  for (const [bucket, pathSet] of bucketPaths.entries()) {
    const paths = Array.from(pathSet);
    for (const batch of chunkArray(paths, STORAGE_REMOVE_BATCH_SIZE)) {
      try {
        const { error: rmErr } = await supabase.storage.from(bucket).remove(batch);
        if (rmErr) {
          lifecycleLogger.warn("Storage removal returned error during account purge", {
            bucket,
            count: batch.length,
            error: rmErr.message,
          });
        } else {
          storagePathsRemoved += batch.length;
        }
      } catch (err: unknown) {
        lifecycleLogger.warn("Storage removal threw during account purge", {
          bucket,
          count: batch.length,
          error: err instanceof Error ? err.message : "unknown",
        });
      }
    }
  }

  return { storagePathsRemoved, geminiFilesDeleted };
}

/**
 * Permanently purge all user-owned data across PostgreSQL (23 user-scoped tables),
 * Supabase Storage buckets (`attachments`, `vikini-attachments`), Gemini Files API, and Redis.
 *
 * Preserves immutable `admin_audit_logs`, `rank_configs`, `daily_ai_telemetry_rollups`,
 * and premade Gems/Personas (`is_premade = true`) while scrubbing former admin email PII.
 * Deletes `profiles` LAST so mid-flight failures remain safely retryable.
 */
export async function purgeUserAccountData(
  params: PurgeUserAccountParams
): Promise<PurgeUserAccountResult> {
  const canonicalEmail = normalizeEmail(params.userId);
  if (!canonicalEmail) {
    throw new ValidationError("Valid userId is required");
  }

  const supabase = getSupabaseAdmin();
  const targetProfiles = await resolveProfilesToDelete(supabase, canonicalEmail, params.profileIds);

  if (params.requireProfileRow && targetProfiles.length === 0) {
    throw new NotFoundError("User");
  }

  await assertNotDeletingSoleActiveAdmin(supabase, targetProfiles);

  const { data: convRows, error: convErr } = await supabase
    .from("conversations")
    .select("id")
    .eq("user_id", canonicalEmail);
  if (convErr) {
    throw new DatabaseError(`Failed to load user conversations: ${convErr.message}`);
  }
  const conversationIds = (Array.isArray(convRows) ? convRows : [])
    .map((r) => (r as { id?: unknown }).id)
    .filter((id): id is string => typeof id === "string" && id.length > 0);

  // Also include any orphaned story conversation IDs referencing user_id
  const { data: storyRows, error: storyErr } = await supabase
    .from("novelcrafter_stories")
    .select("conversation_id")
    .eq("user_id", canonicalEmail);
  if (storyErr) {
    throw new DatabaseError(`Failed to load user stories: ${storyErr.message}`);
  }
  const storyConvSet = new Set<string>(conversationIds);
  for (const r of Array.isArray(storyRows) ? storyRows : []) {
    const cid = (r as { conversation_id?: unknown }).conversation_id;
    if (typeof cid === "string" && cid.length > 0) {
      storyConvSet.add(cid);
    }
  }
  const allStoryConvIds = Array.from(storyConvSet);

  // Step 1: Cleanup external resources BEFORE deleting DB rows
  const { storagePathsRemoved, geminiFilesDeleted } = await cleanupExternalFiles(
    supabase,
    canonicalEmail,
    conversationIds
  );

  // Step 2: Delete DB rows strictly child-to-parent (profiles LAST)
  const deletedCounts: Record<string, number> = {};

  deletedCounts.novelcrafter_snapshots = await deleteRowsByIn(
    supabase,
    "novelcrafter_snapshots",
    "conversation_id",
    allStoryConvIds
  );
  deletedCounts.novelcrafter_history_cards = await deleteRowsByIn(
    supabase,
    "novelcrafter_history_cards",
    "conversation_id",
    allStoryConvIds
  );
  deletedCounts.novelcrafter_codex_entries = await deleteRowsByIn(
    supabase,
    "novelcrafter_codex_entries",
    "conversation_id",
    allStoryConvIds
  );
  deletedCounts.novelcrafter_chapters = await deleteRowsByIn(
    supabase,
    "novelcrafter_chapters",
    "conversation_id",
    allStoryConvIds
  );
  deletedCounts.novelcrafter_trash_items = await deleteRowsByEq(
    supabase,
    "novelcrafter_trash_items",
    "user_id",
    canonicalEmail
  );
  const deletedStoriesRes = await supabase
    .from("novelcrafter_stories")
    .delete()
    .eq("user_id", canonicalEmail)
    .select("conversation_id");
  if (deletedStoriesRes.error) {
    throw new DatabaseError(
      `Failed to delete from novelcrafter_stories: ${toDbErrorMessage(deletedStoriesRes.error)}`
    );
  }
  deletedCounts.novelcrafter_stories = Array.isArray(deletedStoriesRes.data)
    ? deletedStoriesRes.data.length
    : 0;

  deletedCounts.knowledge_chunks = await deleteRowsByEq(
    supabase,
    "knowledge_chunks",
    "user_id",
    canonicalEmail
  );
  deletedCounts.knowledge_documents = await deleteRowsByEq(
    supabase,
    "knowledge_documents",
    "user_id",
    canonicalEmail
  );
  deletedCounts.research_tasks = await deleteRowsByEq(
    supabase,
    "research_tasks",
    "user_id",
    canonicalEmail
  );
  deletedCounts.gem_runs = await deleteRowsByEq(supabase, "gem_runs", "user_id", canonicalEmail);
  deletedCounts.files = await deleteRowsByEq(supabase, "files", "user_id", canonicalEmail);

  deletedCounts.messages = await deleteRowsByIn(
    supabase,
    "messages",
    "conversation_id",
    conversationIds
  );
  deletedCounts.conversations = await deleteRowsByEq(
    supabase,
    "conversations",
    "user_id",
    canonicalEmail
  );
  deletedCounts.projects = await deleteRowsByEq(supabase, "projects", "user_id", canonicalEmail);

  // Custom gems only: delete gem_versions strictly for is_premade = false gems
  const { data: customGems, error: customGemsErr } = await supabase
    .from("gems")
    .select("id")
    .eq("user_id", canonicalEmail)
    .eq("is_premade", false);
  if (customGemsErr) {
    throw new DatabaseError(`Failed to load custom gems: ${customGemsErr.message}`);
  }
  const customGemIds = (Array.isArray(customGems) ? customGems : [])
    .map((g) => (g as { id?: unknown }).id)
    .filter((id): id is string => typeof id === "string" && id.length > 0);

  deletedCounts.gem_versions = await deleteRowsByIn(
    supabase,
    "gem_versions",
    "gem_id",
    customGemIds
  );
  deletedCounts.gems = await deleteRowsByIn(supabase, "gems", "id", customGemIds);

  // Scrub PII email attribution from surviving premade Gems and gem_versions
  const premadeGemsScrubRes = await supabase
    .from("gems")
    .update({ user_id: null })
    .eq("user_id", canonicalEmail)
    .eq("is_premade", true)
    .select("id");
  if (premadeGemsScrubRes.error) {
    throw new DatabaseError(
      `Failed to scrub premade gem attribution: ${toDbErrorMessage(premadeGemsScrubRes.error)}`
    );
  }
  const premadeGemVersionsScrubRes = await supabase
    .from("gem_versions")
    .update({ created_by: null })
    .eq("created_by", canonicalEmail)
    .select("id");
  if (premadeGemVersionsScrubRes.error) {
    throw new DatabaseError(
      `Failed to scrub gem version attribution: ${toDbErrorMessage(premadeGemVersionsScrubRes.error)}`
    );
  }

  // Delete custom personas (never delete premade/SYSTEM personas)
  const personasRes = await supabase
    .from("personas")
    .delete()
    .eq("user_id", canonicalEmail)
    .or("is_premade.is.null,is_premade.eq.false")
    .select("id");
  if (personasRes.error) {
    throw new DatabaseError(
      `Failed to delete from personas: ${toDbErrorMessage(personasRes.error)}`
    );
  }
  deletedCounts.personas = Array.isArray(personasRes.data) ? personasRes.data.length : 0;

  deletedCounts.daily_message_counts = await deleteRowsByEqNoId(
    supabase,
    "daily_message_counts",
    "user_id",
    canonicalEmail
  );
  deletedCounts.daily_live_usage = await deleteRowsByEqNoId(
    supabase,
    "daily_live_usage",
    "user_id",
    canonicalEmail
  );
  deletedCounts.daily_research_counts = await deleteRowsByEqNoId(
    supabase,
    "daily_research_counts",
    "user_id",
    canonicalEmail
  );
  deletedCounts.user_byok_keys = await deleteRowsByEqNoId(
    supabase,
    "user_byok_keys",
    "user_id",
    canonicalEmail
  );
  deletedCounts.user_prompt_studio_settings = await deleteRowsByEqNoId(
    supabase,
    "user_prompt_studio_settings",
    "user_id",
    canonicalEmail
  );

  // Step 3: Delete profiles row(s) LAST
  let deletedProfiles: ProfileLookupRow[] = [];
  if (targetProfiles.length > 0) {
    const profileIdsToDelete = targetProfiles.map((p) => p.id);
    const { data: removedProfiles, error: rmProfileErr } = await supabase
      .from("profiles")
      .delete()
      .in("id", profileIdsToDelete)
      .select("id, email, rank, is_blocked");
    if (rmProfileErr) {
      throw new DatabaseError(`Failed to remove profile: ${rmProfileErr.message}`);
    }
    deletedProfiles = (Array.isArray(removedProfiles) ? removedProfiles : []) as ProfileLookupRow[];
  } else {
    const { data: removedProfiles, error: rmProfileErr } = await supabase
      .from("profiles")
      .delete()
      .eq("email", canonicalEmail)
      .select("id, email, rank, is_blocked");
    if (rmProfileErr) {
      throw new DatabaseError(`Failed to remove profile: ${rmProfileErr.message}`);
    }
    deletedProfiles = (Array.isArray(removedProfiles) ? removedProfiles : []) as ProfileLookupRow[];
  }

  if (params.requireProfileRow && deletedProfiles.length === 0) {
    throw new NotFoundError("User");
  }
  deletedCounts.profiles = deletedProfiles.length;

  // Step 4: Purge Redis caches, quotas, live markers, and revoke active JWTs via epoch ms timestamp
  await cleanupRedisForUser(canonicalEmail);

  lifecycleLogger.info("Purged user account data", {
    userHash: anonymizeIdentifierForLog(canonicalEmail),
    deletedProfileCount: deletedProfiles.length,
    storagePathsRemoved,
    geminiFilesDeleted,
  });

  return {
    purged: true,
    canonicalEmail,
    deletedProfiles,
    deletedCounts,
    premadeAttributionScrubbed: {
      gems: Array.isArray(premadeGemsScrubRes.data) ? premadeGemsScrubRes.data.length : 0,
      gemVersions: Array.isArray(premadeGemVersionsScrubRes.data)
        ? premadeGemVersionsScrubRes.data.length
        : 0,
    },
    storagePathsRemoved,
    geminiFilesDeleted,
  };
}

function asRows(
  data: unknown,
  error: DbErrorLike | null,
  table: string
): Array<Record<string, unknown>> {
  if (error) {
    throw new DatabaseError(`Failed to export ${table}: ${error.message ?? "unknown"}`);
  }
  return Array.isArray(data) ? (data as Array<Record<string, unknown>>) : [];
}

/**
 * Export all user-owned data across 23 user-scoped tables in machine-readable JSON (GDPR Art. 20).
 * Decrypts chat messages and Novelcrafter encrypted JSON payloads; NEVER returns BYOK secrets or raw vectors.
 */
export async function exportUserAccountData(userId: string): Promise<UserAccountExportResponse> {
  const canonicalEmail = normalizeEmail(userId);
  if (!canonicalEmail) {
    throw new ValidationError("Valid userId is required");
  }

  const supabase = getSupabaseAdmin();

  const [
    profileRes,
    projectsRes,
    knowledgeDocsRes,
    gemsRes,
    gemRunsRes,
    personasRes,
    researchTasksRes,
    conversationsRes,
    storiesRes,
    promptStudioRes,
    trashRes,
    filesRes,
    dailyMsgRes,
    dailyLiveRes,
    dailyResearchRes,
    byokRes,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, email, rank, is_blocked, default_model, created_at, updated_at")
      .eq("email", canonicalEmail)
      .maybeSingle(),
    supabase
      .from("projects")
      .select("id, name, description, icon, color, embedding_model, created_at, updated_at")
      .eq("user_id", canonicalEmail),
    supabase
      .from("knowledge_documents")
      .select(
        "id, project_id, filename, mime_type, size_bytes, status, total_chunks, embedding_model, error_message, created_at, updated_at"
      )
      .eq("user_id", canonicalEmail),
    supabase
      .from("gems")
      .select(
        "id, name, description, icon, color, slug, is_premade, deleted_at, created_at, updated_at"
      )
      .eq("user_id", canonicalEmail)
      .eq("is_premade", false),
    supabase
      .from("gem_runs")
      .select("id, gem_id, conversation_id, language, system_mode, created_at")
      .eq("user_id", canonicalEmail),
    supabase
      .from("personas")
      .select(
        "id, name, description, custom_instructions, user_context, tone, use_emojis, use_headers_lists, icon, color, is_premade, created_at, updated_at"
      )
      .eq("user_id", canonicalEmail)
      .or("is_premade.is.null,is_premade.eq.false"),
    supabase
      .from("research_tasks")
      .select(
        "id, conversation_id, project_id, gem_id, agent_model, query, plan_text, report_text, status, error_message, created_at, updated_at"
      )
      .eq("user_id", canonicalEmail),
    supabase
      .from("conversations")
      .select(
        "id, title, model, gem_id, persona_id, project_id, parent_conversation_id, forked_from_message_id, last_message_preview, created_at, updated_at"
      )
      .eq("user_id", canonicalEmail)
      .order("created_at", { ascending: true }),
    supabase.from("novelcrafter_stories").select("*").eq("user_id", canonicalEmail),
    supabase
      .from("user_prompt_studio_settings")
      .select("settings_encrypted, version, created_at, updated_at")
      .eq("user_id", canonicalEmail)
      .maybeSingle(),
    supabase.from("novelcrafter_trash_items").select("*").eq("user_id", canonicalEmail),
    supabase
      .from("files")
      .select(
        "id, conversation_id, message_id, filename, kind, mime_type, size_bytes, bucket, storage_path, extracted_text, token_count, expires_at, created_at, updated_at"
      )
      .eq("user_id", canonicalEmail),
    supabase
      .from("daily_message_counts")
      .select("date, count")
      .eq("user_id", canonicalEmail)
      .order("date", { ascending: false }),
    supabase
      .from("daily_live_usage")
      .select("date, dictation_seconds, live_1_seconds, live_duplex_seconds, updated_at")
      .eq("user_id", canonicalEmail)
      .order("date", { ascending: false }),
    supabase
      .from("daily_research_counts")
      .select("date, count")
      .eq("user_id", canonicalEmail)
      .order("date", { ascending: false }),
    // Security invariant: NEVER select or export encrypted_key
    supabase
      .from("user_byok_keys")
      .select("provider, key_hint, created_at, updated_at")
      .eq("user_id", canonicalEmail),
  ]);

  if (profileRes.error) {
    throw new DatabaseError(`Failed to export profile: ${profileRes.error.message}`);
  }
  if (promptStudioRes.error) {
    throw new DatabaseError(
      `Failed to export user_prompt_studio_settings: ${promptStudioRes.error.message}`
    );
  }

  const projects = asRows(projectsRes.data, projectsRes.error, "projects");
  const knowledgeDocuments = asRows(
    knowledgeDocsRes.data,
    knowledgeDocsRes.error,
    "knowledge_documents"
  );
  const gemRows = asRows(gemsRes.data, gemsRes.error, "gems");
  const gemIds = gemRows
    .map((g) => g.id)
    .filter((id): id is string => typeof id === "string" && id.length > 0);

  const gemVersionsByGem = new Map<string, Array<Record<string, unknown>>>();
  for (const batch of chunkArray(gemIds, DB_IN_BATCH_SIZE)) {
    const gvRes = await supabase
      .from("gem_versions")
      .select("id, gem_id, version, instructions, created_at")
      .in("gem_id", batch)
      .order("version", { ascending: true });
    for (const gv of asRows(gvRes.data, gvRes.error, "gem_versions")) {
      const gid = typeof gv.gem_id === "string" ? gv.gem_id : "";
      const list = gemVersionsByGem.get(gid) ?? [];
      list.push(gv);
      gemVersionsByGem.set(gid, list);
    }
  }
  const gems = gemRows.map((g) => ({
    ...g,
    versions: gemVersionsByGem.get(typeof g.id === "string" ? g.id : "") ?? [],
  }));

  const gemRuns = asRows(gemRunsRes.data, gemRunsRes.error, "gem_runs");
  const personas = asRows(personasRes.data, personasRes.error, "personas");
  const researchTasks = asRows(researchTasksRes.data, researchTasksRes.error, "research_tasks");
  const conversationRows = asRows(conversationsRes.data, conversationsRes.error, "conversations");
  const conversationIds = conversationRows
    .map((c) => c.id)
    .filter((id): id is string => typeof id === "string" && id.length > 0);

  const messagesByConv = new Map<string, Array<Record<string, unknown>>>();
  for (const batch of chunkArray(conversationIds, DB_IN_BATCH_SIZE)) {
    const msgRes = await supabase
      .from("messages")
      .select("id, conversation_id, role, content, meta, created_at")
      .in("conversation_id", batch)
      .order("created_at", { ascending: true });
    for (const msg of asRows(msgRes.data, msgRes.error, "messages")) {
      const cid = typeof msg.conversation_id === "string" ? msg.conversation_id : "";
      const list = messagesByConv.get(cid) ?? [];
      list.push(decryptMessageRow(msg));
      messagesByConv.set(cid, list);
    }
  }

  const conversations = conversationRows.map((conversation) => ({
    conversation,
    messages: messagesByConv.get(typeof conversation.id === "string" ? conversation.id : "") ?? [],
  }));

  const storyRows = asRows(storiesRes.data, storiesRes.error, "novelcrafter_stories");
  const storyConvIds = storyRows
    .map((s) => s.conversation_id)
    .filter((id): id is string => typeof id === "string" && id.length > 0);

  const chaptersByStory = new Map<string, Array<Record<string, unknown>>>();
  const codexByStory = new Map<string, Array<Record<string, unknown>>>();
  const snapshotsByStory = new Map<string, Array<Record<string, unknown>>>();
  const historyByStory = new Map<string, Array<Record<string, unknown>>>();

  for (const batch of chunkArray(storyConvIds, DB_IN_BATCH_SIZE)) {
    const [chRes, cxRes, snRes, hiRes] = await Promise.all([
      supabase.from("novelcrafter_chapters").select("*").in("conversation_id", batch),
      supabase.from("novelcrafter_codex_entries").select("*").in("conversation_id", batch),
      supabase.from("novelcrafter_snapshots").select("*").in("conversation_id", batch),
      supabase.from("novelcrafter_history_cards").select("*").in("conversation_id", batch),
    ]);

    for (const ch of asRows(chRes.data, chRes.error, "novelcrafter_chapters")) {
      const cid = typeof ch.conversation_id === "string" ? ch.conversation_id : "";
      const list = chaptersByStory.get(cid) ?? [];
      list.push({
        id: ch.id,
        client_chapter_id: ch.client_chapter_id,
        sort_order: ch.sort_order,
        title: safeDecryptString(ch.title_encrypted, "chapter.title"),
        actTitle: safeDecryptString(ch.act_title_encrypted, "chapter.actTitle"),
        scenes: safeDecryptJson(ch.scenes_encrypted, "chapter.scenes"),
        extraInstructions: safeDecryptString(
          ch.extra_instructions_encrypted,
          "chapter.extraInstructions"
        ),
        summary: safeDecryptString(ch.summary_encrypted, "chapter.summary"),
        content: safeDecryptString(ch.content_encrypted, "chapter.content"),
        feedbackItems: safeDecryptJson(ch.feedback_items_encrypted, "chapter.feedbackItems"),
        version: ch.version,
        content_chars: ch.content_chars,
        created_at: ch.created_at,
        updated_at: ch.updated_at,
      });
      chaptersByStory.set(cid, list);
    }

    for (const cx of asRows(cxRes.data, cxRes.error, "novelcrafter_codex_entries")) {
      const cid = typeof cx.conversation_id === "string" ? cx.conversation_id : "";
      const list = codexByStory.get(cid) ?? [];
      list.push({
        id: cx.id,
        client_entry_id: cx.client_entry_id,
        entry_type: cx.entry_type,
        always_include: cx.always_include,
        visible_to_ai: cx.visible_to_ai,
        linked_chapter_id: cx.linked_chapter_id,
        sort_order: cx.sort_order,
        payload: safeDecryptJson(cx.payload_encrypted, "codex.payload"),
        created_at: cx.created_at,
        updated_at: cx.updated_at,
      });
      codexByStory.set(cid, list);
    }

    for (const sn of asRows(snRes.data, snRes.error, "novelcrafter_snapshots")) {
      const cid = typeof sn.conversation_id === "string" ? sn.conversation_id : "";
      const list = snapshotsByStory.get(cid) ?? [];
      list.push({
        id: sn.id,
        client_chapter_id: sn.client_chapter_id,
        client_snapshot_id: sn.client_snapshot_id,
        sort_order: sn.sort_order,
        label: safeDecryptString(sn.label_encrypted, "snapshot.label"),
        content: safeDecryptString(sn.content_encrypted, "snapshot.content"),
        word_count: sn.word_count,
        created_at: sn.created_at,
      });
      snapshotsByStory.set(cid, list);
    }

    for (const hi of asRows(hiRes.data, hiRes.error, "novelcrafter_history_cards")) {
      const cid = typeof hi.conversation_id === "string" ? hi.conversation_id : "";
      const list = historyByStory.get(cid) ?? [];
      list.push({
        id: hi.id,
        client_card_id: hi.client_card_id,
        client_chapter_id: hi.client_chapter_id,
        feature: hi.feature,
        sub_slot: hi.sub_slot,
        sub_label: hi.sub_label,
        action_label: hi.action_label,
        bible_target: hi.bible_target,
        model: hi.model,
        routed_model: hi.routed_model,
        finish_reason: hi.finish_reason,
        gem_name: hi.gem_name,
        persona_name: hi.persona_name,
        content: safeDecryptString(hi.content_encrypted, "history.content"),
        thinking: safeDecryptString(hi.thinking_encrypted, "history.thinking"),
        created_at: hi.created_at,
      });
      historyByStory.set(cid, list);
    }
  }

  const stories = storyRows.map((story) => {
    const cid = typeof story.conversation_id === "string" ? story.conversation_id : "";
    return {
      conversation_id: cid,
      selected_model: story.selected_model,
      active_chapter_id: story.active_chapter_id,
      is_story_bible_open: story.is_story_bible_open,
      routing: story.routing,
      version: story.version,
      content_chars: story.content_chars,
      storyBible: safeDecryptJson(story.story_bible_encrypted, "story.storyBible"),
      workshopChat: safeDecryptJson(story.workshop_chat_encrypted, "story.workshopChat"),
      plotMatrix: safeDecryptJson(story.plot_matrix_encrypted, "story.plotMatrix"),
      chapters: chaptersByStory.get(cid) ?? [],
      codexEntries: codexByStory.get(cid) ?? [],
      snapshots: snapshotsByStory.get(cid) ?? [],
      historyCards: historyByStory.get(cid) ?? [],
      created_at: story.created_at,
      updated_at: story.updated_at,
    };
  });

  const trashItems = asRows(trashRes.data, trashRes.error, "novelcrafter_trash_items").map((t) => ({
    id: t.id,
    conversation_id: t.conversation_id,
    item_type: t.item_type,
    item_subtype: t.item_subtype,
    original_item_id: t.original_item_id,
    word_count: t.word_count,
    title: safeDecryptString(t.title_encrypted, "trash.title"),
    preview: safeDecryptString(t.preview_encrypted, "trash.preview"),
    payload: safeDecryptJson(t.payload_encrypted, "trash.payload"),
    deleted_at: t.deleted_at,
    expires_at: t.expires_at,
  }));

  const rawPromptStudio = promptStudioRes.data as {
    settings_encrypted?: string;
    version?: number;
    created_at?: string;
    updated_at?: string;
  } | null;
  const promptStudioSettings = rawPromptStudio
    ? {
        version: rawPromptStudio.version ?? 1,
        settings: safeDecryptJson(rawPromptStudio.settings_encrypted, "promptStudio.settings"),
        created_at: rawPromptStudio.created_at ?? null,
        updated_at: rawPromptStudio.updated_at ?? null,
      }
    : null;

  const files = asRows(filesRes.data, filesRes.error, "files");
  const dailyMessageCounts = asRows(dailyMsgRes.data, dailyMsgRes.error, "daily_message_counts");
  const dailyLiveUsage = asRows(dailyLiveRes.data, dailyLiveRes.error, "daily_live_usage");
  const dailyResearchCounts = asRows(
    dailyResearchRes.data,
    dailyResearchRes.error,
    "daily_research_counts"
  );

  const byokRows = asRows(byokRes.data, byokRes.error, "user_byok_keys");
  const byokKeys = byokRows.map((row) => ({
    provider: typeof row.provider === "string" ? row.provider : "",
    key_hint: typeof row.key_hint === "string" ? row.key_hint : "",
    created_at: typeof row.created_at === "string" ? row.created_at : "",
    updated_at: typeof row.updated_at === "string" ? row.updated_at : "",
  }));

  return {
    schemaVersion: "vikini.gdpr-export.v1",
    exportedAt: new Date().toISOString(),
    dataSubjectId: canonicalEmail,
    profile: (profileRes.data as Record<string, unknown> | null) ?? null,
    projects,
    knowledgeDocuments,
    gems,
    gemRuns,
    personas,
    researchTasks,
    conversations,
    novelcrafter: {
      stories,
      promptStudioSettings,
      trashItems,
    },
    files,
    usage: {
      dailyMessageCounts,
      dailyLiveUsage,
      dailyResearchCounts,
    },
    byokKeys,
  };
}
