// /app/features/novelcrafter/components/StoryBibleStreamingStatusCard.tsx
"use client";

import React, { useEffect, useState } from "react";
import { Loader2, Square } from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { useNovelcrafterStreamStore } from "@/lib/features/novelcrafter/novelcrafterStreamStore";
import type { BibleAiSection } from "./StoryBibleSectionCard";
import NovelcrafterCardMetaBadges from "./NovelcrafterCardMetaBadges";
import { NovelcrafterThinkingDisclosure } from "./NovelcrafterThinkingDisclosure";

interface StoryBibleStreamingStatusCardProps {
  target: BibleAiSection;
  onStopStream?: () => void;
}

function formatElapsed(elapsedSec: number): string {
  const safe = Math.max(0, elapsedSec);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export const StoryBibleStreamingStatusCard = React.memo(function StoryBibleStreamingStatusCard({
  target,
  onStopStream,
}: StoryBibleStreamingStatusCardProps) {
  const { t } = useLanguage();
  const isStreaming = useNovelcrafterStreamStore((s) => s.isStreaming);
  const streamingText = useNovelcrafterStreamStore((s) => s.streamingText);
  const streamingThinking = useNovelcrafterStreamStore((s) => s.streamingThinking);
  const streamingMeta = useNovelcrafterStreamStore((s) => s.streamingMeta);

  const isActiveForTarget =
    isStreaming && streamingMeta?.feature === "bible" && streamingMeta?.bibleTarget === target;

  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!isActiveForTarget) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [isActiveForTarget, streamingMeta?.startedAtMs]);

  if (!isActiveForTarget || !streamingMeta) return null;

  const elapsedSec = Math.max(0, Math.floor((nowMs - (streamingMeta.startedAtMs ?? nowMs)) / 1000));
  const elapsedLabel = formatElapsed(elapsedSec);

  const statusText =
    !streamingThinking && !streamingText
      ? t("novelcrafterBibleStreamConnecting")
      : streamingThinking && !streamingText
        ? t("novelcrafterBibleStreamThinking")
        : t("novelcrafterBibleStreamWriting").replace(
            "{count}",
            streamingText.length.toLocaleString()
          );

  const showConnectingSkeleton = !streamingThinking && !streamingText;

  return (
    <div
      data-testid={`bible-streaming-card-${target}`}
      className="rounded-xl border border-(--accent)/60 bg-(--bg) p-3.5 space-y-2.5 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <Loader2
            aria-hidden="true"
            className="w-3.5 h-3.5 text-(--accent) animate-spin motion-reduce:animate-none shrink-0"
          />
          <span className="text-xs font-semibold text-(--accent) truncate">
            {streamingMeta.subLabel || t("novelcrafterBibleStreamingBanner")}
          </span>
        </span>

        <div className="inline-flex items-center gap-1.5 shrink-0">
          <span
            data-testid={`bible-stream-elapsed-${target}`}
            className="text-xs font-mono tabular-nums text-(--muted)"
          >
            {elapsedLabel}
          </span>
          {onStopStream && (
            <button
              type="button"
              onClick={onStopStream}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-(--danger) text-(--danger-foreground) hover:bg-(--danger-hover) text-xs font-semibold whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
            >
              <Square aria-hidden="true" className="w-2.5 h-2.5 fill-current" />
              <span>{t("stopBtn")}</span>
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
    </div>
  );
});
