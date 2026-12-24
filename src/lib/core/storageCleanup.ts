import type { SupabaseClient } from "@supabase/supabase-js";
import { logger } from "@/lib/utils/logger";

const storageLogger = logger.withContext("storageCleanup");

interface MessageImageMetaShape {
  attachment?: { storagePath?: string | null } | null;
  svgAsset?: { storagePath?: string | null } | null;
  sourceAsset?: { storagePath?: string | null } | null;
  layers?: Array<{ storagePath?: string | null } | null> | null;
  generatedImages?: Array<{ storagePath?: string | null } | null> | null;
}

const SHARED_REF_OR_FILTER =
  "meta->attachment->>storagePath.not.is.null,meta->svgAsset->>storagePath.not.is.null,meta->sourceAsset->>storagePath.not.is.null,meta->layers.not.is.null,meta->generatedImages.not.is.null";

/**
 * Extracts and deduplicates all Storage paths referenced by a Studio/Gallery/Chat message meta
 * (primary attachment, layered SVG, layer stack PNGs, copied sourceAsset, and generatedImages[]).
 */
export function extractMessageImageStoragePaths(meta: unknown): string[] {
  if (!meta || typeof meta !== "object") return [];
  const m = meta as MessageImageMetaShape;
  const collected: string[] = [];
  const seen = new Set<string>();

  const pushPath = (candidate: unknown) => {
    if (typeof candidate !== "string") return;
    const trimmed = candidate.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      collected.push(trimmed);
    }
  };

  pushPath(m.attachment?.storagePath);
  pushPath(m.svgAsset?.storagePath);
  pushPath(m.sourceAsset?.storagePath);
  if (Array.isArray(m.layers)) {
    for (const layer of m.layers) {
      pushPath(layer?.storagePath);
    }
  }
  if (Array.isArray(m.generatedImages)) {
    for (const img of m.generatedImages) {
      pushPath(img?.storagePath);
    }
  }

  return collected;
}

/**
 * Scans all remaining messages owned by `userId` and returns only candidate Storage paths
 * that are no longer referenced anywhere (e.g. after conversation branching).
 * Fail-closed: returns `[]` if the scan errors or hits the pagination cap.
 */
export async function filterUnreferencedUserStoragePaths(
  supabase: SupabaseClient,
  userId: string,
  candidatePaths: readonly string[]
): Promise<string[]> {
  const uniqueCandidates = Array.from(
    new Set(candidatePaths.map((p) => p.trim()).filter((p) => p.length > 0))
  );
  if (uniqueCandidates.length === 0) return [];

  const PAGE_SIZE = 1000;
  const MAX_PAGES = 20;
  const targetPaths = new Set(uniqueCandidates);
  const referencedPaths = new Set<string>();
  let scanComplete = false;

  try {
    for (let page = 0; page < MAX_PAGES; page++) {
      const offset = page * PAGE_SIZE;
      const { data: refRows, error: refErr } = await supabase
        .from("messages")
        .select("meta, conversations!messages_conversation_id_fkey!inner(user_id)")
        .eq("conversations.user_id", userId)
        .not("meta", "is", null)
        .or(SHARED_REF_OR_FILTER)
        .order("id", { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);

      if (refErr) {
        storageLogger.warn(
          { userId, err: refErr },
          "Failed to scan shared image references before storage cleanup"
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
    storageLogger.warn(
      { userId, err: scanErr },
      "Unexpected error scanning shared image references"
    );
  }

  if (!scanComplete) {
    storageLogger.warn(
      { userId, count: uniqueCandidates.length },
      "Skipping storage cleanup: shared image reference scan incomplete"
    );
    return [];
  }

  return uniqueCandidates.filter((p) => !referencedPaths.has(p));
}

/**
 * Safely removes storage paths belonging to the specified user from the 'attachments' bucket.
 * Rejects paths that do not start with `${userId}/` or contain directory traversal `..`.
 */
export async function removeOwnedStoragePaths(
  supabase: SupabaseClient,
  userId: string,
  paths: (string | null | undefined)[]
): Promise<void> {
  if (!paths || paths.length === 0) return;

  const prefix = `${userId}/`;
  const validPaths: string[] = [];

  for (const rawPath of paths) {
    if (!rawPath || typeof rawPath !== "string") continue;
    const cleanPath = rawPath.trim();

    // Check directory traversal
    if (cleanPath.includes("..") || cleanPath.startsWith("../") || cleanPath.includes("/../")) {
      storageLogger.warn(
        { userId, path: cleanPath },
        "Rejected storage cleanup path containing path traversal"
      );
      continue;
    }

    // Verify ownership prefix
    if (!cleanPath.startsWith(prefix)) {
      storageLogger.warn(
        { userId, path: cleanPath },
        "Rejected storage cleanup path not matching user prefix"
      );
      continue;
    }

    validPaths.push(cleanPath);
  }

  if (validPaths.length > 0) {
    storageLogger.info({ count: validPaths.length, userId }, "Removing owned storage files");
    const { error } = await supabase.storage.from("attachments").remove(validPaths);
    if (error) {
      storageLogger.error({ error: error.message, userId }, "Failed to remove files from storage");
    }
  }
}
