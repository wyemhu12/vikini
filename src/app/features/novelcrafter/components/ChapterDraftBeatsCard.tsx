// /app/features/novelcrafter/components/ChapterDraftBeatsCard.tsx
"use client";

import React, { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { BookMarked, Loader2, RefreshCw, Wand2, X } from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { useNovelcrafterStreamStore } from "@/lib/features/novelcrafter/novelcrafterStreamStore";
import { MAX_CHAPTER_SUMMARY_CHARS } from "@/lib/features/novelcrafter/types";
import { cn } from "@/lib/utils/cn";
import { TRANSITION } from "@/lib/utils/motion";
import {
  MANUSCRIPT_SHEET_CLASS,
  MANUSCRIPT_SHEET_PADDING_CLASS,
} from "../utils/manuscriptSheetClasses";
import PromptSourceTooltip from "./PromptSourceTooltip";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";

interface ChapterDraftBeatsCardProps {
  isOpen: boolean;
  onClose: () => void;
  scenes: string;
  onChangeScenes: (val: string) => void;
  extraInstructions: string;
  onChangeExtraInstructions: (val: string) => void;
  summary?: string;
  onChangeSummary?: (val: string) => void;
  onSummarizeChapter?: () => void;
  canSummarizeChapter?: boolean;
  isStreaming: boolean;
  onGenerateBeats: () => void;
  onRewriteBeats: () => void;
}

export default function ChapterDraftBeatsCard({
  isOpen,
  onClose,
  scenes,
  onChangeScenes,
  extraInstructions,
  onChangeExtraInstructions,
  summary = "",
  onChangeSummary,
  onSummarizeChapter,
  canSummarizeChapter = false,
  isStreaming,
  onGenerateBeats,
  onRewriteBeats,
}: ChapterDraftBeatsCardProps) {
  const { t } = useLanguage();
  const shouldReduce = useReducedMotion();
  const activeBibleTarget = useNovelcrafterStreamStore((s) =>
    s.isStreaming && s.streamingMeta?.feature === "bible"
      ? (s.streamingMeta.bibleTarget ?? null)
      : null
  );
  const activeBibleActionMode = useNovelcrafterStreamStore((s) =>
    s.isStreaming && s.streamingMeta?.feature === "bible"
      ? (s.streamingMeta.actionMode ?? null)
      : null
  );
  const isSummarizing = activeBibleTarget === "chapter_summary";
  const isGeneratingBeats = activeBibleTarget === "scenes" && activeBibleActionMode === "generate";
  const isRewritingBeats = activeBibleTarget === "scenes" && activeBibleActionMode === "rewrite";
  const [previewTarget, setPreviewTarget] = useState<{
    actionKey: "bible:scenes" | "bible:chapter_summary";
    actionMode: "generate" | "rewrite";
  }>({ actionKey: "bible:scenes", actionMode: "generate" });

  return (
    <AnimatePresence initial={false}>
      {isOpen && (
        <motion.section
          initial={shouldReduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
          animate={shouldReduce ? { opacity: 1 } : { height: "auto", opacity: 1 }}
          exit={shouldReduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
          transition={shouldReduce ? TRANSITION.REDUCED_FADE : TRANSITION.FAST}
          className={cn(MANUSCRIPT_SHEET_PADDING_CLASS, "pb-4 overflow-hidden shrink-0")}
        >
          <div
            className={cn(
              MANUSCRIPT_SHEET_CLASS,
              "rounded-2xl border border-(--line) bg-(--surface)/85 p-4 space-y-3 shadow-xs"
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-13 font-semibold text-(--muted)">
                  {t("novelcrafterChapterBeatsLabel")}
                </span>
                <NovelcrafterHelpButton
                  topicId="chapter_beats_card"
                  promptContext={previewTarget}
                  side="bottom"
                  align="start"
                />
              </div>
              <NovelcrafterActionTooltip content={t("ncTipCloseBar")} side="left">
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={t("close")}
                  className="p-1 rounded-lg text-(--muted) hover:text-(--text) hover:bg-(--raised)"
                >
                  <X className="w-4 h-4" />
                </button>
              </NovelcrafterActionTooltip>
            </div>

            <textarea
              rows={4}
              value={scenes}
              onChange={(e) => onChangeScenes(e.target.value)}
              placeholder={t("novelcrafterChapterBeatsPlaceholder")}
              aria-label={t("novelcrafterChapterBeatsLabel")}
              className="w-full rounded-xl border border-(--line) bg-(--surface)/60 px-4 py-3 text-sm leading-[1.65] tracking-[-0.005em] text-(--text) placeholder:text-(--muted) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none resize-y"
            />

            <input
              type="text"
              value={extraInstructions}
              onChange={(e) => onChangeExtraInstructions(e.target.value)}
              placeholder={t("novelcrafterExtraInstructionsPlaceholder")}
              aria-label={t("novelcrafterExtraInstructionsLabel")}
              className="w-full h-9 rounded-xl border border-(--line) bg-(--surface)/40 px-3.5 text-xs text-(--text) placeholder:text-(--muted) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
            />

            <div className="pt-2 border-t border-(--line)/60 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-(--muted)">
                    {t("novelcrafterChapterSummaryLabel")}
                  </span>
                  <span className="text-xs text-(--muted)/80">
                    {summary.length}/{MAX_CHAPTER_SUMMARY_CHARS}
                  </span>
                </div>
                {onSummarizeChapter && (
                  <PromptSourceTooltip
                    actionKey="bible:chapter_summary"
                    actionMode={summary.trim() ? "rewrite" : "generate"}
                    fallbackTooltip={t("novelcrafterSummarizeChapterBtn")}
                    disabled={isStreaming}
                  >
                    <button
                      type="button"
                      disabled={isStreaming || !canSummarizeChapter}
                      aria-busy={isSummarizing || undefined}
                      onMouseEnter={() =>
                        setPreviewTarget({
                          actionKey: "bible:chapter_summary",
                          actionMode: summary.trim() ? "rewrite" : "generate",
                        })
                      }
                      onFocus={() =>
                        setPreviewTarget({
                          actionKey: "bible:chapter_summary",
                          actionMode: summary.trim() ? "rewrite" : "generate",
                        })
                      }
                      onClick={() => {
                        setPreviewTarget({
                          actionKey: "bible:chapter_summary",
                          actionMode: summary.trim() ? "rewrite" : "generate",
                        });
                        onSummarizeChapter();
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-(--raised) hover:bg-(--raised-hover) border border-(--line) text-xs font-medium text-(--text) disabled:opacity-50"
                    >
                      {isSummarizing ? (
                        <Loader2
                          aria-hidden="true"
                          className="w-3.5 h-3.5 text-(--accent) animate-spin motion-reduce:animate-none"
                        />
                      ) : (
                        <BookMarked aria-hidden="true" className="w-3.5 h-3.5 text-(--accent)" />
                      )}
                      <span>
                        {isSummarizing
                          ? t("novelcrafterGeneratingBtn")
                          : t("novelcrafterSummarizeChapterBtn")}
                      </span>
                    </button>
                  </PromptSourceTooltip>
                )}
              </div>
              <textarea
                rows={3}
                maxLength={MAX_CHAPTER_SUMMARY_CHARS}
                value={summary}
                onChange={(e) => onChangeSummary?.(e.target.value)}
                placeholder={t("novelcrafterChapterSummaryPlaceholder")}
                aria-label={t("novelcrafterChapterSummaryLabel")}
                className="w-full rounded-xl border border-(--line) bg-(--surface)/50 px-3.5 py-2 text-xs leading-[1.6] text-(--text) placeholder:text-(--muted) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none resize-y"
              />
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <PromptSourceTooltip
                  actionKey="bible:scenes"
                  actionMode="generate"
                  fallbackTooltip={t("novelcrafterGenerateBeatsBtn")}
                  disabled={isStreaming}
                >
                  <button
                    type="button"
                    disabled={isStreaming}
                    aria-busy={isGeneratingBeats || undefined}
                    onMouseEnter={() =>
                      setPreviewTarget({ actionKey: "bible:scenes", actionMode: "generate" })
                    }
                    onFocus={() =>
                      setPreviewTarget({ actionKey: "bible:scenes", actionMode: "generate" })
                    }
                    onClick={() => {
                      setPreviewTarget({ actionKey: "bible:scenes", actionMode: "generate" });
                      onGenerateBeats();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-(--raised) hover:bg-(--raised-hover) border border-(--line) text-xs font-medium text-(--text) disabled:opacity-50 cursor-pointer"
                  >
                    {isGeneratingBeats ? (
                      <Loader2
                        aria-hidden="true"
                        className="w-3.5 h-3.5 text-(--accent) animate-spin motion-reduce:animate-none"
                      />
                    ) : (
                      <Wand2 aria-hidden="true" className="w-3.5 h-3.5 text-(--accent)" />
                    )}
                    <span>
                      {isGeneratingBeats
                        ? t("novelcrafterGeneratingBtn")
                        : t("novelcrafterGenerateBeatsBtn")}
                    </span>
                  </button>
                </PromptSourceTooltip>
                <PromptSourceTooltip
                  actionKey="bible:scenes"
                  actionMode="rewrite"
                  fallbackTooltip={t("novelcrafterRewriteBeatsBtn")}
                  disabled={isStreaming}
                >
                  <button
                    type="button"
                    disabled={isStreaming}
                    aria-busy={isRewritingBeats || undefined}
                    onMouseEnter={() =>
                      setPreviewTarget({ actionKey: "bible:scenes", actionMode: "rewrite" })
                    }
                    onFocus={() =>
                      setPreviewTarget({ actionKey: "bible:scenes", actionMode: "rewrite" })
                    }
                    onClick={() => {
                      setPreviewTarget({ actionKey: "bible:scenes", actionMode: "rewrite" });
                      onRewriteBeats();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-(--raised) hover:bg-(--raised-hover) border border-(--line) text-xs font-medium text-(--text) disabled:opacity-50 cursor-pointer"
                  >
                    {isRewritingBeats ? (
                      <Loader2
                        aria-hidden="true"
                        className="w-3.5 h-3.5 text-(--accent) animate-spin motion-reduce:animate-none"
                      />
                    ) : (
                      <RefreshCw aria-hidden="true" className="w-3.5 h-3.5 text-(--muted)" />
                    )}
                    <span>
                      {isRewritingBeats
                        ? t("novelcrafterRewritingBtn")
                        : t("novelcrafterRewriteBeatsBtn")}
                    </span>
                  </button>
                </PromptSourceTooltip>
              </div>
            </div>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
