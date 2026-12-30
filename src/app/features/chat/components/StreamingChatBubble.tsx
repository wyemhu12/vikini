"use client";

import React from "react";
import ChatBubble from "./ChatBubble";
import { useChatStreamStore } from "@/lib/features/chat/chatStreamStore";

export interface StreamingChatBubbleProps {
  currentConversationModel?: string | null;
  currentModel: string;
}

/**
 * Isolated subscriber for high-frequency streaming chat tokens and status updates (D4-F01).
 * Intentionally NOT wrapped in `.chat-message-cv` so active height growth never triggers containment jumps.
 */
export const StreamingChatBubble = React.memo(function StreamingChatBubble({
  currentConversationModel,
  currentModel,
}: StreamingChatBubbleProps) {
  const streamingAssistant = useChatStreamStore((s) => s.streamingAssistant);
  const streamingThinking = useChatStreamStore((s) => s.streamingThinking);
  const streamingThinkingStats = useChatStreamStore((s) => s.streamingThinkingStats);
  const streamingLocalProgress = useChatStreamStore((s) => s.streamingLocalProgress);
  const streamingActivity = useChatStreamStore((s) => s.streamingActivity);
  const streamingSources = useChatStreamStore((s) => s.streamingSources);
  const streamingRagSources = useChatStreamStore((s) => s.streamingRagSources);
  const streamingUrlContext = useChatStreamStore((s) => s.streamingUrlContext);
  const streamingAutoRoute = useChatStreamStore((s) => s.streamingAutoRoute);
  const streamingGeneratedImages = useChatStreamStore((s) => s.streamingGeneratedImages);

  const shouldRender =
    streamingAssistant !== null ||
    Boolean(streamingThinking) ||
    Boolean(streamingLocalProgress) ||
    Boolean(streamingActivity) ||
    streamingGeneratedImages.length > 0;

  if (!shouldRender) return null;

  return (
    <ChatBubble
      message={{
        id: "streaming-assistant",
        role: "assistant",
        content: streamingAssistant || "",
        sources: streamingSources,
        urlContext: streamingUrlContext,
        meta: {
          model: streamingAutoRoute?.routedModel || currentConversationModel || currentModel,
          ...(streamingAutoRoute ? { autoRoute: streamingAutoRoute } : {}),
          ...(streamingThinking ? { reasoning: streamingThinking } : {}),
          ...(streamingThinkingStats ? { thinkingStats: streamingThinkingStats } : {}),
          ...(streamingLocalProgress ? { localProgress: streamingLocalProgress } : {}),
          ...(streamingActivity ? { streamActivity: streamingActivity } : {}),
          ...(streamingGeneratedImages.length > 0
            ? { generatedImages: streamingGeneratedImages }
            : {}),
          ...(streamingRagSources.length > 0 ? { ragSources: streamingRagSources } : {}),
        },
      }}
      isLastAssistant={true}
      isStreaming={true}
    />
  );
});

export default StreamingChatBubble;
