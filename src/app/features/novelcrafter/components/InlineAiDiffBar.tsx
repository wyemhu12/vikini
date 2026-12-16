// /app/features/novelcrafter/components/InlineAiDiffBar.tsx
"use client";

import React from "react";
import { Check, Loader2, RefreshCw, Sparkles, Square, X } from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type {
  InlineAiDiffModifier,
  InlineAiDiffState,
} from "@/lib/features/novelcrafter/inlineDiffState";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";

export interface InlineAiDiffBarProps {
  diffState: InlineAiDiffState | null;
  onAccept: () => void;
  onDiscard: () => void;
  onRetry: (modifier: InlineAiDiffModifier) => void;
  onStopStream?: () => void;
}

export default function InlineAiDiffBar({
  diffState,
  onAccept,
  onDiscard,
  onRetry,
  onStopStream,
}: InlineAiDiffBarProps) {
  const { t } = useLanguage();
  if (!diffState) return null;

  const isStreaming = diffState.status === "streaming";

  return (
    <div
      role="region"
      aria-label={t("novelcrafterInlineDiffRegionAria")}
      data-testid="inline-ai-diff-bar"
      className="sticky bottom-[calc(var(--nc-kb-offset,0px)+1rem)] z-(--z-popover) mx-auto mt-4 w-fit max-w-[calc(100vw-2rem)] rounded-2xl border border-(--accent)/45 bg-(--surface)/95 backdrop-blur-md px-3 py-2 shadow-lg flex flex-wrap items-center gap-2"
    >
      {isStreaming ? (
        <>
          <span className="inline-flex items-center gap-2 text-xs font-medium text-(--accent)">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span>{t("novelcrafterInlineDiffStreaming")}</span>
          </span>
          {onStopStream && (
            <NovelcrafterActionTooltip content={t("ncTipStopStream")} side="top">
              <button
                type="button"
                onClick={onStopStream}
                data-testid="inline-diff-stop"
                className="inline-flex items-center gap-1 rounded-lg bg-(--danger) px-2.5 py-1 text-xs font-semibold text-(--danger-foreground) hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
              >
                <Square className="w-3 h-3 shrink-0" />
                <span>{t("stopBtn")}</span>
              </button>
            </NovelcrafterActionTooltip>
          )}
        </>
      ) : (
        <>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-(--accent) pr-1">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>{t("novelcrafterInlineDiffReady")}</span>
            <NovelcrafterHelpButton topicId="inline_ai_diff" side="top" align="start" />
          </span>

          <NovelcrafterActionTooltip content={t("ncTipDiffAccept")} side="top">
            <button
              type="button"
              onClick={onAccept}
              data-testid="inline-diff-accept"
              className="inline-flex items-center gap-1.5 rounded-lg bg-(--accent) px-3 py-1 text-xs font-semibold text-(--on-accent) hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
            >
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{t("novelcrafterInlineDiffAccept")}</span>
              <kbd className="rounded bg-(--surface)/25 px-1 text-xs font-mono">Tab</kbd>
            </button>
          </NovelcrafterActionTooltip>

          <NovelcrafterActionTooltip content={t("ncTipDiffDiscard")} side="top">
            <button
              type="button"
              onClick={onDiscard}
              data-testid="inline-diff-discard"
              className="inline-flex items-center gap-1.5 rounded-lg border border-(--line) bg-(--raised) px-2.5 py-1 text-xs font-medium text-(--text) hover:bg-(--raised-hover) transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
            >
              <X className="w-3.5 h-3.5 shrink-0" />
              <span>{t("novelcrafterInlineDiffDiscard")}</span>
              <kbd className="text-xs font-mono text-(--muted)">Esc</kbd>
            </button>
          </NovelcrafterActionTooltip>

          {diffState.allowRetry !== false && (
            <>
              <NovelcrafterActionTooltip content={t("ncTipDiffRetry")} side="top">
                <button
                  type="button"
                  onClick={() => onRetry("same")}
                  data-testid="inline-diff-retry"
                  className="inline-flex items-center gap-1 rounded-lg border border-(--line) bg-(--surface) px-2.5 py-1 text-xs font-medium text-(--text) hover:bg-(--raised) transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                >
                  <RefreshCw className="w-3 h-3 shrink-0" />
                  <span>{t("novelcrafterInlineDiffRetry")}</span>
                </button>
              </NovelcrafterActionTooltip>

              <NovelcrafterActionTooltip content={t("ncTipDiffShorter")} side="top">
                <button
                  type="button"
                  onClick={() => onRetry("shorter")}
                  data-testid="inline-diff-shorter"
                  className="rounded-lg border border-(--line) bg-(--surface) px-2 py-1 text-xs font-medium text-(--muted) hover:text-(--text) hover:bg-(--raised) transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                >
                  {t("novelcrafterInlineDiffShorter")}
                </button>
              </NovelcrafterActionTooltip>

              <NovelcrafterActionTooltip content={t("ncTipDiffLonger")} side="top">
                <button
                  type="button"
                  onClick={() => onRetry("longer")}
                  data-testid="inline-diff-longer"
                  className="rounded-lg border border-(--line) bg-(--surface) px-2 py-1 text-xs font-medium text-(--muted) hover:text-(--text) hover:bg-(--raised) transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                >
                  {t("novelcrafterInlineDiffLonger")}
                </button>
              </NovelcrafterActionTooltip>
            </>
          )}
        </>
      )}
    </div>
  );
}
