// /app/features/novelcrafter/components/ChapterAiToolMenus.tsx
"use client";

import React, { useMemo, useState } from "react";
import { Info, Sparkles } from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { cn } from "@/lib/utils/cn";
import {
  buildCrossChapterSelection,
  type CrossChapterScopeMode,
} from "@/lib/features/novelcrafter/crossChapterFeedback";
import type { CrossChapterSummaryItem } from "@/lib/features/novelcrafter/streamSchemas";
import {
  MAX_WRITE_LENGTH_WORDS,
  MIN_WRITE_LENGTH_WORDS,
  NOVELCRAFTER_DEVELOPMENTAL_CRITERIA,
  NOVELCRAFTER_FEEDBACK_MODES,
  NOVELCRAFTER_TONE_SHIFTS,
  type NovelcrafterBrainstormCategory,
  type NovelcrafterChapter,
  type NovelcrafterDevelopmentalCriterion,
  type NovelcrafterFeedbackMode,
  type NovelcrafterToneShift,
  type NovelcrafterWriteMode,
} from "@/lib/features/novelcrafter/types";
import { clampWriteLengthWords } from "@/lib/features/novelcrafter/writeLength";
import ChapterAiBrainstormMenu from "./ChapterAiBrainstormMenu";
import {
  DEV_CRITERIA_LABELS,
  FEEDBACK_MODE_LABELS,
  LENGTH_PRESETS,
  TONE_LABELS,
} from "./ChapterAiToolbar";
import { CrossChapterFeedbackPanel } from "./CrossChapterFeedbackPanel";
import type { BatchSummarizeProgress } from "../hooks/useBatchChapterSummarizer";
import PromptSourceTooltip from "./PromptSourceTooltip";
import { NovelcrafterInlineHelpRow } from "./NovelcrafterHelpButton";

export type ActiveChapterToolMenu = "write" | "feedback" | "brainstorm" | null;

interface ChapterAiToolMenusProps {
  activeMenu: ActiveChapterToolMenu;
  isStreaming: boolean;
  chapters?: readonly NovelcrafterChapter[];
  onSelectChapter?: (chapterId: string) => void;
  onBatchSummarizeMissing?: (chapterIds: readonly string[]) => void;
  isBatchSummarizing?: boolean;
  batchSummarizeProgress?: BatchSummarizeProgress | null;
  onStopBatchSummarize?: () => void;
  onRunWrite: (params: {
    mode: NovelcrafterWriteMode;
    toneShift?: NovelcrafterToneShift;
    writeLengthWords?: number;
    keyDetails?: string;
    customInstruction?: string;
    subLabel: string;
  }) => void;
  onRunFeedback: (params: {
    mode: NovelcrafterFeedbackMode;
    criteria?: NovelcrafterDevelopmentalCriterion[];
    crossChapterSummaries?: CrossChapterSummaryItem[];
    customInstruction?: string;
    subLabel: string;
    ignoreSelection?: boolean;
    chapterProseOverride?: string;
  }) => void;
  onRunBrainstorm: (
    category: NovelcrafterBrainstormCategory,
    label: string,
    topic?: string
  ) => void;
}

const INPUT_CLS =
  "h-8 rounded-lg border border-(--line) bg-(--raised) px-3 text-xs text-(--text) placeholder:text-(--muted) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none";

