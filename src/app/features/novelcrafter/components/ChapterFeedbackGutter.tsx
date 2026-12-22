// /app/features/novelcrafter/components/ChapterFeedbackGutter.tsx
"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, MessageSquareQuote, MoreHorizontal, X } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { toast } from "@/lib/store/toastStore";
import { cn } from "@/lib/utils/cn";
import { logger } from "@/lib/utils/logger";
import type { NovelcrafterFeedbackItem } from "@/lib/features/novelcrafter/types";
import { useNovelcrafterStreamStore } from "@/lib/features/novelcrafter/novelcrafterStreamStore";
import ChapterFeedbackCard from "./ChapterFeedbackCard";
import { ChapterFeedbackStreamingCard } from "./ChapterFeedbackStreamingCard";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";

interface ChapterFeedbackGutterProps {
  feedbackItems: NovelcrafterFeedbackItem[];
  chapterContent: string;
  activeFeedbackId: string | null;
  isStreaming?: boolean;
  onSelectFeedback: (item: NovelcrafterFeedbackItem) => void;
  onAcceptSuggestion: (item: NovelcrafterFeedbackItem) => void;
  onDismissFeedback: (itemId: string) => void;
  onRateFeedback: (itemId: string, rating: "up" | "down" | undefined) => void;
  onReplyFeedback: (item: NovelcrafterFeedbackItem, replyText: string) => void;
  onResolveAll: () => void;
  onClearAll: () => void;
  onStopStream?: () => void;
  onClose?: () => void;
  isInSheet?: boolean;
}

