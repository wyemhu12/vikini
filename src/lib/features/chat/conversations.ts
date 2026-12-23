// /lib/features/chat/conversations.ts
// Stable public facade for conversation CRUD, branching, and DB-first multi-asset deletion.

import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { invalidateConversationsCache } from "@/lib/core/cache";
import {
  extractMessageImageStoragePaths,
  filterUnreferencedUserStoragePaths,
  removeOwnedStoragePaths,
} from "@/lib/core/storageCleanup";
import { deleteFilesByConversation } from "@/lib/features/files/fileService.server";
import { DatabaseError, ForbiddenError, NotFoundError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import { getConversationSafe } from "./conversationQueries";

const convoLogger = logger.withContext("conversations");

export {
  DEFAULT_MODEL,
  AVAILABLE_MODELS,
  mapConversationRow,
  getConversationSafe,
  getConversation,
  getUserConversations,
  getUserConversationsPaginated,
  assertConversationOwner,
  type Conversation,
  type ListConversationsOptions,
  type PaginatedConversations,
} from "./conversationQueries";

export {
  saveConversation,
  updateConversation,
  setConversationGem,
  setConversationPersona,
  setConversationModel,
  setConversationProject,
  renameConversation,
  updateConversationTitle,
  setConversationAutoTitle,
  touchConversationAfterCompareCommit,
  type ConversationUpdatePatch,
} from "./conversationMutations";

export { branchConversation } from "./conversationBranching";

export async function deleteConversation(
  userId: string,
  conversationId: string
): Promise<{ ok: boolean }> {
  const supabase = getSupabaseAdmin();

  const current = await getConversationSafe(conversationId);
  if (!current) throw new NotFoundError("Conversation");
  if (current.userId !== userId) throw new ForbiddenError();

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

  try {
    await deleteFilesByConversation(userId, conversationId);
  } catch {
    /* file cleanup is best-effort */
  }

  const { error } = await supabase.from("conversations").delete().eq("id", conversationId);
  if (error) throw new DatabaseError(`deleteConversation failed: ${error.message}`);

  if (imagePathsToCleanup.length > 0) {
    const unreferencedPaths = await filterUnreferencedUserStoragePaths(
      supabase,
      userId,
      imagePathsToCleanup
    );
    if (unreferencedPaths.length > 0) {
      try {
        await removeOwnedStoragePaths(supabase, userId, unreferencedPaths);
      } catch (cleanupErr: unknown) {
        convoLogger.warn("Best-effort storage cleanup failed:", cleanupErr);
      }
    }
  }

  await invalidateConversationsCache(userId);
  return { ok: true };
}
