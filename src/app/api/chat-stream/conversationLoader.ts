// /app/api/chat-stream/conversationLoader.ts

import { CONVERSATION_DEFAULTS, MODEL_IDS } from "@/lib/utils/constants";
import { DEFAULT_MODEL, normalizeModelForApi, getModelTokenLimit } from "@/lib/core/modelRegistry";
import { getConversation, saveConversation } from "@/lib/features/chat/conversations";
import { AppError, NotFoundError, ValidationError } from "@/lib/utils/errors";
import {
  deleteLastAssistantMessage,
  deleteMessagesIncludingAndAfter,
  deleteMessageByClientMessageId,
} from "@/lib/features/chat/messages";
import { coreLogger, type ConversationContext } from "./chatStreamHelpers";

import { resolveOverrideModelParams } from "./compareOverrides";

export async function loadOrCreateConversation(
  userId: string,
  conversationIdRaw: string | null | undefined,
  defaultModel?: string | null,
  overrideModel?: string,
  requireExisting?: boolean
): Promise<ConversationContext> {
  let convo: import("@/lib/features/chat/conversations").Conversation | null = null;
  const requestedConversationId = conversationIdRaw || null;

  if (requireExisting && !requestedConversationId) {
    throw new ValidationError("conversationId is required for ephemeral requests");
  }

  if (requestedConversationId) {
    try {
      convo = await getConversation(requestedConversationId);
      if (convo && convo.userId !== userId) {
        throw new NotFoundError("Conversation");
      }
      if (
        convo &&
        (convo.model === MODEL_IDS.NOVELCRAFTER || convo.model === MODEL_IDS.IMAGE_STUDIO)
      ) {
        throw new ValidationError("Studio conversations cannot be used in chat-stream");
      }
    } catch (err) {
      if (err instanceof AppError) throw err;
      if (requireExisting) throw err;
      convo = null;
    }
  }

  if (requireExisting && !convo) {
    throw new NotFoundError("Conversation");
  }

  let createdConversation: import("@/lib/features/chat/conversations").Conversation | null = null;
  if (!convo) {
    try {
      const normalizedDefault =
        typeof defaultModel === "string" && defaultModel.trim() ? defaultModel.trim() : undefined;
      convo = await saveConversation(userId, {
        title: CONVERSATION_DEFAULTS.TITLE,
        ...(normalizedDefault ? { model: normalizedDefault } : {}),
      });
      createdConversation = convo;
    } catch (e) {
      if (e instanceof AppError) throw e;
      const error = e as Error;
      throw new Error(error?.message || "Failed to create conversation");
    }
  }

  if (!convo) {
    throw new Error("Conversation missing");
  }

  const conversationId = convo.id;
  if (!conversationId) {
    throw new Error("Conversation missing id");
  }

  const isNew = Boolean(createdConversation);
  const isUntitled =
    convo.title === CONVERSATION_DEFAULTS.TITLE ||
    convo.title === CONVERSATION_DEFAULTS.TITLE.toLowerCase();
  const shouldGenerateTitle = isNew || isUntitled;

  const resolvedModel = overrideModel
    ? resolveOverrideModelParams(overrideModel)
    : (() => {
        const requested = convo.model || defaultModel || DEFAULT_MODEL;
        return {
          requestedModel: requested,
          model: normalizeModelForApi(requested),
          modelLimitTokens: getModelTokenLimit(requested),
        };
      })();

  return {
    conversation: convo,
    conversationId,
    isNew,
    isUntitled,
    shouldGenerateTitle,
    requestedModel: resolvedModel.requestedModel,
    model: resolvedModel.model,
    modelLimitTokens: resolvedModel.modelLimitTokens,
  };
}

export async function handleMessageTruncation(
  userId: string,
  conversationId: string,
  truncateMessageId: string | null | undefined,
  regenerate: boolean | undefined,
  truncateClientMessageId?: string | null | undefined
): Promise<void> {
  if (truncateMessageId) {
    try {
      await deleteMessagesIncludingAndAfter(userId, conversationId, truncateMessageId);
    } catch (e) {
      coreLogger.error("Failed to truncate messages:", e);
    }
  } else if (truncateClientMessageId) {
    try {
      await deleteMessageByClientMessageId(userId, conversationId, truncateClientMessageId);
    } catch (e) {
      coreLogger.error("Failed to truncate by clientMessageId:", e);
    }
  } else if (regenerate) {
    try {
      await deleteLastAssistantMessage(userId, conversationId);
    } catch {
      // ignore
    }
  }
}