export default function ChapterAiToolMenus({
  activeMenu,
  isStreaming,
  chapters = [],
  onSelectChapter,
  onBatchSummarizeMissing,
  isBatchSummarizing = false,
  batchSummarizeProgress = null,
  onStopBatchSummarize,
  onRunWrite,
  onRunFeedback,
  onRunBrainstorm,
}: ChapterAiToolMenusProps) {
  const { t } = useLanguage();
  const [guidedDirection, setGuidedDirection] = useState("");
  const [writeLengthWords, setWriteLengthWords] = useState<number>(300);
  const [customLengthDraft, setCustomLengthDraft] = useState<string>("300");
  const [keyDetails, setKeyDetails] = useState("");
  const [feedbackMode, setFeedbackMode] = useState<NovelcrafterFeedbackMode>("developmental");
  const [selectedCriteria, setSelectedCriteria] = useState<NovelcrafterDevelopmentalCriterion[]>([
    ...NOVELCRAFTER_DEVELOPMENTAL_CRITERIA,
  ]);
  const [customFeedbackFocus, setCustomFeedbackFocus] = useState("");
  const [crossScope, setCrossScope] = useState<CrossChapterScopeMode>("all");
  const [crossRangeStart, setCrossRangeStart] = useState<number>(1);
  const [crossRangeEnd, setCrossRangeEnd] = useState<number>(Math.max(1, chapters.length));
  const [crossCustomFocus, setCrossCustomFocus] = useState("");
  const [previewWriteMode, setPreviewWriteMode] = useState<"auto" | "guided" | "tone_shift">(
    "auto"
  );

  const crossSelection = useMemo(
    () =>
      buildCrossChapterSelection({
        chapters,
        scope: crossScope,
        rangeStart: crossRangeStart,
        rangeEnd: crossRangeEnd,
      }),
    [chapters, crossScope, crossRangeStart, crossRangeEnd]
  );

  if (!activeMenu) return null;

  const toggleCriterion = (crit: NovelcrafterDevelopmentalCriterion) =>
    setSelectedCriteria((prev) =>
      prev.includes(crit) ? prev.filter((c) => c !== crit) : [...prev, crit]
    );
  const triggerGuidedWrite = () =>
    onRunWrite({
      mode: "guided",
      writeLengthWords,
      keyDetails: keyDetails.trim() || undefined,
      customInstruction: guidedDirection.trim(),
      subLabel: t("novelcrafterWriteGuided"),
    });

  return (
    <div className="space-y-2.5 max-h-[60dvh] overflow-y-auto custom-scrollbar pr-1">
      {activeMenu === "write" && (
        <div className="space-y-2.5">
          <NovelcrafterInlineHelpRow
            topicId="write_continue"
            promptContext={{ actionKey: `write:${previewWriteMode}` }}
            label={
              <span className="flex items-center gap-1.5 text-xs text-(--muted)">
                <Info className="w-3.5 h-3.5 text-(--accent) shrink-0" />
                <span>{t("novelcrafterWriteTooltip")}</span>
              </span>
            }
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-medium text-(--muted) shrink-0">
                {t("novelcrafterWriteLengthLabel")}:
              </span>
              <div className="flex items-center gap-1 flex-wrap">
                {LENGTH_PRESETS.map((len) => (
                  <button
                    key={len}
                    type="button"
                    aria-pressed={writeLengthWords === len}
                    onClick={() => {
                      setWriteLengthWords(len);
                      setCustomLengthDraft(String(len));
                    }}
                    className={cn(
                      "px-2 py-1 rounded-md border text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none",
                      writeLengthWords === len
                        ? "bg-transparent border-(--accent) text-(--accent)"
                        : "bg-(--raised) border-(--line) text-(--muted) hover:text-(--text)"
                    )}
                  >
                    ~{len}
                  </button>
                ))}
                <div className="inline-flex items-center gap-1.5 ml-1">
                  <input
                    type="number"
                    min={MIN_WRITE_LENGTH_WORDS}
                    max={MAX_WRITE_LENGTH_WORDS}
                    step={50}
                    inputMode="numeric"
                    value={customLengthDraft}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomLengthDraft(val);
                      if (val.trim()) {
                        setWriteLengthWords(clampWriteLengthWords(val, writeLengthWords));
                      }
                    }}
                    onBlur={() => {
                      const clamped = clampWriteLengthWords(customLengthDraft, writeLengthWords);
                      setWriteLengthWords(clamped);
                      setCustomLengthDraft(String(clamped));
                    }}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                      if (e.key === "Enter") {
                        const clamped = clampWriteLengthWords(customLengthDraft, writeLengthWords);
                        setWriteLengthWords(clamped);
                        setCustomLengthDraft(String(clamped));
                      }
                    }}
                    aria-label={t("novelcrafterWriteLengthCustomLabel")}
                    className="w-20 h-7 rounded-md border border-(--line) bg-(--raised) px-2 text-xs font-medium text-(--text) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
                  />
                  <span className="text-xs text-(--muted)">
                    {t("novelcrafterWriteLengthCustomHint")}
                  </span>
                </div>
              </div>
            </div>
            <input
              type="text"
              value={keyDetails}
              onChange={(e) => setKeyDetails(e.target.value)}
              placeholder={t("novelcrafterKeyDetailsPlaceholder")}
              aria-label={t("novelcrafterKeyDetailsLabel")}
              className={INPUT_CLS}
            />
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <PromptSourceTooltip
              actionKey="write:auto"
              fallbackTooltip={t("ncTipWriteAuto")}
              disabled={isStreaming}
              side="bottom"
            >
              <button
                type="button"
                disabled={isStreaming}
                onMouseEnter={() => setPreviewWriteMode("auto")}
                onFocus={() => setPreviewWriteMode("auto")}
                onClick={() => {
                  setPreviewWriteMode("auto");
                  onRunWrite({
                    mode: "auto",
                    writeLengthWords,
                    keyDetails: keyDetails.trim() || undefined,
                    subLabel: t("novelcrafterWriteAuto"),
                  });
                }}
                className="px-3.5 py-1.5 rounded-lg bg-(--accent) text-(--on-accent) hover:brightness-110 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-(--ring) shrink-0"
              >
                {t("novelcrafterWriteAuto")}
              </button>
            </PromptSourceTooltip>
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <input
                type="text"
                value={guidedDirection}
                onChange={(e) => setGuidedDirection(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && triggerGuidedWrite()}
                placeholder={t("novelcrafterGuidedPromptPlaceholder")}
                aria-label={t("novelcrafterGuidedPromptPlaceholder")}
                className={`flex-1 min-w-0 ${INPUT_CLS}`}
              />
              <PromptSourceTooltip
                actionKey="write:guided"
                fallbackTooltip={t("ncTipWriteGuided")}
                disabled={isStreaming}
                side="bottom"
              >
                <button
                  type="button"
                  disabled={isStreaming}
                  onMouseEnter={() => setPreviewWriteMode("guided")}
                  onFocus={() => setPreviewWriteMode("guided")}
                  onClick={() => {
                    setPreviewWriteMode("guided");
                    triggerGuidedWrite();
                  }}
                  className="px-3 py-1.5 rounded-lg border border-(--line) bg-(--raised) hover:bg-(--raised-hover) text-xs font-semibold text-(--text) transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) shrink-0"
                >
                  {t("novelcrafterWriteGuided")}
                </button>
              </PromptSourceTooltip>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap pt-1">
            <span className="text-xs font-semibold text-(--muted) mr-1">
              {t("novelcrafterWriteToneShift")}:
            </span>
            {NOVELCRAFTER_TONE_SHIFTS.map((tone) => (
              <PromptSourceTooltip
                key={tone}
                actionKey="write:tone_shift"
                fallbackTooltip={t("ncTipWriteTone")}
                disabled={isStreaming}
                side="bottom"
              >
                <button
                  type="button"
                  disabled={isStreaming}
                  onMouseEnter={() => setPreviewWriteMode("tone_shift")}
                  onFocus={() => setPreviewWriteMode("tone_shift")}
                  onClick={() => {
                    setPreviewWriteMode("tone_shift");
                    onRunWrite({
                      mode: "tone_shift",
                      toneShift: tone,
                      writeLengthWords,
                      keyDetails: keyDetails.trim() || undefined,
                      subLabel: `${t("novelcrafterWriteToneShift")}: ${t(TONE_LABELS[tone])}`,
                    });
                  }}
                  className="px-2.5 py-1 rounded-full border border-(--line) bg-(--raised) hover:bg-(--raised-hover) text-xs font-medium text-(--text) transition-colors focus-visible:ring-2 focus-visible:ring-(--ring)"
                >
                  {t(TONE_LABELS[tone])}
                </button>
              </PromptSourceTooltip>
            ))}
          </div>
        </div>
      )}

      {activeMenu === "feedback" && (
        <div className="space-y-2.5">
          <NovelcrafterInlineHelpRow
            topicId="feedback_ai"
            promptContext={{ actionKey: `feedback:${feedbackMode}` }}
            label={
              <span className="flex items-center gap-1.5 text-xs text-(--muted)">
                <Info className="w-3.5 h-3.5 text-(--accent) shrink-0" />
                <span>{t("novelcrafterFeedbackTooltip")}</span>
              </span>
            }
          />
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {NOVELCRAFTER_FEEDBACK_MODES.map((mode) => {
              const info = FEEDBACK_MODE_LABELS[mode];
              return (
                <PromptSourceTooltip
                  key={mode}
                  actionKey={`feedback:${mode}`}
                  fallbackTooltip={t(info.desc)}
                  side="bottom"
                >
                  <button
                    type="button"
                    aria-pressed={feedbackMode === mode}
                    onClick={() => setFeedbackMode(mode)}
                    className={cn(
                      "p-2 rounded-xl border text-left transition-[background-color,border-color,color] focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none",
                      feedbackMode === mode
                        ? "bg-transparent border-(--accent) text-(--text)"
                        : "bg-(--raised) border-(--line) text-(--text) hover:border-(--accent)/50"
                    )}
                  >
                    <p className="text-xs font-bold text-(--text)">{t(info.title)}</p>
                    <p className="text-xs text-(--muted) line-clamp-1">{t(info.desc)}</p>
                  </button>
                </PromptSourceTooltip>
              );
            })}
          </div>
          {feedbackMode === "developmental" && (
            <div className="flex items-center gap-1.5 flex-wrap">
              {NOVELCRAFTER_DEVELOPMENTAL_CRITERIA.map((crit) => {
                const active = selectedCriteria.includes(crit);
                return (
                  <button
                    key={crit}
                    type="button"
                    onClick={() => toggleCriterion(crit)}
                    aria-pressed={active}
                    className={cn(
                      "px-2.5 py-1 rounded-full border text-xs font-medium transition-colors",
                      active
                        ? "bg-transparent border-(--accent) text-(--accent)"
                        : "bg-(--raised) border-(--line) text-(--muted)"
                    )}
                  >
                    {t(DEV_CRITERIA_LABELS[crit])}
                  </button>
                );
              })}
            </div>
          )}
          {feedbackMode === "cross_chapter" && (
            <CrossChapterFeedbackPanel
              totalChapters={chapters.length}
              scope={crossScope}
              onChangeScope={setCrossScope}
              rangeStart={crossRangeStart}
              rangeEnd={crossRangeEnd}
              onChangeRangeStart={setCrossRangeStart}
              onChangeRangeEnd={setCrossRangeEnd}
              selectionResult={crossSelection}
              customFocus={crossCustomFocus}
              onChangeCustomFocus={setCrossCustomFocus}
              onJumpToChapter={onSelectChapter}
              onBatchSummarizeMissing={onBatchSummarizeMissing}
              isBatchSummarizing={isBatchSummarizing}
              batchSummarizeProgress={batchSummarizeProgress}
              onStopBatchSummarize={onStopBatchSummarize}
            />
          )}
          {feedbackMode === "custom" && (
            <input
              type="text"
              value={customFeedbackFocus}
              onChange={(e) => setCustomFeedbackFocus(e.target.value)}
              placeholder={t("novelcrafterFeedbackCustomPlaceholder")}
              aria-label={t("novelcrafterFeedbackCustomPlaceholder")}
              className={`w-full ${INPUT_CLS}`}
            />
          )}
          <div className="flex justify-end">
            <PromptSourceTooltip
              actionKey={`feedback:${feedbackMode}`}
              fallbackTooltip={t(FEEDBACK_MODE_LABELS[feedbackMode].desc)}
              disabled={isStreaming}
              side="bottom"
            >
              <button
                type="button"
                disabled={
                  isStreaming || (feedbackMode === "cross_chapter" && !crossSelection.canRun)
                }
                onClick={() => {
                  if (feedbackMode === "cross_chapter") {
                    const rangeLabel =
                      crossSelection.summarizedItems.length > 0
                        ? ` (#${crossSelection.summarizedItems[0].chapterIndex}–#${crossSelection.summarizedItems[crossSelection.summarizedItems.length - 1].chapterIndex})`
                        : "";
                    onRunFeedback({
                      mode: "cross_chapter",
                      crossChapterSummaries: crossSelection.summarizedItems,
                      customInstruction: crossCustomFocus.trim() || undefined,
                      subLabel: `${t("novelcrafterFeedbackCrossChapter")}${rangeLabel}`,
                    });
                    return;
                  }
                  onRunFeedback({
                    mode: feedbackMode,
                    criteria: feedbackMode === "developmental" ? selectedCriteria : undefined,
                    customInstruction:
                      feedbackMode === "custom" ? customFeedbackFocus.trim() : undefined,
                    subLabel: `${t("novelcrafterSlotFeedback")} · ${t(FEEDBACK_MODE_LABELS[feedbackMode].title)}`,
                  });
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-(--accent) text-(--on-accent) hover:brightness-110 disabled:opacity-50 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-(--ring)"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {feedbackMode === "developmental"
                    ? t("novelcrafterFeedbackRunDevelopmental")
                    : feedbackMode === "cross_chapter"
                      ? t("novelcrafterCrossChapterRunBtn")
                      : t("novelcrafterRunAction")}
                </span>
              </button>
            </PromptSourceTooltip>
          </div>
        </div>
      )}

      {activeMenu === "brainstorm" && (
        <ChapterAiBrainstormMenu isStreaming={isStreaming} onRunBrainstorm={onRunBrainstorm} />
      )}
    </div>
  );
}
