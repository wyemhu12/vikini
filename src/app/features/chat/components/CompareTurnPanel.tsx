"use client";

import React, { useState } from "react";
import { Columns2, Square, X } from "lucide-react";
import {
  getCompareModelLabel,
  type CompareCandidateSide,
  type CompareTurnState,
} from "@/lib/features/chat/compareChat";
import { CompareCandidateCard } from "./CompareCandidateCard";
import type { TranslationKey } from "@/lib/utils/translations";

export interface CompareTurnPanelProps {
  compareTurn: CompareTurnState;
  onStopCandidate: (side: CompareCandidateSide) => void;
  onStopAll: () => void;
  onChooseWinner: (side: CompareCandidateSide) => void;
  onDismiss: () => void;
  t: (key: TranslationKey) => string;
}

export function CompareTurnPanel({
  compareTurn,
  onStopCandidate,
  onStopAll,
  onChooseWinner,
  onDismiss,
  t,
}: CompareTurnPanelProps) {
  const [mobileTab, setMobileTab] = useState<CompareCandidateSide>("a");
  const isAnyStreaming =
    compareTurn.candidates.a.status === "streaming" ||
    compareTurn.candidates.b.status === "streaming";
  const isCommitting = compareTurn.committingSide !== null;

  const modelALabel = getCompareModelLabel(
    compareTurn.candidates.a.resolvedModel || compareTurn.candidates.a.requestedModel
  );
  const modelBLabel = getCompareModelLabel(
    compareTurn.candidates.b.resolvedModel || compareTurn.candidates.b.requestedModel
  );

  return (
    <section
      aria-label={t("compareChatPanelTitle")}
      data-testid="compare-turn-panel"
      className="my-4 w-full min-w-0 space-y-3 rounded-2xl border border-(--accent)/30 bg-(--raised) p-3 sm:p-4"
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-(--text)">
            <Columns2 aria-hidden="true" className="h-4 w-4 shrink-0 text-(--accent)" />
            <span>{t("compareChatPanelTitle")}</span>
          </div>
          <p className="text-xs text-(--muted)">{t("compareChatHintPickOne")}</p>
        </div>

        <div className="flex items-center gap-2">
          {isAnyStreaming && (
            <button
              type="button"
              onClick={onStopAll}
              disabled={isCommitting}
              className="inline-flex items-center gap-1.5 rounded-lg border border-(--line) bg-(--surface) px-2.5 py-1.5 text-xs font-medium text-(--text) transition-colors hover:bg-(--raised-hover) disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
            >
              <Square aria-hidden="true" className="h-3 w-3 fill-current" />
              <span>{t("compareChatStopAll")}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onDismiss}
            disabled={isCommitting}
            className="inline-flex items-center gap-1 rounded-lg border border-(--line) bg-(--surface) px-2.5 py-1.5 text-xs font-medium text-(--muted) transition-colors hover:text-(--text) hover:bg-(--raised-hover) disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
          >
            <X aria-hidden="true" className="h-3.5 w-3.5" />
            <span>{t("compareChatDismiss")}</span>
          </button>
        </div>
      </div>

      {/* Mobile Tab Switcher (< md) */}
      <div
        role="tablist"
        aria-label={t("compareChatPanelTitle")}
        className="grid grid-cols-2 gap-1 rounded-xl border border-(--line) bg-(--surface) p-1 md:hidden"
      >
        {(
          [
            { side: "a" as const, label: modelALabel },
            { side: "b" as const, label: modelBLabel },
          ] as const
        ).map(({ side, label }) => {
          const selected = mobileTab === side;
          return (
            <button
              key={side}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`compare-tabpanel-${side}`}
              onClick={() => setMobileTab(side)}
              className={`min-w-0 truncate rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) ${
                selected
                  ? "bg-(--accent) text-(--on-accent)"
                  : "text-(--muted) hover:text-(--text) hover:bg-(--raised-hover)"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Desktop 2-column grid / Mobile active tab */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div
          id="compare-tabpanel-a"
          role="tabpanel"
          className={mobileTab === "a" ? "block min-w-0" : "hidden md:block md:min-w-0"}
        >
          <CompareCandidateCard
            candidate={compareTurn.candidates.a}
            committingSide={compareTurn.committingSide}
            onStop={onStopCandidate}
            onChoose={onChooseWinner}
            t={t}
          />
        </div>
        <div
          id="compare-tabpanel-b"
          role="tabpanel"
          className={mobileTab === "b" ? "block min-w-0" : "hidden md:block md:min-w-0"}
        >
          <CompareCandidateCard
            candidate={compareTurn.candidates.b}
            committingSide={compareTurn.committingSide}
            onStop={onStopCandidate}
            onChoose={onChooseWinner}
            t={t}
          />
        </div>
      </div>
    </section>
  );
}
