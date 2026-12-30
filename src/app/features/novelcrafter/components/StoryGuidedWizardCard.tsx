// /app/features/novelcrafter/components/StoryGuidedWizardCard.tsx
"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  Loader2,
  RefreshCw,
  Sparkles,
  Square,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";
import { DEFAULT_STYLE_PRESET_ID, STYLE_PRESETS } from "@/lib/features/novelcrafter/stylePresets";
import {
  parseStoryBlueprintOutput,
  parseWizardInterviewOutput,
  type ParsedStoryBlueprint,
  type WizardInterviewQuestion,
  type WizardSeedConfig,
} from "@/lib/features/novelcrafter/storyWizardPrompts";
import {
  NOVELCRAFTER_TARGET_CHAPTER_WORDS_OPTIONS,
  type NovelcrafterRoutingConfig,
  type NovelcrafterStoryFormat,
  type StoryBible,
} from "@/lib/features/novelcrafter/types";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import type { TranslationKey } from "@/lib/utils/translations";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { runNovelcrafterWizardStream } from "../utils/storyWizardStream";
import { NovelcrafterThinkingDisclosure } from "./NovelcrafterThinkingDisclosure";

const wizardLogger = logger.withContext("StoryGuidedWizardCard");

type WizardStep = 1 | 2 | 3;
type WizardStreamPhase = "connecting" | "thinking" | "writing";

function formatElapsedClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

const FORMAT_OPTIONS: ReadonlyArray<{ id: NovelcrafterStoryFormat; labelKey: TranslationKey }> = [
  { id: "one_shot", labelKey: "ncStoryFormatOneShot" },
  { id: "short_series", labelKey: "ncStoryFormatShortSeries" },
  { id: "novella", labelKey: "ncStoryFormatNovella" },
  { id: "novel", labelKey: "ncStoryFormatNovel" },
];

const TONE_CHIPS: readonly TranslationKey[] = [
  "ncWizardToneTwist",
  "ncWizardToneEmotional",
  "ncWizardToneFast",
  "ncWizardToneOpen",
  "ncWizardToneWitty",
];

const DEFAULT_ROUTING: NovelcrafterRoutingConfig = {
  masterGemId: null,
  masterPersonaId: null,
  featurePersonas: {
    bible: "inherit",
    write: "inherit",
    rewrite: "inherit",
    feedback: "inherit",
    expand: "inherit",
    brainstorm: "inherit",
  },
};

export interface StoryGuidedWizardCardProps {
  storyBible: StoryBible;
  conversationId: string | null;
  selectedModel: string;
  allowedModelIds?: ReadonlySet<string>;
  routing?: NovelcrafterRoutingConfig;
  ensureActiveStory?: () => Promise<string | null>;
  onApplyBlueprint: (blueprint: ParsedStoryBlueprint, config: WizardSeedConfig) => void;
  onDismiss: () => void;
}

