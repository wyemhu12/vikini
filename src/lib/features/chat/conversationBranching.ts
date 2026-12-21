// /lib/features/chat/conversationBranching.ts
// Conversation branching logic preserving bounded KV context history with isContextOnly metadata.

import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { invalidateConversationsCache } from "@/lib/core/cache";
import { decryptText } from "@/lib/core/encryption";
import { DatabaseError, ForbiddenError, NotFoundError } from "@/lib/utils/errors";
import { getConversationSafe, mapConversationRow, type Conversation } from "./conversationQueries";

const MAX_BRANCH_MESSAGES = 500;
const BRANCH_INSERT_BATCH_SIZE = 100;

interface BranchSourceMessage {
  role: string;
  content: string | null;
  meta: unknown;
  created_at: string | null;
}

async function resolveBranchTurnWindow(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  sourceConversationId: string,
  targetMsg: { role: string; created_at: string | null }
): Promise<{ cutoffTimestamp: string | null; turnStartTimestamp: string | null }> {
  let cutoffTimestamp = targetMsg.created_at;
  let turnStartTimestamp = targetMsg.created_at;

  if (targetMsg.role === "assistant") {
    const { data: precedingUserMsg } = await supabase
      .from("messages")
      .select("id, role, created_at")
      .eq("conversation_id", sourceConversationId)
      .eq("role", "user")
      .lte("created_at", targetMsg.created_at)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (precedingUserMsg?.created_at) {
      turnStartTimestamp = precedingUserMsg.created_at;
    }
  } else if (targetMsg.role === "user") {
    const { data: nextAssistantMsg } = await supabase
      .from("messages")
      .select("id, role, created_at")
      .eq("conversation_id", sourceConversationId)
      .gt("created_at", targetMsg.created_at)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (nextAssistantMsg?.role === "assistant" && nextAssistantMsg.created_at) {
      cutoffTimestamp = nextAssistantMsg.created_at;
    }
  }

  return { cutoffTimestamp, turnStartTimestamp };
}

function deriveBranchTitleAndPreview(
  sourceConvo: Conversation,
  sourceMessages: BranchSourceMessage[],
  turnStartTimestamp: string | null,
  titlePrefix: string
): { newTitle: string; previewText: string | null } {
  let newTitle = `${titlePrefix} ${sourceConvo.title}`.trim();
  let previewText = sourceConvo.lastMessagePreview;

  if (sourceMessages.length > 0) {
    const visibleMsgs = sourceMessages.filter(
      (m) => (m.created_at ?? "") >= (turnStartTimestamp ?? "")
    );

    const questionMsg = visibleMsgs.find((m) => m.role === "user");
    if (questionMsg?.content) {
      try {
        const decryptedQ = decryptText(questionMsg.content);
        if (decryptedQ && decryptedQ.trim()) {
          const firstLine = decryptedQ.trim().split("\n")[0]?.trim();
          if (firstLine) {
            const shortQ = firstLine.length > 45 ? `${firstLine.slice(0, 45)}...` : firstLine;
            newTitle = `${titlePrefix} ${shortQ}`;
          }
        }
      } catch {
        // keep default newTitle
      }
    }

    const lastVis = visibleMsgs[visibleMsgs.length - 1];
    if (lastVis?.content) {
      try {
        const decryptedAns = decryptText(lastVis.content);
        if (decryptedAns) {
          previewText = decryptedAns.slice(0, 80);
        }
      } catch {
        // keep default preview
      }
    }
  }

  return { newTitle, previewText };
}

/**
 * Branch a conversation from a specific message node into a new conversation.
 * Keeps only the target turn visible to the user while preserving older history with
 * `isContextOnly: true` for AI prompt context.
 */
export async function branchConversation(
  userId: string,
  sourceConversationId: string,
  messageId: string,
  titlePrefix = "[Nhánh]"
): Promise<Conversation> {
  const supabase = getSupabaseAdmin();

  const sourceConvo = await getConversationSafe(sourceConversationId);
  if (!sourceConvo) {
    throw new NotFoundError("Conversation");
  }
  if (sourceConvo.userId !== userId) {
    throw new ForbiddenError("You do not have access to this conversation");
  }

  const { data: targetMsg, error: targetMsgErr } = await supabase
    .from("messages")
    .select("id, role, content, meta, created_at")
    .eq("id", messageId)
    .eq("conversation_id", sourceConversationId)
    .maybeSingle();

  if (targetMsgErr) {
    throw new DatabaseError(`Failed to fetch target message: ${targetMsgErr.message}`);
  }
  if (!targetMsg) {
    throw new NotFoundError("Message");
  }

  const { cutoffTimestamp, turnStartTimestamp } = await resolveBranchTurnWindow(
    supabase,
    sourceConversationId,
    targetMsg
  );

  const { data: rawSourceMessages, error: msgsErr } = await supabase
    .from("messages")
    .select("role, content, meta, created_at")
    .eq("conversation_id", sourceConversationId)
    .lte("created_at", cutoffTimestamp)
    .order("created_at", { ascending: false })
    .limit(MAX_BRANCH_MESSAGES);

  if (msgsErr) {
    throw new DatabaseError(`Failed to fetch source messages: ${msgsErr.message}`);
  }

  const sourceMessages = ((rawSourceMessages || []) as BranchSourceMessage[]).toReversed();
  const { newTitle, previewText } = deriveBranchTitleAndPreview(
    sourceConvo,
    sourceMessages,
    turnStartTimestamp,
    titlePrefix
  );

  const insertPayload: Record<string, unknown> = {
    user_id: userId,
    title: newTitle,
    model: sourceConvo.model,
    gem_id: sourceConvo.gemId,
    persona_id: sourceConvo.personaId,
    project_id: sourceConvo.projectId,
    parent_conversation_id: sourceConversationId,
    forked_from_message_id: messageId,
    last_message_preview: previewText,
  };

  const { data: newConvoRow, error: createConvoErr } = await supabase
    .from("conversations")
    .insert(insertPayload)
    .select("*,gems(name,icon,color),personas(name,icon,color)")
    .single();

  if (createConvoErr || !newConvoRow) {
    throw new DatabaseError(
      `Failed to create branched conversation: ${createConvoErr?.message || "Unknown error"}`
    );
  }

  const newConvo = mapConversationRow(newConvoRow);
  if (!newConvo) {
    throw new DatabaseError("Failed to map created conversation");
  }

  if (sourceMessages.length > 0) {
    const messagesToInsert = sourceMessages.map((msg) => {
      const isOlderContext = (msg.created_at ?? "") < (turnStartTimestamp ?? "");
      const existingMeta =
        msg.meta && typeof msg.meta === "object" ? (msg.meta as Record<string, unknown>) : {};

      return {
        conversation_id: newConvo.id,
        role: msg.role,
        content: msg.content,
        meta: {
          ...existingMeta,
          ...(isOlderContext ? { isContextOnly: true } : {}),
        },
        created_at: msg.created_at,
      };
    });

    for (let i = 0; i < messagesToInsert.length; i += BRANCH_INSERT_BATCH_SIZE) {
      const batch = messagesToInsert.slice(i, i + BRANCH_INSERT_BATCH_SIZE);
      const { error: insertMsgsErr } = await supabase.from("messages").insert(batch);

      if (insertMsgsErr) {
        throw new DatabaseError(
          `Failed to copy messages to branched conversation: ${insertMsgsErr.message}`
        );
      }
    }
  }

  try {
    await invalidateConversationsCache(userId);
  } catch {
    // Non-fatal cache invalidation error
  }

  return newConvo;
}
