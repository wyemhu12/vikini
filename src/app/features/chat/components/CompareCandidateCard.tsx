"use client";

import React from "react";
import { AlertCircle, Check, Clock, Loader2, Square } from "lucide-react";
import {
  canChooseCandidate,
  getCompareModelLabel,
  type CompareCandidateSide,
  type CompareCandidateState,
} from "@/lib/features/chat/compareChat";
import { AssistantBubbleHeader } from "./AssistantBubbleHeader";
import { ThinkingBlock, TypingDots } from "./BubbleHelpers";
import { BubbleMarkdown } from "./BubbleMarkdown";
import TokenBadge from "./TokenBadge";
import type { TranslationKey } from "@/lib/utils/translations";

export interface CompareCandidateCardProps {
  candidate: CompareCandidateState;
  committingSide: CompareCandidateSide | null;
  onStop: (side: CompareCandidateSide) => void;
  onChoose: (side: CompareCandidateSide) => void;
  t: (key: TranslationKey) => string;
}

function formatLatency(
  latencyMs: number | undefined,
  t: (key: TranslationKey) => string
): string | null {
  if (latencyMs === undefined || !Number.isFinite(latencyMs) || latencyMs < 0) return null;
  if (latencyMs < 1000) {
    return t("compareChatLatencyMs").replace("{ms}", String(Math.round(latencyMs)));
  }
  return t("compareChatLatencySec").replace("{sec}", (latencyMs / 1000).toFixed(1));
}

export function CompareCandidateCard({
  candidate,
  committingSide,
  onStop,
  onChoose,
  t,
}: CompareCandidateCardProps) {
  const displayName = getCompareModelLabel(candidate.resolvedModel || candidate.requestedModel);
  const isStreaming = candidate.status === "streaming";
  const isError = candidate.status === "error";
  const isAborted = candidate.status === "aborted";
  const isSavingThis = committingSide === candidate.side;
  const isAnySaving = committingSide !== null;
  const canPick = canChooseCandidate(candidate) && !isAnySaving;
  const latencyLabel = formatLatency(candidate.latencyMs, t);
  const sideLabel =
    candidate.side === "a" ? t("compareChatModelALabel") : t("compareChatModelBLabel");

  return (
    <article
      data-testid={`compare-card-${candidate.side}`}
      className="flex h-full min-w-0 flex-col rounded-2xl border border-(--line) bg-(--surface) p-4"
    >
      {/* Header */}
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2 border-b border-(--line) pb-3">
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex items-center gap-2">
            <span className="inline-flex items-center rounded-md border border-(--line) bg-(--raised) px-2 py-0.5 text-xs font-semibold text-(--muted)">
              {sideLabel}
            </span>
            {isStreaming && (
              <span className="inline-flex items-center gap-1 rounded-full bg-(--soft) px-2 py-0.5 text-xs font-medium text-(--accent)">
                <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin" />
                {t("compareChatStreaming")}
              </span>
            )}
            {candidate.status === "complete" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-(--success)/10 px-2 py-0.5 text-xs font-medium text-(--success)">
                <Check aria-hidden="true" className="h-3 w-3" />
                {t("compareChatComplete")}
              </span>
            )}
            {isAborted && (
              <span className="inline-flex items-center gap-1 rounded-full bg-(--raised) px-2 py-0.5 text-xs font-medium text-(--muted)">
                {t("compareChatAborted")}
              </span>
            )}
            {isError && (
              <span className="inline-flex items-center gap-1 rounded-full bg-(--danger)/10 px-2 py-0.5 text-xs font-medium text-(--danger)">
                <AlertCircle aria-hidden="true" className="h-3 w-3" />
                {t("compareChatError")}
              </span>
            )}
          </div>
          <AssistantBubbleHeader
            isStreaming={isStreaming}
            isStreamThinking={
              isStreaming && candidate.reasoning.length > 0 && candidate.content.length === 0
            }
            modelName={candidate.resolvedModel || candidate.requestedModel}
            modelLabel={displayName}
          />
        </div>

        {isStreaming && (
          <button
            type="button"
            onClick={() => onStop(candidate.side)}
            aria-label={t("compareChatStopCandidate")}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-(--line) bg-(--raised) px-2.5 py-1.5 text-xs font-medium text-(--text) transition-colors hover:bg-(--raised-hover) cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
          >
            <Square aria-hidden="true" className="h-3 w-3 fill-current" />
            <span>{t("stopGeneration")}</span>
          </button>
        )}
      </div>

      {/* Body */}
      <div className="min-h-[120px] flex-1 overflow-x-hidden">
        {isError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-(--danger)/30 bg-(--danger)/10 p-3 text-sm text-(--danger)"
          >
            <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="break-words">{candidate.error?.message || t("compareChatError")}</span>
          </div>
        ) : (
          <>
            {candidate.reasoning.length > 0 && (
              <ThinkingBlock content={candidate.reasoning} t={t} />
            )}
            {candidate.content.length > 0 ? (
              <BubbleMarkdown
                content={candidate.content}
                isBot
                isStreaming={isStreaming}
                isLastAssistant
              />
            ) : isStreaming ? (
              <TypingDots statusText={t("compareChatStreaming")} />
            ) : (
              <p className="text-sm text-(--muted)">{t("compareChatEmptyReply")}</p>
            )}
          </>
        )}
      </div>

      {/* Footer: telemetry + Choose Winner CTA */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-(--line) pt-3">
        <div className="flex flex-wrap items-center gap-3 text-xs text-(--muted)">
          {latencyLabel && (
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Clock aria-hidden="true" className="h-3.5 w-3.5" />
              {latencyLabel}
            </span>
          )}
          <TokenBadge
            totalTokenCount={candidate.usage?.totalTokenCount}
            promptTokenCount={candidate.usage?.promptTokenCount}
            candidatesTokenCount={candidate.usage?.candidatesTokenCount}
            thoughtsTokenCount={candidate.usage?.thoughtsTokenCount}
          />
        </div>

        <button
          type="button"
          disabled={!canPick}
          onClick={() => onChoose(candidate.side)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-(--accent) px-3.5 py-2 text-xs font-semibold text-(--on-accent) transition-[filter,scale,opacity] duration-150 ease-out hover:brightness-110 active:scale-[0.97] motion-reduce:active:scale-100 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
        >
          {isSavingThis ? (
            <>
              <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
              <span>{t("compareChatSavingWinner")}</span>
            </>
          ) : (
            <>
              <Check aria-hidden="true" className="h-3.5 w-3.5" />
              <span>{t("compareChatChooseWinner")}</span>
            </>
          )}
        </button>
      </div>
    </article>
  );
}
