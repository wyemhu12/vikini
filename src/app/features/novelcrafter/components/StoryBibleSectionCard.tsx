// /app/features/novelcrafter/components/StoryBibleSectionCard.tsx
"use client";

import React, { useId, useState } from "react";
import { ChevronDown, ChevronUp, Eye, EyeOff, Loader2, RefreshCw, Wand2 } from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { cn } from "@/lib/utils/cn";
import type { TranslationKey } from "@/lib/utils/translations";
import type {
  NovelcrafterActionMode,
  NovelcrafterBibleTarget,
} from "@/lib/features/novelcrafter/types";
import type { NovelcrafterBibleSectionId } from "./NovelcrafterLeftNavigator";
import PromptSourceTooltip from "./PromptSourceTooltip";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";
import { StoryBibleStreamingStatusCard } from "./StoryBibleStreamingStatusCard";
import type { NovelcrafterHelpTopicId } from "@/lib/features/novelcrafter/helpTopics";

export type BibleAiSection = Exclude<NovelcrafterBibleTarget, "scenes" | "draft">;

interface StoryBibleSectionCardProps {
  id: NovelcrafterBibleSectionId;
  titleKey: TranslationKey;
  subtitleKey: TranslationKey;
  isOpen: boolean;
  onToggle: () => void;
  wordCount?: number;
  visibleToAi?: boolean;
  onToggleVisibleToAi?: () => void;
  aiTarget?: BibleAiSection;
  isStreaming?: boolean;
  isActiveSectionStreaming?: boolean;
  activeActionMode?: NovelcrafterActionMode | null;
  writtenChaptersCount?: number;
  onStopStream?: () => void;
  headingLevel?: 2 | 3;
  helpTopicId?: NovelcrafterHelpTopicId;
  onRunAiAction?: (
    target: BibleAiSection,
    mode: NovelcrafterActionMode,
    label: string,
    customInstruction?: string
  ) => void;
  children: React.ReactNode;
}

