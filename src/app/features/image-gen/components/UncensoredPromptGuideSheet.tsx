"use client";

import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, BookOpen, Check, Copy, Sparkles } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  OPENUNCENSORED_IMAGE_MAX_PROMPT_CHARS,
  type ActiveImageModelId,
} from "@/lib/features/image-gen/modelCapabilities";
import {
  getUncensoredPromptGuide,
  hasPromptKeyword,
  togglePromptKeyword,
} from "@/lib/features/image-gen/uncensoredPromptGuide";
import { toast } from "@/lib/store/toastStore";
import { cn } from "@/lib/utils/cn";
import { logger } from "@/lib/utils/logger";
import type { TranslationKey } from "@/lib/utils/translations";
import { useLanguage } from "../../chat/hooks/useLanguage";

type GuideTab = "keywords" | "samples" | "guide";

export interface UncensoredPromptGuideSheetProps {
  model: ActiveImageModelId;
  prompt: string;
  onPromptChange: (nextPrompt: string) => void;
  onAspectRatioChange?: (ratio: string) => void;
  maxPromptChars?: number;
  compact?: boolean;
  disabled?: boolean;
}

const TABS: ReadonlyArray<{ id: GuideTab; labelKey: TranslationKey }> = [
  { id: "keywords", labelKey: "uncensoredGuideTabKeywords" },
  { id: "samples", labelKey: "uncensoredGuideTabSamples" },
  { id: "guide", labelKey: "uncensoredGuideTabGuide" },
];

