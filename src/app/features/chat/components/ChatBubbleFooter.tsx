// /app/features/chat/components/ChatBubbleFooter.tsx
"use client";

import React from "react";
import MessageActions, { type MessageActionsProps } from "./MessageActions";
import TokenBadge from "./TokenBadge";
import type { MessageMeta } from "./ChatBubble";

export interface ChatBubbleFooterProps {
  isBot: boolean;
  isLoading: boolean;
  isEditing: boolean;
  isImageGen: boolean;
  meta?: MessageMeta;
  actionsProps: Omit<MessageActionsProps, "trailingSlot">;
}

/**
 * Unified message footer combining MessageActions (left) and TokenBadge (right),
 * with a right-aligned fallback when actions are hidden (e.g. image_gen messages).
 */
export function ChatBubbleFooter({
  isBot,
  isLoading,
  isEditing,
  isImageGen,
  meta,
  actionsProps,
}: ChatBubbleFooterProps) {
  const tokenBadge =
    isBot && !isLoading && meta?.totalTokenCount ? (
      <TokenBadge
        totalTokenCount={meta.totalTokenCount}
        promptTokenCount={meta.promptTokenCount}
        candidatesTokenCount={meta.candidatesTokenCount}
        thoughtsTokenCount={meta.thoughtsTokenCount}
      />
    ) : null;

  const showActions = !isLoading && !isEditing && !isImageGen;

  if (showActions) {
    return <MessageActions {...actionsProps} trailingSlot={tokenBadge} />;
  }

  if (tokenBadge) {
    return <div className="mt-2 flex w-full justify-end">{tokenBadge}</div>;
  }

  return null;
}