export default function ChapterFeedbackGutter({
  feedbackItems,
  chapterContent,
  activeFeedbackId,
  isStreaming = false,
  onSelectFeedback,
  onAcceptSuggestion,
  onDismissFeedback,
  onRateFeedback,
  onReplyFeedback,
  onResolveAll,
  onClearAll,
  onStopStream,
  onClose,
  isInSheet = false,
}: ChapterFeedbackGutterProps) {
  const { t } = useLanguage();
  const listRef = useRef<HTMLDivElement | null>(null);
  const [statusFilter, setStatusFilter] = useState<"open" | "resolved">("open");
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const isFeedbackStreaming = useNovelcrafterStreamStore(
    (s) =>
      s.isStreaming &&
      s.streamingMeta?.feature === "feedback" &&
      s.streamingMeta?.feedbackMode !== "cross_chapter"
  );
  const prevFeedbackStreamingRef = useRef(false);

  useEffect(() => {
    if (isFeedbackStreaming && !prevFeedbackStreamingRef.current) {
      setStatusFilter("open");
      if (listRef.current) {
        if (typeof listRef.current.scrollTo === "function") {
          listRef.current.scrollTo({ top: 0, behavior: "smooth" });
        } else {
          listRef.current.scrollTop = 0;
        }
      }
    }
    prevFeedbackStreamingRef.current = isFeedbackStreaming;
  }, [isFeedbackStreaming]);

  useEffect(() => {
    if (!activeFeedbackId || !listRef.current) {
      return;
    }
    const escaped =
      typeof CSS !== "undefined" && typeof CSS.escape === "function"
        ? CSS.escape(activeFeedbackId)
        : activeFeedbackId.replace(/[^A-Za-z0-9_-]/g, "");
    const cardEl = listRef.current.querySelector<HTMLElement>(
      `[data-feedback-card-id="${escaped}"]`
    );
    if (cardEl && typeof cardEl.scrollIntoView === "function") {
      cardEl.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [activeFeedbackId]);

  const openItems = useMemo(
    () => feedbackItems.filter((item) => item.status === "open"),
    [feedbackItems]
  );
  const resolvedItems = useMemo(
    () => feedbackItems.filter((item) => item.status === "resolved"),
    [feedbackItems]
  );

  const visibleItems = statusFilter === "open" ? openItems : resolvedItems;
  const activeIndex = useMemo(
    () => visibleItems.findIndex((i) => i.id === activeFeedbackId),
    [visibleItems, activeFeedbackId]
  );

  const handleStep = (delta: number) => {
    if (visibleItems.length === 0) {
      return;
    }
    const nextIdx =
      activeIndex < 0 ? 0 : (activeIndex + delta + visibleItems.length) % visibleItems.length;
    const nextItem = visibleItems[nextIdx];
    if (nextItem) {
      onSelectFeedback(nextItem);
    }
  };

  const handleCopySuggestion = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("novelcrafterCardCopiedToast"));
    } catch (err: unknown) {
      logger.error("[ChapterFeedbackGutter] copy failed:", err);
      toast.error(t("novelcrafterCopyFailed"));
    }
  };

  const submitReply = (item: NovelcrafterFeedbackItem) => {
    if (isStreaming || item.status === "resolved") {
      return;
    }
    const draft = (replyDrafts[item.id] ?? item.userReply ?? "").trim();
    if (!draft) {
      return;
    }
    onReplyFeedback(item, draft);
    setReplyDrafts((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });
  };

  return (
    <aside
      aria-label={t("novelcrafterSlotFeedback")}
      className={cn(
        "w-full bg-(--surface)/60 flex flex-col min-h-0",
        isInSheet
          ? "flex-1"
          : "lg:w-80 xl:w-88 shrink-0 border-t lg:border-t-0 lg:border-l border-(--line)"
      )}
    >
      {/* Top Gutter Filter & Navigation Header */}
      <div
        className={cn(
          "px-3.5 py-2.5 border-b border-(--line) flex flex-wrap items-center justify-between gap-2 shrink-0",
          isInSheet && "pr-12"
        )}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
          <NovelcrafterActionTooltip content={t("ncTipFeedbackFilterOpen")} side="bottom">
            <button
              type="button"
              onClick={() => setStatusFilter("open")}
              aria-pressed={statusFilter === "open"}
              className={cn(
                "px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none",
                statusFilter === "open"
                  ? "bg-(--accent)/15 text-(--accent)"
                  : "text-(--muted) hover:text-(--text)"
              )}
            >
              {t("novelcrafterFeedbackOpen")} {openItems.length}
            </button>
          </NovelcrafterActionTooltip>
          <NovelcrafterActionTooltip content={t("ncTipFeedbackFilterResolved")} side="bottom">
            <button
              type="button"
              onClick={() => setStatusFilter("resolved")}
              aria-pressed={statusFilter === "resolved"}
              className={cn(
                "px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none",
                statusFilter === "resolved"
                  ? "bg-(--accent)/15 text-(--accent) font-bold"
                  : "text-(--muted) hover:text-(--text)"
              )}
            >
              {t("novelcrafterFeedbackResolved")} {resolvedItems.length}
            </button>
          </NovelcrafterActionTooltip>
        </div>

        <div className="flex items-center gap-1 relative shrink-0">
          <NovelcrafterHelpButton topicId="feedback_ai" side="bottom" align="end" />
          <NovelcrafterActionTooltip content={t("ncTipFeedbackPrev")} side="bottom">
            <button
              type="button"
              onClick={() => handleStep(-1)}
              disabled={visibleItems.length === 0}
              aria-label={t("novelcrafterFeedbackPrevItem")}
              className="p-1.5 rounded-lg text-(--muted) hover:text-(--text) hover:bg-(--raised) disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
          </NovelcrafterActionTooltip>
          <NovelcrafterActionTooltip content={t("ncTipFeedbackNext")} side="bottom">
            <button
              type="button"
              onClick={() => handleStep(1)}
              disabled={visibleItems.length === 0}
              aria-label={t("novelcrafterFeedbackNextItem")}
              className="p-1.5 rounded-lg text-(--muted) hover:text-(--text) hover:bg-(--raised) disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </NovelcrafterActionTooltip>
          <DropdownMenu>
            <NovelcrafterActionTooltip content={t("ncTipFeedbackMore")} side="bottom">
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={t("novelcrafterFeedbackMoreActions")}
                  className="p-1.5 rounded-lg text-(--muted) hover:text-(--text) hover:bg-(--raised) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
                >
                  <MoreHorizontal className="w-3.5 h-3.5" />
                </button>
              </DropdownMenuTrigger>
            </NovelcrafterActionTooltip>
            <DropdownMenuContent align="end" className="w-44 p-1">
              <DropdownMenuItem
                onSelect={onResolveAll}
                className="text-xs font-medium text-(--text) rounded-lg cursor-pointer"
              >
                {t("novelcrafterFeedbackResolveAll")}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={onClearAll}
                className="text-xs font-medium text-(--danger) focus:text-(--danger) focus:bg-(--danger)/10 rounded-lg cursor-pointer"
              >
                {t("novelcrafterFeedbackClearAll")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {onClose && !isInSheet && (
            <NovelcrafterActionTooltip content={t("ncTipCloseBar")} side="bottom">
              <button
                type="button"
                onClick={onClose}
                aria-label={t("close")}
                className="p-1.5 rounded-lg text-(--muted) hover:text-(--text) hover:bg-(--raised) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </NovelcrafterActionTooltip>
          )}
        </div>
      </div>

      {/* Scrollable Feedback Cards List */}
      <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 custom-scrollbar">
        <ChapterFeedbackStreamingCard onStopStream={onStopStream} />
        {visibleItems.length === 0 ? (
          isFeedbackStreaming && statusFilter === "open" ? null : (
            <div className="py-10 px-4 text-center space-y-2">
              <MessageSquareQuote className="w-7 h-7 text-(--muted) opacity-40 mx-auto" />
              <p className="text-xs text-(--muted) leading-relaxed">
                {statusFilter === "resolved"
                  ? t("novelcrafterFeedbackResolvedEmpty")
                  : t("novelcrafterFeedbackTooltip")}
              </p>
            </div>
          )
        ) : (
          visibleItems.map((item) => (
            <ChapterFeedbackCard
              key={item.id}
              item={item}
              chapterContent={chapterContent}
              isSelected={item.id === activeFeedbackId}
              isStreaming={isStreaming}
              currentReplyText={replyDrafts[item.id] ?? item.userReply ?? ""}
              onSelectFeedback={onSelectFeedback}
              onAcceptSuggestion={onAcceptSuggestion}
              onDismissFeedback={onDismissFeedback}
              onRateFeedback={onRateFeedback}
              onCopySuggestion={(txt) => void handleCopySuggestion(txt)}
              onChangeReplyDraft={(id, val) => setReplyDrafts((prev) => ({ ...prev, [id]: val }))}
              onCancelReplyDraft={(id) =>
                setReplyDrafts((prev) => {
                  const next = { ...prev };
                  delete next[id];
                  return next;
                })
              }
              onSubmitReply={submitReply}
            />
          ))
        )}
      </div>
    </aside>
  );
}
