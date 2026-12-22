// /app/features/novelcrafter/components/ChapterFeedbackCard.tsx
"use client";

import React from "react";
import { CheckCircle2, CircleArrowLeft, Copy, ThumbsDown, ThumbsUp, X } from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import {
  computeWordDiff,
  FEEDBACK_OK_CATEGORY,
  FEEDBACK_OK_DEFAULT_SENTINEL,
} from "@/lib/features/novelcrafter/feedbackParser";
import { FIELD_MAX_LENGTHS } from "@/lib/features/novelcrafter/stateLimits";
import { findFeedbackQuoteInMarkdown } from "@/lib/features/novelcrafter/tiptapMarkdown";
import type { NovelcrafterFeedbackItem } from "@/lib/features/novelcrafter/types";
import { cn } from "@/lib/utils/cn";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";

export interface ChapterFeedbackCardProps {
  item: NovelcrafterFeedbackItem;
  chapterContent: string;
  isSelected: boolean;
  isStreaming: boolean;
  currentReplyText: string;
  onSelectFeedback: (item: NovelcrafterFeedbackItem) => void;
  onAcceptSuggestion: (item: NovelcrafterFeedbackItem) => void;
  onDismissFeedback: (itemId: string) => void;
  onRateFeedback: (itemId: string, rating: "up" | "down" | undefined) => void;
  onCopySuggestion: (text: string) => void;
  onChangeReplyDraft: (itemId: string, val: string) => void;
  onCancelReplyDraft: (itemId: string) => void;
  onSubmitReply: (item: NovelcrafterFeedbackItem) => void;
}

