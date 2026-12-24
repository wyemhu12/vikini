// /app/features/novelcrafter/components/StyleStudioCard.tsx
"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { Check, Loader2, ShieldCheck, Sparkles, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";
import {
  DEFAULT_STYLE_PRESET_ID,
  STYLE_PRESETS,
  getStylePresetById,
} from "@/lib/features/novelcrafter/stylePresets";
import { parseStyleDnaOutput } from "@/lib/features/novelcrafter/storyWizardPrompts";
import {
  MAX_STYLE_DNA_CHARS,
  MAX_STYLE_SAMPLE_CHARS,
  NOVELCRAFTER_POV_OPTIONS,
  NOVELCRAFTER_STYLE_MODES,
  NOVELCRAFTER_TENSE_OPTIONS,
  type NovelcrafterPovOption,
  type NovelcrafterRoutingConfig,
  type NovelcrafterStyleMode,
  type NovelcrafterTenseOption,
  type StoryBible,
} from "@/lib/features/novelcrafter/types";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import type { TranslationKey } from "@/lib/utils/translations";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { runNovelcrafterWizardStream } from "../utils/storyWizardStream";
import { BIBLE_TEXTAREA_CLS, POV_LABELS, TENSE_LABELS } from "./storyBibleWorkspaceConfig";

const styleLogger = logger.withContext("StyleStudioCard");

const MODE_TAB_LABELS: Record<NovelcrafterStyleMode, TranslationKey> = {
  featured: "ncStyleTabFeatured",
  match: "ncStyleTabMatch",
  custom: "ncStyleTabCustom",
};

export interface StyleStudioCardProps {
  storyBible: StoryBible;
  onUpdateStoryBible: (patch: Partial<StoryBible>) => void;
  conversationId: string | null;
  selectedModel: string;
  allowedModelIds?: ReadonlySet<string>;
  routing?: NovelcrafterRoutingConfig;
  ensureActiveStory?: () => Promise<string | null>;
  disabled?: boolean;
}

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

