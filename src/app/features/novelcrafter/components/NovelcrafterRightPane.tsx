// /app/features/novelcrafter/components/NovelcrafterRightPane.tsx
"use client";

import React, { useEffect, useRef, useState } from "react";
import { MessagesSquare, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import type { CodexEntry, WorkshopChatMessage } from "@/lib/features/novelcrafter/codexSchemas";
import type { WorkshopContextSelection } from "@/lib/features/novelcrafter/workshopChatPrompt";
import type { SendWorkshopMessageOptions } from "../hooks/useWorkshopChatStream";
import type {
  NovelcrafterBibleTarget,
  NovelcrafterChapter,
  NovelcrafterHistoryCard,
  StoryBible,
} from "@/lib/features/novelcrafter/types";
import { useLanguage } from "../../chat/hooks/useLanguage";
import NovelcrafterHistoryPane from "./NovelcrafterHistoryPane";
import NovelcrafterWorkshopChatPane from "./NovelcrafterWorkshopChatPane";

export type NovelcrafterRightPaneTab = "history" | "chat";

export interface NovelcrafterRightPaneProps {
  storyId?: string | null;
  isOneShotUi?: boolean;
  historyCards: NovelcrafterHistoryCard[];
  historyRevealNonce?: number;
  activeChapter: NovelcrafterChapter;
  chapters: readonly NovelcrafterChapter[];
  storyBible: StoryBible;
  previousChapterSummaries: string;
  isStreamingHistory: boolean;
  hasActiveSelection: boolean;
  isLoadLocked?: boolean;
  onAppendToChapter: (text: string) => void;
  onReplaceSelection: (text: string) => void;
  onApplyToBible: (target: NovelcrafterBibleTarget, text: string) => void;
  onDeleteCard: (cardId: string) => void;
  onClearAllCards: () => void;
  composer: React.ReactNode;
  workshopMessages: readonly WorkshopChatMessage[];
  isWorkshopStreaming: boolean;
  workshopStreamingText: string;
  workshopStreamingThinking: string;
  onSendWorkshopMessage: (
    text: string,
    selection: WorkshopContextSelection,
    sendOpts?: SendWorkshopMessageOptions
  ) => Promise<boolean> | void;
  onStopWorkshopStream: () => void;
  onClearWorkshopMessages: () => void;
  onDeleteWorkshopMessage?: (messageId: string) => void;
  onReplaceWorkshopMessages?: (nextMessages: WorkshopChatMessage[]) => void;
  onUpsertCodexEntry: (entry: CodexEntry) => void;
  onPushToBeats: (text: string) => void;
  onInsertToDraft: (text: string) => void;
  onOpenLiveBrainstorm?: () => void;
  isInSheet?: boolean;
}

export default function NovelcrafterRightPane({
  storyId = null,
  isOneShotUi = false,
  historyCards,
  historyRevealNonce = 0,
  activeChapter,
  chapters,
  storyBible,
  previousChapterSummaries,
  isStreamingHistory,
  hasActiveSelection,
  isLoadLocked = false,
  onAppendToChapter,
  onReplaceSelection,
  onApplyToBible,
  onDeleteCard,
  onClearAllCards,
  composer,
  workshopMessages,
  isWorkshopStreaming,
  workshopStreamingText,
  workshopStreamingThinking,
  onSendWorkshopMessage,
  onStopWorkshopStream,
  onClearWorkshopMessages,
  onDeleteWorkshopMessage,
  onReplaceWorkshopMessages,
  onUpsertCodexEntry,
  onPushToBeats,
  onInsertToDraft,
  onOpenLiveBrainstorm,
  isInSheet = false,
}: NovelcrafterRightPaneProps) {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<NovelcrafterRightPaneTab>("history");
  const tabRefs = useRef<Partial<Record<NovelcrafterRightPaneTab, HTMLButtonElement | null>>>({});

  useEffect(() => {
    if (historyRevealNonce > 0) {
      setActiveTab("history");
    }
  }, [historyRevealNonce]);

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Home" || e.key === "End") {
      e.preventDefault();
      const next: NovelcrafterRightPaneTab =
        e.key === "Home"
          ? "history"
          : e.key === "End"
            ? "chat"
            : activeTab === "history"
              ? "chat"
              : "history";
      setActiveTab(next);
      tabRefs.current[next]?.focus();
    }
  };

  return (
    <aside
      aria-label={t(
        activeTab === "history" ? "novelcrafterHistoryTitle" : "novelcrafterWorkshopTitle"
      )}
      data-testid="novelcrafter-right-pane"
      className={cn(
        "w-full bg-(--surface) flex flex-col min-h-0",
        isInSheet ? "flex-1" : "shrink-0 h-full md:w-80 lg:w-[340px] border-l border-(--line)"
      )}
    >
      <div
        role="tablist"
        aria-label={t("novelcrafterHistoryTitle")}
        className={cn(
          "px-2 py-2 border-b border-(--line) flex items-center gap-1 shrink-0",
          isInSheet && "pr-12"
        )}
      >
        <button
          ref={(el) => {
            tabRefs.current.history = el;
          }}
          type="button"
          role="tab"
          aria-selected={activeTab === "history"}
          tabIndex={activeTab === "history" ? 0 : -1}
          onClick={() => setActiveTab("history")}
          onKeyDown={handleTabKeyDown}
          data-testid="right-tab-history"
          className={cn(
            "flex-1 min-w-0 inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors",
            activeTab === "history"
              ? "bg-(--raised) text-(--text) shadow-xs border border-(--line)"
              : "text-(--muted) hover:text-(--text)"
          )}
        >
          <Sparkles className="w-3.5 h-3.5 text-(--accent) shrink-0" />
          <span className="truncate">{t("novelcrafterRightTabHistory")}</span>
        </button>
        <button
          ref={(el) => {
            tabRefs.current.chat = el;
          }}
          type="button"
          role="tab"
          aria-selected={activeTab === "chat"}
          tabIndex={activeTab === "chat" ? 0 : -1}
          onClick={() => setActiveTab("chat")}
          onKeyDown={handleTabKeyDown}
          data-testid="right-tab-chat"
          className={cn(
            "flex-1 min-w-0 inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors",
            activeTab === "chat"
              ? "bg-(--raised) text-(--text) shadow-xs border border-(--line)"
              : "text-(--muted) hover:text-(--text)"
          )}
        >
          <MessagesSquare className="w-3.5 h-3.5 text-(--accent) shrink-0" />
          <span className="truncate">{t("novelcrafterRightTabChat")}</span>
          {workshopMessages.length > 0 && (
            <span className="text-xs font-normal text-(--muted) shrink-0">
              ({workshopMessages.length})
            </span>
          )}
        </button>
      </div>

      {activeTab === "history" ? (
        <NovelcrafterHistoryPane
          embedded
          isInSheet={isInSheet}
          historyCards={historyCards}
          activeChapterId={activeChapter.id}
          isStreaming={isStreamingHistory}
          hasActiveSelection={hasActiveSelection}
          onAppendToChapter={onAppendToChapter}
          onReplaceSelection={onReplaceSelection}
          onApplyToBible={onApplyToBible}
          onDeleteCard={onDeleteCard}
          onClearAllCards={onClearAllCards}
          composer={composer}
        />
      ) : (
        <NovelcrafterWorkshopChatPane
          storyId={storyId}
          isOneShotUi={isOneShotUi}
          messages={workshopMessages}
          isStreaming={isWorkshopStreaming}
          streamingText={workshopStreamingText}
          streamingThinking={workshopStreamingThinking}
          activeChapter={activeChapter}
          chapters={chapters}
          storyBible={storyBible}
          previousChapterSummaries={previousChapterSummaries}
          disabled={isLoadLocked}
          onSendMessage={onSendWorkshopMessage}
          onStopStream={onStopWorkshopStream}
          onClearMessages={onClearWorkshopMessages}
          onDeleteMessage={onDeleteWorkshopMessage}
          onReplaceMessages={onReplaceWorkshopMessages}
          onUpsertCodexEntry={onUpsertCodexEntry}
          onPushToBeats={onPushToBeats}
          onInsertToDraft={onInsertToDraft}
          onOpenLiveBrainstorm={onOpenLiveBrainstorm}
        />
      )}
    </aside>
  );
}
