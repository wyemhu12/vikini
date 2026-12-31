// /app/features/novelcrafter/components/NovelcrafterHistoryPane.tsx
"use client";

import React, { useMemo, useState } from "react";
import { ChevronsDownUp, ChevronsUpDown, Loader2, Sparkles } from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { toast } from "@/lib/store/toastStore";
import { cn } from "@/lib/utils/cn";
import { logger } from "@/lib/utils/logger";
import type {
  NovelcrafterBibleTarget,
  NovelcrafterHistoryCard,
} from "@/lib/features/novelcrafter/types";
import { useNovelcrafterStreamStore } from "@/lib/features/novelcrafter/novelcrafterStreamStore";
import NovelcrafterCardMetaBadges from "./NovelcrafterCardMetaBadges";
import NovelcrafterHistoryCardItem from "./NovelcrafterHistoryCardItem";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";
import { NovelcrafterThinkingDisclosure } from "./NovelcrafterThinkingDisclosure";
import { NovelcrafterStreamAnnouncer } from "./NovelcrafterStreamAnnouncer";

interface NovelcrafterHistoryPaneProps {
  historyCards: NovelcrafterHistoryCard[];
  isStreaming: boolean;
  hasActiveSelection: boolean;
  onAppendToChapter: (text: string) => void;
  onReplaceSelection: (text: string) => void;
  onApplyToBible: (target: NovelcrafterBibleTarget, text: string) => void;
  onDeleteCard: (cardId: string) => void;
  onClearAllCards: () => void;
  activeChapterId?: string;
  composer?: React.ReactNode;
  isInSheet?: boolean;
  embedded?: boolean;
}

const NovelcrafterStreamingCard = React.memo(function NovelcrafterStreamingCard() {
  const { t } = useLanguage();
  const isStreaming = useNovelcrafterStreamStore((s) => s.isStreaming);
  const streamingText = useNovelcrafterStreamStore((s) => s.streamingText);
  const streamingThinking = useNovelcrafterStreamStore((s) => s.streamingThinking);
  const streamingMeta = useNovelcrafterStreamStore((s) => s.streamingMeta);

  if (!isStreaming) return null;

  return (
    <div
      className="rounded-xl border border-(--accent) bg-(--bg) p-3.5 space-y-2.5"
      aria-busy="true"
    >
      <div className="space-y-1.5">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-(--accent)">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>{streamingMeta?.subLabel || t("novelcrafterStreamingLabel")}</span>
        </span>
        <NovelcrafterCardMetaBadges
          model={streamingMeta?.model}
          routedModel={streamingMeta?.routedModel}
          gemName={streamingMeta?.gemName}
          personaName={streamingMeta?.personaName}
        />
      </div>

      {streamingThinking && (
        <NovelcrafterThinkingDisclosure
          content={streamingThinking}
          defaultOpen={true}
          isStreaming={true}
        />
      )}

      <div className="text-sm text-(--text) whitespace-pre-wrap leading-relaxed">
        {streamingText || t("novelcrafterStreamingLabel")}
      </div>
    </div>
  );
});