export default function StyleStudioCard({
  storyBible,
  onUpdateStoryBible,
  conversationId,
  selectedModel,
  allowedModelIds,
  routing = DEFAULT_ROUTING,
  ensureActiveStory,
  disabled = false,
}: StyleStudioCardProps) {
  const { t } = useLanguage();
  const povSelectId = useId();
  const tenseSelectId = useId();
  const sampleId = useId();
  const sampleHintId = useId();
  const dnaResultId = useId();
  const extraNotesId = useId();

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [dnaTags, setDnaTags] = useState<string[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const antiAiSlopOn = storyBible.antiAiSlop !== false;
  const activeMode: NovelcrafterStyleMode = storyBible.styleMode || "custom";
  const activePresetId = storyBible.stylePresetId || DEFAULT_STYLE_PRESET_ID;
  const activePreset =
    getStylePresetById(activePresetId) ?? getStylePresetById(DEFAULT_STYLE_PRESET_ID)!;
  const sampleText = storyBible.styleSample ?? "";
  const canAnalyze = sampleText.trim().length >= 50 && !isAnalyzing && !disabled;

  const handleAnalyzeSample = async () => {
    if (sampleText.trim().length < 50 || isAnalyzing || disabled) return;
    setAnalyzeError(null);
    setIsAnalyzing(true);
    const ac = new AbortController();
    abortRef.current = ac;

    try {
      const targetId = conversationId || (await ensureActiveStory?.());
      if (!targetId) {
        throw new Error(t("ncStyleAnalyzeFailed"));
      }
      const raw = await runNovelcrafterWizardStream({
        conversationId: targetId,
        model: selectedModel,
        allowedModelIds,
        routing,
        storyBible: { ...storyBible, styleSample: sampleText },
        wizardTask: "style_dna",
        emptyStreamErrorMessage: t("novelcrafterEmptyStreamError"),
        streamErrorFallbackMessage: t("novelcrafterStreamErrorFallback"),
        signal: ac.signal,
      });
      if (!mountedRef.current || ac.signal.aborted) return;
      const parsed = parseStyleDnaOutput(raw);
      if (!parsed.formattedDna.trim()) {
        throw new Error(t("ncStyleAnalyzeFailed"));
      }
      setDnaTags(parsed.tags);
      onUpdateStoryBible({
        styleMode: "match",
        styleDna: parsed.formattedDna,
      });
      toast.success(t("ncStyleAnalyzeSuccess"));
    } catch (err: unknown) {
      if (ac.signal.aborted || !mountedRef.current) return;
      styleLogger.error("Style DNA analysis failed:", err);
      const msg = err instanceof Error && err.message ? err.message : t("ncStyleAnalyzeFailed");
      setAnalyzeError(msg);
      toast.error(msg);
    } finally {
      if (abortRef.current === ac) {
        abortRef.current = null;
      }
      if (mountedRef.current) {
        setIsAnalyzing(false);
      }
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-(--muted) leading-relaxed">{t("ncStyleStudioSubtitle")}</p>
        <button
          type="button"
          aria-pressed={antiAiSlopOn}
          title={t("ncStyleAntiSlopTip")}
          onClick={() => onUpdateStoryBible({ antiAiSlop: !antiAiSlopOn })}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
            antiAiSlopOn
              ? "border-(--success)/40 bg-(--success)/10 text-(--success)"
              : "border-(--line) bg-(--surface) text-(--muted) hover:text-(--text)"
          )}
        >
          <ShieldCheck aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
          <span>{t(antiAiSlopOn ? "ncStyleAntiSlopOn" : "ncStyleAntiSlopOff")}</span>
        </button>
      </div>

      {/* Mode segmented tabs */}
      <div
        role="tablist"
        aria-label={t("ncStyleStudioTitle")}
        className="flex flex-wrap gap-1 rounded-xl bg-(--raised) p-1 border border-(--line)"
      >
        {NOVELCRAFTER_STYLE_MODES.map((mode) => {
          const selected = activeMode === mode;
          return (
            <button
              key={mode}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() =>
                onUpdateStoryBible({
                  styleMode: mode,
                  ...(mode === "featured" && !storyBible.stylePresetId
                    ? { stylePresetId: DEFAULT_STYLE_PRESET_ID }
                    : {}),
                })
              }
              className={cn(
                "flex-1 min-w-fit rounded-lg px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                selected
                  ? "bg-(--surface) text-(--accent) shadow-xs"
                  : "text-(--muted) hover:text-(--text)"
              )}
            >
              {t(MODE_TAB_LABELS[mode])}
            </button>
          );
        })}
      </div>

      {/* Active mode panel */}
      {activeMode === "featured" && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {STYLE_PRESETS.map((preset) => {
              const selected = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() =>
                    onUpdateStoryBible({ styleMode: "featured", stylePresetId: preset.id })
                  }
                  className={cn(
                    "text-left rounded-xl border p-3.5 transition-[border-color,background-color] flex flex-col gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                    selected
                      ? "border-(--accent) bg-(--soft)"
                      : "border-(--line) bg-(--surface) hover:border-(--muted)"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        "text-xs font-semibold",
                        selected ? "text-(--accent)" : "text-(--text)"
                      )}
                    >
                      {t(preset.titleKey)}
                    </span>
                    {selected && (
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-(--accent) text-(--on-accent) shrink-0">
                        <Check aria-hidden="true" className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                  <p className="font-serif italic text-xs leading-relaxed text-(--muted)">
                    {t(preset.sampleKey)}
                  </p>
                </button>
              );
            })}
          </div>
          <div className="space-y-1">
            <label htmlFor={extraNotesId} className="text-xs font-medium text-(--muted)">
              {t("ncStyleExtraNotesLabel")}
            </label>
            <textarea
              id={extraNotesId}
              rows={2}
              value={storyBible.style}
              onChange={(e) => onUpdateStoryBible({ style: e.target.value })}
              placeholder={t("novelcrafterStyleCustomPlaceholder")}
              className={BIBLE_TEXTAREA_CLS}
            />
          </div>
        </div>
      )}

      {activeMode === "match" && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={sampleId} className="text-xs font-medium text-(--text)">
                {t("ncStyleSampleLabel")}
              </label>
              <span className="text-xs text-(--muted) tabular-nums">
                {t("ncStyleSampleCount")
                  .replace("{count}", String(sampleText.length))
                  .replace("{max}", String(MAX_STYLE_SAMPLE_CHARS))}
              </span>
            </div>
            <textarea
              id={sampleId}
              rows={5}
              maxLength={MAX_STYLE_SAMPLE_CHARS}
              value={sampleText}
              aria-describedby={sampleHintId}
              onChange={(e) => onUpdateStoryBible({ styleSample: e.target.value })}
              placeholder={t("ncStyleSamplePlaceholder")}
              className={BIBLE_TEXTAREA_CLS}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span id={sampleHintId} className="text-xs text-(--muted)">
                {sampleText.trim().length < 50 ? t("ncStyleSampleTooShort") : ""}
              </span>
              <div className="inline-flex items-center gap-2">
                {isAnalyzing && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => abortRef.current?.abort()}
                  >
                    <Square aria-hidden="true" className="w-3.5 h-3.5 fill-current mr-1.5" />
                    {t("stopBtn")}
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  loading={isAnalyzing}
                  disabled={!canAnalyze}
                  onClick={() => void handleAnalyzeSample()}
                >
                  {isAnalyzing ? (
                    <Loader2 aria-hidden="true" className="w-3.5 h-3.5 animate-spin mr-1.5" />
                  ) : (
                    <Sparkles aria-hidden="true" className="w-3.5 h-3.5 mr-1.5" />
                  )}
                  {t(isAnalyzing ? "ncStyleAnalyzingBtn" : "ncStyleAnalyzeBtn")}
                </Button>
              </div>
            </div>
            {analyzeError && (
              <p role="alert" className="text-xs font-medium text-(--danger)">
                {analyzeError}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor={dnaResultId} className="text-xs font-medium text-(--muted)">
              {t("ncStyleDnaResultLabel")}
            </label>
            <textarea
              id={dnaResultId}
              rows={4}
              maxLength={MAX_STYLE_DNA_CHARS}
              value={storyBible.styleDna ?? ""}
              onChange={(e) => onUpdateStoryBible({ styleDna: e.target.value })}
              placeholder={t("ncStyleDnaResultPlaceholder")}
              className={BIBLE_TEXTAREA_CLS}
            />
          </div>
        </div>
      )}

      {activeMode === "custom" && (
        <textarea
          rows={4}
          value={storyBible.style}
          onChange={(e) => onUpdateStoryBible({ style: e.target.value })}
          placeholder={t("novelcrafterStyleCustomPlaceholder")}
          aria-label={t("novelcrafterStyleCustomPlaceholder")}
          className={BIBLE_TEXTAREA_CLS}
        />
      )}

      {/* POV & Tense */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <div className="space-y-1">
          <label htmlFor={povSelectId} className="text-xs font-medium text-(--muted)">
            {t("novelcrafterPovLabel")}
          </label>
          <select
            id={povSelectId}
            value={storyBible.pov}
            onChange={(e) => onUpdateStoryBible({ pov: e.target.value as NovelcrafterPovOption })}
            className="w-full h-9 rounded-xl border border-(--line) bg-(--surface) px-3 text-xs text-(--text) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
          >
            {NOVELCRAFTER_POV_OPTIONS.map((pov) => (
              <option key={pov} value={pov} className="bg-(--raised)">
                {t(POV_LABELS[pov])}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor={tenseSelectId} className="text-xs font-medium text-(--muted)">
            {t("novelcrafterTenseLabel")}
          </label>
          <select
            id={tenseSelectId}
            value={storyBible.tense}
            onChange={(e) =>
              onUpdateStoryBible({ tense: e.target.value as NovelcrafterTenseOption })
            }
            className="w-full h-9 rounded-xl border border-(--line) bg-(--surface) px-3 text-xs text-(--text) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
          >
            {NOVELCRAFTER_TENSE_OPTIONS.map((tense) => (
              <option key={tense} value={tense} className="bg-(--raised)">
                {t(TENSE_LABELS[tense])}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Summary DNA Chips */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-(--line) bg-(--raised)/60 px-3 py-2 text-xs text-(--muted)">
        {activeMode === "featured" && (
          <span className="text-(--text)">{t(activePreset.dnaTagsKey)}</span>
        )}
        {activeMode === "match" && dnaTags.length > 0 && (
          <>
            {dnaTags.map((tag) => (
              <span
                key={tag}
                className="rounded-full border border-(--line) bg-(--surface) px-2.5 py-0.5 text-(--text)"
              >
                {tag}
              </span>
            ))}
          </>
        )}
        {activeMode === "match" && dnaTags.length === 0 && (
          <span className="text-(--muted)">{t("ncStyleMatchPendingSummary")}</span>
        )}
        {activeMode === "custom" && (
          <span className="text-(--muted)">{t("ncStyleCustomSummaryLabel")}</span>
        )}
        <span
          className={cn(
            "ml-auto inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium",
            antiAiSlopOn
              ? "border-(--success)/40 bg-(--success)/10 text-(--success)"
              : "border-(--line) bg-(--surface) text-(--muted)"
          )}
        >
          {t(antiAiSlopOn ? "ncStyleAntiSlopChipOn" : "ncStyleAntiSlopChipOff")}
        </span>
      </div>
    </div>
  );
}