export function UncensoredPromptGuideSheet({
  model,
  prompt,
  onPromptChange,
  onAspectRatioChange,
  maxPromptChars = OPENUNCENSORED_IMAGE_MAX_PROMPT_CHARS,
  compact = false,
  disabled = false,
}: UncensoredPromptGuideSheetProps) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<GuideTab>("keywords");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copyTimeoutRef = useRef<number | null>(null);
  const guide = getUncensoredPromptGuide(model);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
        copyTimeoutRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!guide && open) {
      setOpen(false);
    }
  }, [guide, open]);

  if (!guide) {
    return null;
  }

  const promptLength = prompt.trim().length;
  const isOverLimit = promptLength > maxPromptChars;

  const handleToggleKeyword = (keyword: string) => {
    const result = togglePromptKeyword(prompt, keyword, maxPromptChars);
    if (result.action === "limit_exceeded") {
      toast.error(t("studioPromptMaxCharsExceeded"));
      return;
    }
    onPromptChange(result.nextPrompt);
  };

  const handleUseSample = (samplePrompt: string, suggestedAspectRatio: string) => {
    onPromptChange(samplePrompt);
    onAspectRatioChange?.(suggestedAspectRatio);
    toast.success(t("uncensoredGuideSampleApplied"));
    setOpen(false);
  };

  const handleCopySample = async (id: string, samplePrompt: string) => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard API unavailable");
      }
      await navigator.clipboard.writeText(samplePrompt);
      setCopiedId(id);
      toast.success(t("uncensoredGuideCopied"));
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
      }
      copyTimeoutRef.current = window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
        copyTimeoutRef.current = null;
      }, 1500);
    } catch (err: unknown) {
      logger.error("Failed to copy uncensored sample prompt:", err);
      toast.error(t("error"));
    }
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={t("uncensoredGuideTrigger")}
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 rounded-full border border-(--accent)/35 bg-(--soft) text-xs font-medium text-(--accent) transition-colors hover:border-(--accent) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) disabled:opacity-50",
            compact ? "h-8 px-2.5" : "px-2.5 py-1"
          )}
        >
          <BookOpen aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          <span className={compact ? "hidden sm:inline" : undefined}>
            {compact ? t("uncensoredGuideTriggerShort") : t("uncensoredGuideTrigger")}
          </span>
        </button>
      </SheetTrigger>

      <SheetContent
        side="responsive"
        size="full"
        closeLabel={t("close")}
        className="p-0 overflow-hidden"
      >
        <SheetHeader className="pr-12">
          <SheetTitle className="flex items-center gap-2">
            <Sparkles aria-hidden="true" className="h-4 w-4 text-(--accent)" />
            {t(guide.titleKey)}
          </SheetTitle>
          <SheetDescription>{t(guide.subtitleKey)}</SheetDescription>
        </SheetHeader>

        {/* Tabs */}
        <div
          role="tablist"
          aria-label={t("uncensoredGuideTrigger")}
          className="flex shrink-0 items-center gap-1.5 border-b border-(--line) px-4 py-2"
        >
          {TABS.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`uncensored-guide-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`uncensored-guide-panel-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                  selected
                    ? "border-(--accent) bg-(--accent) text-(--on-accent)"
                    : "border-(--line) bg-(--raised) text-(--muted) hover:border-(--accent) hover:text-(--text)"
                )}
              >
                {t(tab.labelKey)}
              </button>
            );
          })}
        </div>

        {/* Scrollable body */}
        <div
          role="tabpanel"
          id={`uncensored-guide-panel-${activeTab}`}
          aria-labelledby={`uncensored-guide-tab-${activeTab}`}
          className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-4 custom-scrollbar"
        >
          {activeTab === "keywords" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 text-xs">
                <p className="text-(--muted)">{t("uncensoredGuideKeywordHint")}</p>
                <span
                  className={cn(
                    "shrink-0 tabular-nums font-medium",
                    isOverLimit ? "text-(--danger)" : "text-(--muted)"
                  )}
                >
                  {promptLength}/{maxPromptChars}
                </span>
              </div>

              {guide.keywordGroups.map((group) => (
                <section key={group.id} className="space-y-2">
                  <h3 className="text-xs font-semibold text-(--text)">{t(group.labelKey)}</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {group.keywords.map((keyword) => {
                      const active = hasPromptKeyword(prompt, keyword);
                      return (
                        <button
                          key={keyword}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleToggleKeyword(keyword)}
                          className={cn(
                            "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                            active
                              ? "border-(--accent) bg-(--soft) text-(--accent)"
                              : "border-(--line) bg-(--raised) text-(--text) hover:border-(--accent)"
                          )}
                        >
                          {active ? `− ${keyword}` : `+ ${keyword}`}
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}

          {activeTab === "samples" && (
            <div className="space-y-3">
              {guide.samples.map((sample) => {
                const isCopied = copiedId === sample.id;
                return (
                  <article
                    key={sample.id}
                    className="space-y-2.5 rounded-xl border border-(--line) bg-(--raised) p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold text-(--text)">{t(sample.titleKey)}</h3>
                      <span className="shrink-0 rounded-full border border-(--line) bg-(--surface) px-2 py-0.5 text-xs text-(--muted)">
                        {sample.suggestedAspectRatio}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-(--muted)">{sample.prompt}</p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleUseSample(sample.prompt, sample.suggestedAspectRatio)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-(--accent) px-3 py-1.5 text-xs font-semibold text-(--on-accent) transition-[filter,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                      >
                        <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
                        {t("uncensoredGuideUseSample")}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopySample(sample.id, sample.prompt)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-(--line) bg-(--surface) px-3 py-1.5 text-xs font-medium text-(--text) transition-colors hover:border-(--accent) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                      >
                        {isCopied ? (
                          <Check aria-hidden="true" className="h-3.5 w-3.5 text-(--success)" />
                        ) : (
                          <Copy aria-hidden="true" className="h-3.5 w-3.5" />
                        )}
                        {t("copy")}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {activeTab === "guide" && (
            <div className="space-y-4">
              <section className="space-y-1.5">
                <h3 className="text-xs font-semibold text-(--text)">
                  {t("uncensoredGuideFormulaLabel")}
                </h3>
                <div className="rounded-xl border border-(--line) bg-(--raised) p-3 text-xs font-mono leading-relaxed text-(--text)">
                  {t(guide.formulaKey)}
                </div>
              </section>

              <section className="space-y-2">
                <h3 className="text-xs font-semibold text-(--text)">
                  {t("uncensoredGuideTipsLabel")}
                </h3>
                <ol className="space-y-2">
                  {guide.tipKeys.map((tipKey, idx) => (
                    <li
                      key={tipKey}
                      className="flex gap-2.5 rounded-xl border border-(--line) bg-(--raised) p-3 text-xs leading-relaxed text-(--text)"
                    >
                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-(--soft) text-xs font-semibold text-(--accent)">
                        {idx + 1}
                      </span>
                      <span>{t(tipKey)}</span>
                    </li>
                  ))}
                </ol>
              </section>

              <div className="flex gap-2.5 rounded-xl border border-(--warning)/30 bg-(--warning)/10 p-3 text-xs leading-relaxed text-(--text)">
                <AlertTriangle
                  aria-hidden="true"
                  className="mt-0.5 h-4 w-4 shrink-0 text-(--warning)"
                />
                <div className="space-y-1">
                  <p className="font-semibold text-(--text)">{t("uncensoredGuideAvoidLabel")}</p>
                  <p className="text-(--muted)">{t(guide.avoidTipKey)}</p>
                  <p className="text-(--muted)">{t("uncensoredGuideLimitNote")}</p>
                </div>
              </div>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