export default function NovelcrafterHistoryPane({
  historyCards,
  isStreaming,
  hasActiveSelection,
  onAppendToChapter,
  onReplaceSelection,
  onApplyToBible,
  onDeleteCard,
  onClearAllCards,
  activeChapterId,
  composer,
  isInSheet = false,
  embedded = false,
}: NovelcrafterHistoryPaneProps) {
  const { t } = useLanguage();
  const [allExpanded, setAllExpanded] = useState<boolean | null>(null);
  const [chapterScope, setChapterScope] = useState<"all" | "chapter">("all");

  const visibleCards = useMemo(() => {
    if (!activeChapterId || chapterScope === "all") return historyCards;
    return historyCards.filter((card) => !card.chapterId || card.chapterId === activeChapterId);
  }, [activeChapterId, chapterScope, historyCards]);

  const handleCopy = async (content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      toast.success(t("novelcrafterCardCopiedToast"));
    } catch (err: unknown) {
      logger.error("[NovelcrafterHistoryPane] copy failed:", err);
      toast.error(t("novelcrafterCopyFailed"));
    }
  };

  const innerContent = (
    <>
      <div
        className={cn(
          "min-h-14 px-4 py-2.5 border-b border-(--line) flex flex-wrap items-center justify-between gap-2 shrink-0",
          isInSheet && !embedded && "pr-12"
        )}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <Sparkles className="w-4 h-4 text-(--accent) shrink-0" />
          <h2 className="text-sm font-semibold text-(--text) truncate">
            {t("novelcrafterHistoryTitle")}{" "}
            <span className="font-normal text-(--faint)">· {visibleCards.length}</span>
          </h2>
          <NovelcrafterHelpButton topicId="history_cards" side="bottom" align="start" />
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {activeChapterId && historyCards.length > 0 && (
            <NovelcrafterActionTooltip content={t("ncTipHistoryScope")} side="bottom">
              <button
                type="button"
                aria-pressed={chapterScope === "chapter"}
                onClick={() => setChapterScope((prev) => (prev === "all" ? "chapter" : "all"))}
                className="h-7 rounded-lg border border-(--line) bg-transparent px-2 text-xs font-medium text-(--muted) hover:text-(--text) transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
              >
                {chapterScope === "chapter"
                  ? t("novelcrafterHistoryFilterChapter")
                  : t("novelcrafterHistoryFilterAll")}
              </button>
            </NovelcrafterActionTooltip>
          )}

          {historyCards.length > 0 && (
            <>
              <NovelcrafterActionTooltip content={t("ncTipHistoryExpandAll")} side="bottom">
                <button
                  type="button"
                  aria-pressed={Boolean(allExpanded)}
                  onClick={() => setAllExpanded((prev) => (prev === true ? false : true))}
                  aria-label={
                    allExpanded
                      ? t("novelcrafterCollapseAllCards")
                      : t("novelcrafterExpandAllCards")
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-(--muted) hover:text-(--text) transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none rounded px-1.5 py-0.5"
                >
                  {allExpanded ? (
                    <>
                      <ChevronsDownUp className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">{t("novelcrafterCollapseAllCards")}</span>
                    </>
                  ) : (
                    <>
                      <ChevronsUpDown className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">{t("novelcrafterExpandAllCards")}</span>
                    </>
                  )}
                </button>
              </NovelcrafterActionTooltip>

              <NovelcrafterActionTooltip content={t("ncTipHistoryClearAll")} side="bottom">
                <button
                  type="button"
                  onClick={onClearAllCards}
                  className="text-xs font-medium text-(--muted) hover:text-(--danger) transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none rounded px-1.5 py-0.5"
                >
                  {t("novelcrafterClearHistory")}
                </button>
              </NovelcrafterActionTooltip>
            </>
          )}
        </div>
      </div>

      <NovelcrafterStreamAnnouncer />

      <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3 custom-scrollbar">
        <NovelcrafterStreamingCard />

        <div role="log" aria-live="off" className="space-y-3">
          {!isStreaming && visibleCards.length === 0 && (
            <div className="py-10 px-4 text-center space-y-2">
              <Sparkles className="w-7 h-7 text-(--faint) mx-auto" />
              <p className="text-xs text-(--muted) leading-relaxed">
                {t("novelcrafterHistoryEmpty")}
              </p>
            </div>
          )}

          {visibleCards.map((card) => (
            <NovelcrafterHistoryCardItem
              key={card.id}
              card={card}
              forceExpanded={allExpanded}
              hasActiveSelection={hasActiveSelection}
              onAppendToChapter={onAppendToChapter}
              onReplaceSelection={onReplaceSelection}
              onApplyToBible={onApplyToBible}
              onDeleteCard={onDeleteCard}
              onCopy={handleCopy}
            />
          ))}
        </div>
      </div>

      {composer}
    </>
  );

  if (embedded) {
    return <div className="flex-1 min-h-0 flex flex-col bg-(--surface)">{innerContent}</div>;
  }

  return (
    <aside
      aria-label={t("novelcrafterHistoryTitle")}
      className="w-full md:w-80 lg:w-[340px] shrink-0 border-l border-(--line) bg-(--surface) flex flex-col min-h-0 h-full"
    >
      {innerContent}
    </aside>
  );
}
