// /app/features/novelcrafter/components/ChapterFeedbackStreamingCard.tsx
"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { parseFeedbackStreamProgress } from "@/lib/features/novelcrafter/feedbackParser";
import { useNovelcrafterStreamStore } from "@/lib/features/novelcrafter/novelcrafterStreamStore";
import NovelcrafterCardMetaBadges from "./NovelcrafterCardMetaBadges";
import { NovelcrafterThinkingDisclosure } from "./NovelcrafterThinkingDisclosure";

interface ChapterFeedbackStreamingCardProps {
  onStopStream?: () => void;
}

function formatElapsed(elapsedSec: number): string {
  const safe = Math.max(0, elapsedSec);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export const ChapterFeedbackStreamingCard = React.memo(function ChapterFeedbackStreamingCard({
  onStopStream,
}: ChapterFeedbackStreamingCardProps) {
  const { t } = useLanguage();
  const isStreaming = useNovelcrafterStreamStore((s) => s.isStreaming);
  const streamingText = useNovelcrafterStreamStore((s) => s.streamingText);
  const streamingThinking = useNovelcrafterStreamStore((s) => s.streamingThinking);
  const streamingMeta = useNovelcrafterStreamStore((s) => s.streamingMeta);

  const isSingleChapterFeedback =
    isStreaming &&
    streamingMeta?.feature === "feedback" &&
    streamingMeta?.feedbackMode !== "cross_chapter";

  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!isSingleChapterFeedback) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [isSingleChapterFeedback, streamingMeta?.startedAtMs]);

  const progress = useMemo(() => parseFeedbackStreamProgress(streamingText), [streamingText]);

  if (!isSingleChapterFeedback || !streamingMeta) return null;

  const elapsedSec = Math.max(0, Math.floor((nowMs - (streamingMeta.startedAtMs ?? nowMs)) / 1000));
  const elapsedLabel = formatElapsed(elapsedSec);

  const statusText =
    !streamingThinking && !streamingText
      ? t("novelcrafterFeedbackStreamConnecting")
      : streamingThinking && !streamingText
        ? t("novelcrafterFeedbackStreamThinking")
        : progress.isNoIssuesStreaming
          ? t("novelcrafterFeedbackStreamCheckingOk")
          : progress.completedCount > 0 && progress.hasInFlightItem
            ? t("novelcrafterFeedbackStreamWritingNext")
                .replace("{done}", String(progress.completedCount))
                .replace("{next}", String(progress.completedCount + 1))
            : progress.completedCount > 0
              ? t("novelcrafterFeedbackStreamFoundSoFar").replace(
                  "{count}",
                  String(progress.completedCount)
                )
              : progress.hasInFlightItem
                ? t("novelcrafterFeedbackStreamDraftingFirst")
                : t("novelcrafterFeedbackStreamWritingChars").replace(
                    "{count}",
                    String(progress.receivedChars)
                  );

  const showConnectingSkeleton = !streamingThinking && !streamingText;
  const showInFlightPreview =
    progress.hasInFlightItem &&
    Boolean(progress.inFlightCategory || progress.inFlightCommentPreview);

  return (
    <div
      data-testid="feedback-streaming-card"
      className="rounded-xl border border-(--accent)/60 bg-(--bg) p-3.5 space-y-2.5 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <Loader2
            aria-hidden="true"
            className="w-3.5 h-3.5 text-(--accent) animate-spin motion-reduce:animate-none shrink-0"
          />
          <span className="text-xs font-semibold text-(--accent) truncate">
            {streamingMeta.subLabel || t("novelcrafterSlotFeedback")}
          </span>
        </span>

        <div className="inline-flex items-center gap-1.5 shrink-0">
          <span
            data-testid="feedback-stream-elapsed"
            className="text-xs font-mono tabular-nums text-(--muted)"
          >
            {elapsedLabel}
          </span>
          {onStopStream && (
            <button
              type="button"
              onClick={onStopStream}
              className="px-2 py-0.5 rounded-md bg-(--danger) text-(--danger-foreground) hover:bg-(--danger-hover) text-xs font-semibold whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
            >
              {t("stopBtn")}
            </button>
          )}
        </div>
      </div>

      <NovelcrafterCardMetaBadges
        model={streamingMeta.model}
        routedModel={streamingMeta.routedModel}
        gemName={streamingMeta.gemName}
        personaName={streamingMeta.personaName}
      />

      <p role="status" aria-live="polite" className="text-xs font-medium text-(--text)">
        {statusText}
      </p>

      {showConnectingSkeleton && (
        <div aria-hidden="true" className="space-y-1.5 pt-0.5">
          <div className="h-2.5 w-4/5 rounded bg-(--raised) animate-pulse motion-reduce:animate-none" />
          <div className="h-2.5 w-3/5 rounded bg-(--raised) animate-pulse motion-reduce:animate-none" />
        </div>
      )}

      {streamingThinking && (
        <NovelcrafterThinkingDisclosure
          content={streamingThinking}
          defaultOpen={true}
          isStreaming={true}
        />
      )}

      {showInFlightPreview && (
        <div
          data-testid="feedback-in-flight-preview"
          className="rounded-lg border border-dashed border-(--accent)/40 bg-(--surface)/80 px-2.5 py-2 space-y-1"
        >
          {progress.inFlightCategory && (
            <span className="inline-block text-xs font-semibold text-(--accent)">
              {progress.inFlightCategory}
            </span>
          )}
          {progress.inFlightCommentPreview && (
            <p className="text-xs text-(--muted) leading-relaxed line-clamp-3">
              {progress.inFlightCommentPreview}
            </p>
          )}
        </div>
      )}
    </div>
  );
});