export default function StoryBibleSectionCard({
  id,
  titleKey,
  subtitleKey,
  isOpen,
  onToggle,
  wordCount,
  visibleToAi,
  onToggleVisibleToAi,
  aiTarget,
  isStreaming = false,
  isActiveSectionStreaming = false,
  activeActionMode = null,
  writtenChaptersCount = 0,
  onStopStream,
  headingLevel = 2,
  helpTopicId,
  onRunAiAction,
  children,
}: StoryBibleSectionCardProps) {
  const { t } = useLanguage();
  const rewriteHintId = useId();
  const [rewriteOpen, setRewriteOpen] = useState(false);
  const [rewriteInstruction, setRewriteInstruction] = useState("");
  const HeadingTag = headingLevel === 3 ? "h3" : "h2";
  const isGeneratingThis = isActiveSectionStreaming && activeActionMode === "generate";
  const isRewritingThis = isActiveSectionStreaming && activeActionMode === "rewrite";
  const hasWrittenChapters = writtenChaptersCount > 0;
  const needsInputToRewrite =
    (wordCount ?? 0) === 0 && !hasWrittenChapters && !rewriteInstruction.trim();
  const runRewriteDisabled = isStreaming || needsInputToRewrite;

  const handleRun = (mode: NovelcrafterActionMode) => {
    if (!aiTarget || !onRunAiAction) return;
    const label =
      mode === "generate"
        ? `${t("novelcrafterGenerateBtn")}: ${t(titleKey)}`
        : `${t("novelcrafterRewriteBtn")}: ${t(titleKey)}`;
    onRunAiAction(
      aiTarget,
      mode,
      label,
      mode === "rewrite" ? rewriteInstruction.trim() : undefined
    );
    if (mode === "rewrite") setRewriteOpen(false);
  };

  return (
    <section
      id={`bible-section-${id}`}
      className={cn(
        "rounded-2xl border bg-(--surface)/40 p-4 md:p-5 space-y-4 shadow-xs transition-colors",
        isActiveSectionStreaming ? "border-(--accent)/60" : "border-(--line)"
      )}
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-1.5 flex-1 min-w-0">
          <button
            type="button"
            aria-expanded={isOpen}
            onClick={onToggle}
            className="text-left flex items-start gap-3 flex-1 min-w-0 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none rounded-xl py-0.5"
          >
            <span className="mt-0.5 p-1 rounded-lg bg-(--raised) text-(--accent) shrink-0">
              {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </span>
            <div className="space-y-0.5 min-w-0">
              <HeadingTag className="text-sm md:text-base font-semibold text-(--text)">
                {t(titleKey)}
              </HeadingTag>
              <p className="text-xs text-(--muted) leading-relaxed">{t(subtitleKey)}</p>
            </div>
          </button>
          {helpTopicId && (
            <NovelcrafterHelpButton
              topicId={helpTopicId}
              promptContext={
                aiTarget
                  ? {
                      actionKey: `bible:${aiTarget}`,
                      actionMode: rewriteOpen ? "rewrite" : "generate",
                    }
                  : undefined
              }
              side="bottom"
              align="start"
              className="mt-1"
            />
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {typeof wordCount === "number" && (
            <span className="text-xs font-medium text-(--muted) px-2 py-0.5 rounded-full bg-(--raised)">
              {t("novelcrafterChapterWordsCount").replace("{count}", wordCount.toLocaleString())}
            </span>
          )}

          {typeof visibleToAi === "boolean" && onToggleVisibleToAi && (
            <NovelcrafterActionTooltip
              content={visibleToAi ? t("ncTipVisibleToAiOn") : t("ncTipVisibleToAiOff")}
              side="bottom"
            >
              <button
                type="button"
                aria-pressed={visibleToAi}
                onClick={onToggleVisibleToAi}
                className={cn(
                  "inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none",
                  visibleToAi
                    ? "bg-(--success)/10 border-(--success)/30 text-(--success)"
                    : "bg-(--raised) border-(--line) text-(--muted)"
                )}
              >
                {visibleToAi ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                <span>
                  {visibleToAi ? t("novelcrafterVisibleToAI") : t("novelcrafterHiddenFromAI")}
                </span>
              </button>
            </NovelcrafterActionTooltip>
          )}

          {aiTarget && onRunAiAction && (
            <div className="flex items-center gap-1.5">
              <PromptSourceTooltip
                actionKey={`bible:${aiTarget}`}
                actionMode="generate"
                bibleTarget={aiTarget}
                fallbackTooltip={t("ncTipBibleGenerate")}
                disabled={isStreaming}
              >
                <button
                  type="button"
                  disabled={isStreaming}
                  aria-busy={isGeneratingThis || undefined}
                  onClick={() => handleRun("generate")}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-(--accent) text-(--on-accent) hover:brightness-110 disabled:opacity-50 text-xs font-semibold shadow-xs focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
                >
                  {isGeneratingThis ? (
                    <Loader2
                      aria-hidden="true"
                      className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none"
                    />
                  ) : (
                    <Wand2 aria-hidden="true" className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isGeneratingThis
                      ? t("novelcrafterGeneratingBtn")
                      : aiTarget === "outline"
                        ? t("novelcrafterGenerateOutlineCta")
                        : t("novelcrafterGenerateBtn")}
                  </span>
                </button>
              </PromptSourceTooltip>
              <PromptSourceTooltip
                actionKey={`bible:${aiTarget}`}
                actionMode="rewrite"
                bibleTarget={aiTarget}
                fallbackTooltip={t("ncTipBibleRewrite")}
                disabled={isStreaming}
              >
                <button
                  type="button"
                  disabled={isStreaming}
                  aria-pressed={rewriteOpen}
                  aria-busy={isRewritingThis || undefined}
                  onClick={() => setRewriteOpen((p) => !p)}
                  className={cn(
                    "inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-medium transition-colors disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none",
                    isRewritingThis
                      ? "bg-(--surface) border-(--accent) text-(--accent) disabled:opacity-90"
                      : rewriteOpen
                        ? "bg-(--raised) border-(--accent) text-(--accent)"
                        : "bg-(--raised) hover:bg-(--raised-hover) border-(--line) text-(--text)"
                  )}
                >
                  {isRewritingThis ? (
                    <Loader2
                      aria-hidden="true"
                      className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none"
                    />
                  ) : (
                    <RefreshCw aria-hidden="true" className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isRewritingThis ? t("novelcrafterRewritingBtn") : t("novelcrafterRewriteBtn")}
                  </span>
                </button>
              </PromptSourceTooltip>
            </div>
          )}
        </div>
      </div>

      {rewriteOpen && aiTarget && onRunAiAction && (
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={rewriteInstruction}
              onChange={(e) => setRewriteInstruction(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === "Enter" && !runRewriteDisabled) handleRun("rewrite");
              }}
              placeholder={t("novelcrafterRewriteInstructionPlaceholder")}
              aria-label={t("novelcrafterRewriteInstructionPlaceholder")}
              className="flex-1 min-w-0 h-8 rounded-lg border border-(--line) bg-(--raised) px-3 text-xs text-(--text) placeholder:text-(--muted) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
            />
            <PromptSourceTooltip
              actionKey={`bible:${aiTarget}`}
              actionMode="rewrite"
              bibleTarget={aiTarget}
              fallbackTooltip={t("ncTipBibleRewrite")}
              disabled={runRewriteDisabled}
            >
              <button
                type="button"
                disabled={runRewriteDisabled}
                aria-describedby={
                  needsInputToRewrite || hasWrittenChapters ? rewriteHintId : undefined
                }
                onClick={() => handleRun("rewrite")}
                className="h-8 px-3 rounded-lg bg-(--accent) text-(--on-accent) hover:brightness-110 disabled:opacity-50 text-xs font-semibold shrink-0 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
              >
                {t("novelcrafterRunAction")}
              </button>
            </PromptSourceTooltip>
          </div>
          {(needsInputToRewrite || hasWrittenChapters) && (
            <p id={rewriteHintId} className="text-xs text-(--muted)">
              {needsInputToRewrite
                ? t("novelcrafterBibleRewriteNeedInputHint")
                : t("novelcrafterBibleRewriteChaptersHint").replace(
                    "{count}",
                    String(writtenChaptersCount)
                  )}
            </p>
          )}
        </div>
      )}

      {aiTarget && <StoryBibleStreamingStatusCard target={aiTarget} onStopStream={onStopStream} />}

      {isOpen && <div className="pt-2">{children}</div>}
    </section>
  );
}
