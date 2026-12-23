// /app/features/chat/components/ChatConversationView.tsx
"use client";

import React from "react";
import ChatMessagesArea from "./ChatMessagesArea";
import { useLanguage } from "../hooks/useLanguage";
import type { FrontendConversation } from "../hooks/useConversation";
import type { useTTS } from "../hooks/useTTS";
import type { useChatStreamController } from "./hooks/useChatStreamController";
import type { useImageGenController } from "./hooks/useImageGenController";
import type { useThinkingRegenerate } from "./hooks/useThinkingRegenerate";
import type { UseConversationBranchingReturn } from "./hooks/useConversationBranching";
import type { useCompareChatController } from "./hooks/useCompareChatController";

interface ChatConversationViewProps {
  chat: ReturnType<typeof useChatStreamController>;
  imageGen: ReturnType<typeof useImageGenController>;
  thinking: ReturnType<typeof useThinkingRegenerate>;
  branching: UseConversationBranchingReturn;
  compare?: ReturnType<typeof useCompareChatController>;
  currentConversation: FrontendConversation | undefined;
  parentConversation: FrontendConversation | null | undefined;
  contextMessagesCount: number;
  selectedConversationId: string | null;
  currentModel: string;
  openDeleteMessageModal: (messageId: string) => void;
  setSelectedConversationIdAndUrl: (id: string) => void;
  tts: ReturnType<typeof useTTS>;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
}

/** Active conversation: loading spinner and message list. */
export default function ChatConversationView({
  chat,
  imageGen,
  thinking,
  branching,
  compare,
  ...rest
}: ChatConversationViewProps) {
  const { t } = useLanguage();

  if (chat.loadingMessages) {
    return (
      <div className="max-w-3xl xl:max-w-[50rem] mx-auto w-full px-4 sm:px-6 md:px-8 py-8 flex flex-col items-center justify-center gap-4 min-h-[200px]">
        <div className="w-8 h-8 border-2 border-(--accent) border-t-transparent rounded-full animate-spin" />
        <span className="text-sm text-(--muted)">{t("loading")}</span>
      </div>
    );
  }

  return (
    <ChatMessagesArea
      {...rest}
      tRaw={t}
      renderedMessages={chat.renderedMessages}
      lowerThinkingLevel={thinking.lowerThinkingLevel}
      onRegenerateLowerThinking={thinking.handleRegenerateWithLowerThinking}
      regenerating={chat.regenerating}
      isStreaming={chat.isStreaming}
      streamingAssistant={chat.streamingAssistant}
      streamingThinking={chat.streamingThinking}
      streamingThinkingStats={chat.streamingThinkingStats}
      streamingLocalProgress={chat.streamingLocalProgress}
      streamingActivity={chat.streamingActivity}
      streamingSources={chat.streamingSources}
      streamingRagSources={chat.streamingRagSources}
      streamingUrlContext={chat.streamingUrlContext}
      streamingAutoRoute={chat.streamingAutoRoute}
      streamingGeneratedImages={chat.streamingGeneratedImages}
      branchingMessageId={branching.branchingMessageId}
      handleBranchMessage={branching.handleBranchMessage}
      handleRegenerate={chat.handleRegenerate}
      handleContinue={chat.handleContinue}
      retrySave={chat.retrySave}
      handleEdit={chat.handleEdit}
      handleImageRegenerate={imageGen.handleImageRegenerate}
      handleImageEdit={imageGen.handleImageEdit}
      lastGeneratedImage={imageGen.lastGeneratedImage}
      studioGeneratingStatus={t("studioGeneratingStatus")}
      compareTurn={compare?.compareTurn}
      onStopCompareCandidate={compare?.stopCandidate}
      onStopCompareAll={compare?.stopAll}
      onChooseCompareWinner={compare?.chooseWinner}
      onDismissCompare={compare?.dismissCompare}
    />
  );
}