export default function ChapterFeedbackCard({
  item,
  chapterContent,
  isSelected,
  isStreaming,
  currentReplyText,
  onSelectFeedback,
  onAcceptSuggestion,
  onDismissFeedback,
  onRateFeedback,
  onCopySuggestion,
  onChangeReplyDraft,
  onCancelReplyDraft,
  onSubmitReply,
}: ChapterFeedbackCardProps) {
  const { t } = useLanguage();
  const isResolved = item.status === "resolved";
  const isNoIssues = item.category === FEEDBACK_OK_CATEGORY;
  const displayComment =
    isNoIssues && (item.comment === FEEDBACK_OK_DEFAULT_SENTINEL || !item.comment.trim())
      ? t("novelcrafterFeedbackNoIssuesDefaultComment")
      : item.comment;
  const quoteRange = item.quote ? findFeedbackQuoteInMarkdown(chapterContent, item.quote) : null;
  const isQuoteModified = Boolean(item.quote && !quoteRange);
  const diffSegments =
    item.quote || item.suggestion ? computeWordDiff(item.quote, item.suggestion) : [];

  return (
    <article
      data-feedback-card-id={item.id}
      className={cn(
        "rounded-2xl border p-3.5 space-y-2.5 transition-[background-color,border-color,box-shadow]",
        isNoIssues
          ? isSelected
            ? "bg-(--success)/15 border-(--success) shadow-md"
            : "bg-(--success)/10 border-(--success)/35 hover:border-(--success)/60"
          : isSelected
            ? "bg-(--surface) border-(--accent) shadow-md"
            : "bg-(--surface)/80 border-(--line) hover:border-(--accent)/40"
      )}
    >
      {/* 1. Category Badge + Dismiss */}
      <div className="flex items-center justify-between gap-2">
        <NovelcrafterActionTooltip content={t("ncTipFeedbackJumpQuote")} side="top" align="start">
          <button
            type="button"
            onClick={() => onSelectFeedback(item)}
            aria-pressed={isSelected}
            aria-label={`${t("selectFeedbackItem")}: ${isNoIssues ? t("novelcrafterFeedbackNoIssuesBadge") : item.category}`}
            className="flex flex-1 min-w-0 items-center gap-1.5 flex-wrap text-left rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
          >
            {isNoIssues ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-(--success)/15 text-(--success) border border-(--success)/35 text-xs font-bold">
                <CheckCircle2 aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                <span>{t("novelcrafterFeedbackNoIssuesBadge")}</span>
              </span>
            ) : (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-(--accent)/15 text-(--accent) border border-(--accent)/30 text-xs font-bold">
                {item.category}
              </span>
            )}
            {isQuoteModified && (
              <span className="text-xs text-(--warning) font-medium">
                {t("novelcrafterQuoteModifiedBadge")}
              </span>
            )}
          </button>
        </NovelcrafterActionTooltip>

        {!isResolved && (
          <NovelcrafterActionTooltip content={t("ncTipFeedbackDismiss")} side="top">
            <button
              type="button"
              onClick={() => onDismissFeedback(item.id)}
              aria-label={t("novelcrafterFeedbackDismissBtn")}
              className="p-1.5 rounded-lg text-(--muted) hover:text-(--danger) hover:bg-(--danger)/10 transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </NovelcrafterActionTooltip>
        )}
      </div>

      {/* 2. Editorial Critique Comment */}
      <ul className="space-y-1.5 text-xs md:text-[13px] leading-relaxed text-(--text)">
        {displayComment
          .split(/\r?\n+/)
          .flatMap((line) =>
            line
              .replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "")
              .trim()
              .split(/(?<=[.!?])\s+(?=[A-ZÀ-Ỹ"“‘])/)
          )
          .map((pt) => pt.trim())
          .filter(Boolean)
          .map((point, ptIdx) => (
            <li key={ptIdx} className="flex items-start gap-2">
              <span
                aria-hidden="true"
                className={cn(
                  "mt-2 h-1.5 w-1.5 rounded-full shrink-0",
                  isNoIssues ? "bg-(--success)" : "bg-(--accent)"
                )}
              />
              <span>
                {point.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((part, i) =>
                  part.startsWith("**") && part.endsWith("**") ? (
                    <strong key={i} className="font-semibold text-(--text)">
                      {part.slice(2, -2)}
                    </strong>
                  ) : part.startsWith("*") && part.endsWith("*") ? (
                    <em key={i} className="italic text-(--accent)">
                      {part.slice(1, -1)}
                    </em>
                  ) : (
                    part
                  )
                )}
              </span>
            </li>
          ))}
      </ul>

      {/* 3. Word-Level Diff Box */}
      {diffSegments.length > 0 && (
        <div className="rounded-xl border border-(--line) bg-(--surface)/90 p-3 text-xs md:text-[13px] leading-relaxed">
          {diffSegments.map((seg, idx) => {
            if (seg.type === "delete") {
              return (
                <span key={idx} className="line-through text-(--muted) opacity-75">
                  {seg.text}
                </span>
              );
            }
            if (seg.type === "insert") {
              return (
                <span
                  key={idx}
                  className="bg-(--accent)/15 text-(--accent) font-medium px-0.5 rounded-xs"
                >
                  {seg.text}
                </span>
              );
            }
            return (
              <span key={idx} className="text-(--text)">
                {seg.text}
              </span>
            );
          })}
        </div>
      )}

      {/* 4. Action Bar Below Diff */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <div className="flex items-center gap-1">
          {!isResolved && item.suggestion && (
            <NovelcrafterActionTooltip content={t("ncTipFeedbackApply")} side="top">
              <button
                type="button"
                onClick={() => onAcceptSuggestion(item)}
                aria-label={t("novelcrafterFeedbackAcceptBtn")}
                className="p-1.5 rounded-lg text-(--muted) hover:text-(--accent) hover:bg-(--raised) transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
              >
                <CircleArrowLeft className="w-4 h-4" />
              </button>
            </NovelcrafterActionTooltip>
          )}
          {item.suggestion && (
            <NovelcrafterActionTooltip content={t("ncTipHistoryCopy")} side="top">
              <button
                type="button"
                onClick={() => onCopySuggestion(item.suggestion)}
                aria-label={t("copy")}
                className="p-1.5 rounded-lg text-(--muted) hover:text-(--text) hover:bg-(--raised) transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </NovelcrafterActionTooltip>
          )}
        </div>

        <div className="flex items-center gap-1">
          <NovelcrafterActionTooltip content={t("ncTipFeedbackThumbUp")} side="top">
            <button
              type="button"
              onClick={() => onRateFeedback(item.id, item.rating === "up" ? undefined : "up")}
              aria-pressed={item.rating === "up"}
              aria-label={t("novelcrafterFeedbackRateUp")}
              className={cn(
                "p-1.5 rounded-lg transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none",
                item.rating === "up"
                  ? "text-(--accent) bg-(--accent)/15"
                  : "text-(--muted) hover:text-(--text) hover:bg-(--raised)"
              )}
            >
              <ThumbsUp className="w-3.5 h-3.5" />
            </button>
          </NovelcrafterActionTooltip>
          <NovelcrafterActionTooltip content={t("ncTipFeedbackThumbDown")} side="top">
            <button
              type="button"
              onClick={() => onRateFeedback(item.id, item.rating === "down" ? undefined : "down")}
              aria-pressed={item.rating === "down"}
              aria-label={t("novelcrafterFeedbackRateDown")}
              className={cn(
                "p-1.5 rounded-lg transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none",
                item.rating === "down"
                  ? "text-(--danger) bg-(--danger)/10"
                  : "text-(--muted) hover:text-(--text) hover:bg-(--raised)"
              )}
            >
              <ThumbsDown className="w-3.5 h-3.5" />
            </button>
          </NovelcrafterActionTooltip>
        </div>
      </div>

      {/* 5. Reply / Follow-up Box */}
      {isSelected && !isResolved && (
        <div className="pt-2 border-t border-(--line) space-y-2">
          <textarea
            rows={2}
            maxLength={FIELD_MAX_LENGTHS.feedbackReply}
            disabled={isStreaming}
            value={currentReplyText}
            onChange={(e) => onChangeReplyDraft(item.id, e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                onSubmitReply(item);
              }
            }}
            placeholder={t("novelcrafterFeedbackReplyPlaceholder")}
            aria-label={t("novelcrafterFeedbackReplyPlaceholder")}
            className="w-full rounded-xl border border-(--line) bg-(--surface) px-2.5 py-2 text-xs text-(--text) placeholder:text-(--muted) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none resize-none disabled:opacity-50"
          />
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => onCancelReplyDraft(item.id)}
              className="px-2.5 py-1 rounded-lg text-xs font-medium text-(--muted) hover:text-(--text) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
            >
              {t("cancel")}
            </button>
            <NovelcrafterActionTooltip content={t("ncTipFeedbackReply")} side="top">
              <button
                type="button"
                onClick={() => onSubmitReply(item)}
                disabled={isStreaming || !currentReplyText.trim()}
                className="px-2.5 py-1 rounded-lg bg-(--accent) text-(--on-accent) hover:brightness-110 disabled:opacity-50 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
              >
                {t("novelcrafterFeedbackReplySubmit")}
              </button>
            </NovelcrafterActionTooltip>
          </div>
        </div>
      )}
    </article>
  );
}