export default function StoryGuidedWizardCard({
  storyBible,
  conversationId,
  selectedModel,
  allowedModelIds,
  routing = DEFAULT_ROUTING,
  ensureActiveStory,
  onApplyBlueprint,
  onDismiss,
}: StoryGuidedWizardCardProps) {
  const { t } = useLanguage();
  const ideaId = useId();
  const ideaHintId = useId();
  const styleSelectId = useId();
  const extraId = useId();

  const [step, setStep] = useState<WizardStep>(1);
  const [idea, setIdea] = useState(storyBible.braindump || "");
  const [storyFormat, setStoryFormat] = useState<NovelcrafterStoryFormat>(
    storyBible.storyFormat ?? "short_series"
  );
  const [chapterCount, setChapterCount] = useState(6);
  const [targetChapterWords, setTargetChapterWords] = useState<number>(
    storyBible.targetChapterWords ?? 3500
  );
  const [selectedTones, setSelectedTones] = useState<TranslationKey[]>(["ncWizardToneTwist"]);
  const [stylePresetId, setStylePresetId] = useState(
    storyBible.stylePresetId || DEFAULT_STYLE_PRESET_ID
  );

  const [questions, setQuestions] = useState<WizardInterviewQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [extraNotes, setExtraNotes] = useState("");
  const [blueprint, setBlueprint] = useState<ParsedStoryBlueprint | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [streamPhase, setStreamPhase] = useState<WizardStreamPhase>("connecting");
  const [streamThinking, setStreamThinking] = useState("");
  const [streamOutputChars, setStreamOutputChars] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!isLoading) return;
    setElapsedSec(0);
    const timerId = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => {
      clearInterval(timerId);
    };
  }, [isLoading]);

  const resetStreamProgress = () => {
    setElapsedSec(0);
    setStreamPhase("connecting");
    setStreamThinking("");
    setStreamOutputChars(0);
  };

  const renderStreamLoadingPanel = (loadingLabelKey: TranslationKey) => {
    const phaseText =
      streamPhase === "writing"
        ? t("ncWizardStreamPhaseWriting").replace("{count}", String(streamOutputChars))
        : streamPhase === "thinking"
          ? t("ncWizardStreamPhaseThinking").replace("{count}", String(streamThinking.length))
          : t("ncWizardStreamPhaseConnecting");

    return (
      <div className="rounded-xl border border-(--line) bg-(--raised)/60 p-6 text-center space-y-3">
        <div className="inline-flex flex-wrap items-center justify-center gap-2 text-sm font-medium text-(--accent)">
          <Loader2
            aria-hidden="true"
            className="w-4 h-4 shrink-0 animate-spin motion-reduce:animate-none"
          />
          <span>{t(loadingLabelKey)}</span>
          <span className="shrink-0 rounded-full border border-(--line) bg-(--surface) px-2 py-0.5 text-xs font-semibold text-(--text) tabular-nums">
            {formatElapsedClock(elapsedSec)}
          </span>
        </div>
        <p role="status" aria-live="polite" className="text-xs text-(--muted) tabular-nums">
          {phaseText}
        </p>
        {streamPhase === "connecting" && (
          <div
            aria-hidden="true"
            className="mx-auto max-w-sm space-y-2 pt-1 animate-pulse motion-reduce:animate-none"
          >
            <div className="h-2.5 w-3/4 mx-auto rounded-full bg-(--surface)" />
            <div className="h-2.5 w-1/2 mx-auto rounded-full bg-(--surface)" />
          </div>
        )}
        {streamThinking.length > 0 && (
          <div className="text-left max-w-xl mx-auto">
            <NovelcrafterThinkingDisclosure
              content={streamThinking}
              defaultOpen={false}
              isStreaming={true}
            />
          </div>
        )}
        <Button type="button" variant="outline" size="sm" onClick={() => abortRef.current?.abort()}>
          <Square aria-hidden="true" className="w-3.5 h-3.5 fill-current mr-1.5" />
          {t("stopBtn")}
        </Button>
      </div>
    );
  };

  const handleSelectFormat = (nextFormat: NovelcrafterStoryFormat) => {
    setStoryFormat(nextFormat);
    if (nextFormat === "one_shot") setChapterCount(1);
    else if (nextFormat === "short_series") setChapterCount(6);
    else if (nextFormat === "novella") setChapterCount(12);
    else setChapterCount(16);
  };

  const toggleTone = (key: TranslationKey) => {
    setSelectedTones((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const buildNotesSummary = (includeAnswers: boolean) => {
    const toneLabels = selectedTones.map((key) => t(key)).join(", ");
    const lines = [
      `Target chapter count: ${storyFormat === "one_shot" ? 1 : chapterCount}`,
      toneLabels ? `Desired tone / ending: ${toneLabels}` : "",
    ];
    if (includeAnswers) {
      for (const q of questions) {
        const picked = answers[q.id];
        if (picked) lines.push(`Q: ${q.question} -> A: ${picked}`);
      }
      if (extraNotes.trim()) {
        lines.push(`Additional notes: ${extraNotes.trim()}`);
      }
    }
    return lines.filter(Boolean).join("\n");
  };

  const runInterview = async () => {
    if (!idea.trim() || isLoading) return;
    setErrorMessage(null);
    resetStreamProgress();
    setStep(2);
    setIsLoading(true);
    const ac = new AbortController();
    abortRef.current = ac;

    try {
      const targetId = conversationId || (await ensureActiveStory?.());
      if (!targetId) throw new Error(t("ncWizardInterviewFailed"));

      const raw = await runNovelcrafterWizardStream({
        conversationId: targetId,
        model: selectedModel,
        allowedModelIds,
        routing,
        storyBible: {
          ...storyBible,
          braindump: idea.trim(),
          braindumpVisibleToAI: true,
          storyFormat,
          targetChapterWords,
          styleMode: "featured",
          stylePresetId,
          styleVisibleToAI: true,
        },
        wizardTask: "interview",
        customInstruction: buildNotesSummary(false),
        emptyStreamErrorMessage: t("novelcrafterEmptyStreamError"),
        streamErrorFallbackMessage: t("novelcrafterStreamErrorFallback"),
        signal: ac.signal,
        onThinking: (acc) => {
          if (ac.signal.aborted || !mountedRef.current) return;
          setStreamThinking(acc);
          setStreamPhase((prev) => (prev === "writing" ? prev : "thinking"));
        },
        onToken: (acc) => {
          if (ac.signal.aborted || !mountedRef.current) return;
          setStreamOutputChars(acc.length);
          setStreamPhase("writing");
        },
      });
      if (!mountedRef.current || ac.signal.aborted) return;

      const parsed = parseWizardInterviewOutput(raw);
      setQuestions(parsed);
      const initialAnswers: Record<string, string> = {};
      for (const q of parsed) {
        if (q.options[0]) initialAnswers[q.id] = q.options[0];
      }
      setAnswers(initialAnswers);
      if (parsed.length === 0) {
        setErrorMessage(t("ncWizardInterviewEmpty"));
      }
    } catch (err: unknown) {
      if (ac.signal.aborted || !mountedRef.current) return;
      wizardLogger.error("Wizard interview failed:", err);
      const msg = err instanceof Error && err.message ? err.message : t("ncWizardInterviewFailed");
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      if (abortRef.current === ac) abortRef.current = null;
      if (mountedRef.current) setIsLoading(false);
    }
  };

  const runBlueprint = async (includeAnswers: boolean) => {
    if (!idea.trim() || isLoading) return;
    setErrorMessage(null);
    resetStreamProgress();
    setStep(3);
    setIsLoading(true);
    const ac = new AbortController();
    abortRef.current = ac;

    try {
      const targetId = conversationId || (await ensureActiveStory?.());
      if (!targetId) throw new Error(t("ncWizardBlueprintFailed"));

      const raw = await runNovelcrafterWizardStream({
        conversationId: targetId,
        model: selectedModel,
        allowedModelIds,
        routing,
        storyBible: {
          ...storyBible,
          braindump: idea.trim(),
          braindumpVisibleToAI: true,
          storyFormat,
          targetChapterWords,
          styleMode: "featured",
          stylePresetId,
          styleVisibleToAI: true,
          antiAiSlop: true,
        },
        wizardTask: "blueprint",
        customInstruction: buildNotesSummary(includeAnswers),
        emptyStreamErrorMessage: t("novelcrafterEmptyStreamError"),
        streamErrorFallbackMessage: t("novelcrafterStreamErrorFallback"),
        signal: ac.signal,
        onThinking: (acc) => {
          if (ac.signal.aborted || !mountedRef.current) return;
          setStreamThinking(acc);
          setStreamPhase((prev) => (prev === "writing" ? prev : "thinking"));
        },
        onToken: (acc) => {
          if (ac.signal.aborted || !mountedRef.current) return;
          setStreamOutputChars(acc.length);
          setStreamPhase("writing");
        },
      });
      if (!mountedRef.current || ac.signal.aborted) return;

      const parsed = parseStoryBlueprintOutput(raw);
      if (!parsed) {
        throw new Error(t("ncWizardBlueprintFailed"));
      }
      setBlueprint(parsed);
    } catch (err: unknown) {
      if (ac.signal.aborted || !mountedRef.current) return;
      wizardLogger.error("Wizard blueprint failed:", err);
      const msg = err instanceof Error && err.message ? err.message : t("ncWizardBlueprintFailed");
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      if (abortRef.current === ac) abortRef.current = null;
      if (mountedRef.current) setIsLoading(false);
    }
  };

  const handleApply = () => {
    if (!blueprint) return;
    onApplyBlueprint(blueprint, {
      idea: idea.trim(),
      storyFormat,
      targetChapterWords,
      stylePresetId,
    });
    toast.success(t("ncWizardApplySuccess"));
  };

  const ideaValid = idea.trim().length > 0;
  const steps: ReadonlyArray<{ num: WizardStep; labelKey: TranslationKey }> = [
    { num: 1, labelKey: "ncWizardStep1" },
    { num: 2, labelKey: "ncWizardStep2" },
    { num: 3, labelKey: "ncWizardStep3" },
  ];

  return (
    <div className="flex-1 min-h-0 flex items-start justify-center px-2 sm:px-3 py-6 md:px-6 md:py-10 overflow-y-auto custom-scrollbar">
      <section
        data-testid="story-guided-wizard-card"
        className="w-full max-w-2xl rounded-2xl border border-(--accent)/35 bg-(--surface) p-4 sm:p-5 md:p-7 shadow-sm space-y-5"
      >
        <header className="text-center space-y-2">
          <h2 className="text-xl md:text-2xl font-semibold text-(--text) tracking-tight">
            {t("ncWizardTitle")}
          </h2>
          <p className="text-xs md:text-sm text-(--muted)">{t("ncWizardSubtitle")}</p>
          <nav
            aria-label={t("ncWizardTitle")}
            className="flex flex-nowrap items-center justify-center gap-1 sm:gap-2 pt-1 text-xs overflow-x-auto [scrollbar-width:none]"
          >
            {steps.map(({ num, labelKey }, idx) => (
              <React.Fragment key={num}>
                <span
                  className={cn(
                    "font-semibold whitespace-nowrap shrink-0",
                    step === num
                      ? "text-(--accent)"
                      : step > num
                        ? "text-(--success)"
                        : "text-(--muted)"
                  )}
                >
                  {t(labelKey)}
                </span>
                {idx < steps.length - 1 && (
                  <ChevronRight
                    aria-hidden="true"
                    className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 text-(--muted)"
                  />
                )}
              </React.Fragment>
            ))}
          </nav>
        </header>

        {step === 1 && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor={ideaId} className="text-xs font-medium text-(--text)">
                {t("ncWizardIdeaLabel")}
              </label>
              <textarea
                id={ideaId}
                rows={3}
                value={idea}
                aria-describedby={!ideaValid ? ideaHintId : undefined}
                onChange={(e) => setIdea(e.target.value)}
                placeholder={t("ncWizardIdeaPlaceholder")}
                className="w-full rounded-xl border border-(--line) bg-(--bg) px-4 py-3 text-sm leading-relaxed text-(--text) placeholder:text-(--muted) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) resize-y"
              />
              {!ideaValid && (
                <p id={ideaHintId} className="text-xs text-(--muted)">
                  {t("ncWizardIdeaHintRequired")}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-(--muted)">
                {t("ncStoryFormatLabel")}
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {FORMAT_OPTIONS.map((opt) => {
                  const active = storyFormat === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectFormat(opt.id)}
                      className={cn(
                        "rounded-xl border px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                        active
                          ? "border-(--accent) bg-(--accent) text-(--on-accent)"
                          : "border-(--line) bg-(--raised) text-(--text) hover:border-(--muted)"
                      )}
                    >
                      {t(opt.labelKey)}
                    </button>
                  );
                })}
              </div>
            </div>

            {storyFormat !== "one_shot" && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-(--line) bg-(--raised)/60 px-3.5 py-2.5">
                <span className="text-xs font-medium text-(--text)">
                  {t("ncWizardChapterCountLabel")}
                </span>
                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    aria-label={t("ncWizardDecreaseChaptersAria")}
                    onClick={() => setChapterCount((c) => Math.max(2, c - 1))}
                    className="touch-target-44 h-8 w-8 rounded-lg border border-(--line) bg-(--surface) text-sm font-semibold text-(--text) hover:bg-(--raised) transition-[background-color,scale] duration-150 ease-out active:scale-[0.95] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                  >
                    −
                  </button>
                  <span className="min-w-20 text-center text-xs font-semibold text-(--text) tabular-nums">
                    {t("ncWizardChapterCountValue").replace("{count}", String(chapterCount))}
                  </span>
                  <button
                    type="button"
                    aria-label={t("ncWizardIncreaseChaptersAria")}
                    onClick={() => setChapterCount((c) => Math.min(20, c + 1))}
                    className="touch-target-44 h-8 w-8 rounded-lg border border-(--line) bg-(--surface) text-sm font-semibold text-(--text) hover:bg-(--raised) transition-[background-color,scale] duration-150 ease-out active:scale-[0.95] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                  >
                    +
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <span className="block text-xs font-medium text-(--muted)">
                {t("ncTargetChapterWordsLabel")}
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {NOVELCRAFTER_TARGET_CHAPTER_WORDS_OPTIONS.map((words) => {
                  const active = targetChapterWords === words;
                  return (
                    <button
                      key={words}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setTargetChapterWords(words)}
                      className={cn(
                        "rounded-xl border px-3 py-2 text-xs font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                        active
                          ? "border-(--accent) bg-(--soft) text-(--accent)"
                          : "border-(--line) bg-(--raised) text-(--text) hover:border-(--muted)"
                      )}
                    >
                      {t("ncTargetChapterWordsOption").replace("{count}", words.toLocaleString())}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-(--muted)">
                {t("ncWizardToneLabel")}
              </span>
              <div className="flex flex-wrap gap-2">
                {TONE_CHIPS.map((key) => {
                  const active = selectedTones.includes(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleTone(key)}
                      className={cn(
                        "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                        active
                          ? "border-(--accent) bg-(--soft) text-(--accent)"
                          : "border-(--line) bg-(--bg) text-(--muted) hover:text-(--text)"
                      )}
                    >
                      {t(key)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor={styleSelectId} className="text-xs font-medium text-(--muted)">
                {t("ncWizardStyleQuickLabel")}
              </label>
              <select
                id={styleSelectId}
                value={stylePresetId}
                onChange={(e) => setStylePresetId(e.target.value)}
                className="w-full h-9 rounded-xl border border-(--line) bg-(--bg) px-3 text-xs text-(--text) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
              >
                {STYLE_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id} className="bg-(--raised)">
                    {t(preset.titleKey)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-2 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Button
                  type="button"
                  disabled={!ideaValid}
                  onClick={() => void runInterview()}
                  className="w-full"
                >
                  <Sparkles aria-hidden="true" className="w-4 h-4 mr-1.5" />
                  {t("ncWizardNextInterviewBtn")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!ideaValid}
                  onClick={() => void runBlueprint(false)}
                  className="w-full"
                >
                  {t("ncWizardSkipToBlueprintBtn")}
                </Button>
              </div>
              <button
                type="button"
                onClick={onDismiss}
                className="touch-target-44 mx-auto text-xs text-(--muted) hover:text-(--text) hover:underline py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) rounded"
              >
                {t("ncWizardStartBlankLink")}
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            {isLoading ? (
              renderStreamLoadingPanel("ncWizardInterviewLoading")
            ) : (
              <>
                {errorMessage && (
                  <p role="alert" className="text-xs font-medium text-(--danger)">
                    {errorMessage}
                  </p>
                )}
                {questions.map((q) => (
                  <div
                    key={q.id}
                    className="rounded-xl border border-(--line) bg-(--bg) p-3.5 space-y-2.5"
                  >
                    <p className="text-xs md:text-sm font-semibold text-(--text)">{q.question}</p>
                    <div className="flex flex-wrap gap-2">
                      {q.options.map((opt) => {
                        const selected = answers[q.id] === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                            className={cn(
                              "text-left rounded-lg border px-3 py-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                              selected
                                ? "border-(--accent) bg-(--soft) text-(--accent) font-semibold"
                                : "border-(--line) bg-(--surface) text-(--text) hover:border-(--muted)"
                            )}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

                <div className="space-y-1">
                  <label htmlFor={extraId} className="text-xs font-medium text-(--muted)">
                    {t("ncWizardInterviewExtraLabel")}
                  </label>
                  <textarea
                    id={extraId}
                    rows={2}
                    value={extraNotes}
                    onChange={(e) => setExtraNotes(e.target.value)}
                    placeholder={t("ncWizardInterviewExtraPlaceholder")}
                    className="w-full rounded-xl border border-(--line) bg-(--bg) px-3 py-2 text-xs text-(--text) placeholder:text-(--muted) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setStep(1)}>
                    <ArrowLeft aria-hidden="true" className="w-3.5 h-3.5 mr-1" />
                    {t("ncWizardBackBtn")}
                  </Button>
                  <Button type="button" onClick={() => void runBlueprint(true)}>
                    <Sparkles aria-hidden="true" className="w-4 h-4 mr-1.5" />
                    {t("ncWizardGenerateBlueprintBtn")}
                  </Button>
                </div>
              </>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            {isLoading ? (
              renderStreamLoadingPanel("ncWizardBlueprintLoading")
            ) : blueprint ? (
              <>
                <div className="rounded-xl border border-(--line) bg-(--bg) p-4 space-y-3">
                  {blueprint.title && (
                    <h3 className="font-serif italic text-lg font-semibold text-(--text)">
                      {blueprint.title}
                    </h3>
                  )}
                  {blueprint.genre && (
                    <span className="inline-block rounded-full border border-(--accent)/35 bg-(--soft) px-2.5 py-0.5 text-xs font-medium text-(--accent)">
                      {blueprint.genre}
                    </span>
                  )}
                  {blueprint.synopsis && (
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-(--muted)">
                        {t("ncWizardPreviewSynopsis")}
                      </p>
                      <p className="text-xs leading-relaxed text-(--text) whitespace-pre-wrap">
                        {blueprint.synopsis}
                      </p>
                    </div>
                  )}
                  {blueprint.codexEntries.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-(--muted)">
                        <Users aria-hidden="true" className="w-3.5 h-3.5" />
                        {t("ncWizardPreviewCodex").replace(
                          "{count}",
                          String(blueprint.codexEntries.length)
                        )}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {blueprint.codexEntries.map((entry, idx) => (
                          <span
                            key={`${entry.name}-${idx}`}
                            className="rounded-full border border-(--line) bg-(--surface) px-2.5 py-1 text-xs text-(--text)"
                          >
                            {entry.name}
                            {entry.role ? ` · ${entry.role}` : ""}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {blueprint.chapters.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-(--muted)">
                        <BookOpen aria-hidden="true" className="w-3.5 h-3.5" />
                        {t("ncWizardPreviewChapters").replace(
                          "{count}",
                          String(blueprint.chapters.length)
                        )}
                      </p>
                      <div className="space-y-1.5 max-h-52 overflow-y-auto custom-scrollbar pr-1">
                        {blueprint.chapters.map((ch, idx) => {
                          const beatCount = ch.beats
                            .split(/\r?\n/)
                            .map((l) => l.trim())
                            .filter(Boolean).length;
                          return (
                            <div
                              key={`${ch.title}-${idx}`}
                              className="rounded-lg border border-(--line) bg-(--surface) px-3 py-2 flex items-center justify-between gap-2 text-xs"
                            >
                              <span className="font-medium text-(--text) truncate">{ch.title}</span>
                              <span className="text-(--muted) shrink-0 tabular-nums">
                                {t("ncWizardPreviewBeatsCount").replace(
                                  "{count}",
                                  String(beatCount)
                                )}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => setStep(1)}>
                      <ArrowLeft aria-hidden="true" className="w-3.5 h-3.5 mr-1" />
                      {t("ncWizardBackBtn")}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void runBlueprint(questions.length > 0)}
                    >
                      <RefreshCw aria-hidden="true" className="w-3.5 h-3.5 mr-1" />
                      {t("ncWizardRegenerateBtn")}
                    </Button>
                  </div>
                  <Button type="button" onClick={handleApply}>
                    <Sparkles aria-hidden="true" className="w-4 h-4 mr-1.5" />
                    {t("ncWizardApplyBtn")}
                  </Button>
                </div>
              </>
            ) : (
              <div className="space-y-3">
                {errorMessage && (
                  <p role="alert" className="text-xs font-medium text-(--danger)">
                    {errorMessage}
                  </p>
                )}
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setStep(1)}>
                    <ArrowLeft aria-hidden="true" className="w-3.5 h-3.5 mr-1" />
                    {t("ncWizardBackBtn")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void runBlueprint(questions.length > 0)}
                  >
                    {t("tryAgain")}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
