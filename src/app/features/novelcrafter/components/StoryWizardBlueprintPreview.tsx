// /app/features/novelcrafter/components/StoryWizardBlueprintPreview.tsx
"use client";

import React from "react";
import { ArrowLeft, BookOpen, RefreshCw, Sparkles, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ParsedStoryBlueprint } from "@/lib/features/novelcrafter/storyWizardPrompts";
import { useLanguage } from "../../chat/hooks/useLanguage";

export interface StoryWizardBlueprintPreviewProps {
  blueprint: ParsedStoryBlueprint | null;
  errorMessage: string | null;
  hasQuestions: boolean;
  onBack: () => void;
  onRegenerate: () => void;
  onApply: () => void;
}

/** Step 3 blueprint summary and apply controls extracted from StoryGuidedWizardCard (D5-F05). */
export function StoryWizardBlueprintPreview({
  blueprint,
  errorMessage,
  hasQuestions: _hasQuestions,
  onBack,
  onRegenerate,
  onApply,
}: StoryWizardBlueprintPreviewProps) {
  const { t } = useLanguage();

  if (!blueprint) {
    return (
      <div className="space-y-3">
        {errorMessage && (
          <p role="alert" className="text-xs font-medium text-(--danger)">
            {errorMessage}
          </p>
        )}
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onBack}>
            <ArrowLeft aria-hidden="true" className="w-3.5 h-3.5 mr-1" />
            {t("ncWizardBackBtn")}
          </Button>
          <Button type="button" size="sm" onClick={onRegenerate}>
            {t("tryAgain")}
          </Button>
        </div>
      </div>
    );
  }

  return (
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
            <p className="text-xs font-semibold text-(--muted)">{t("ncWizardPreviewSynopsis")}</p>
            <p className="text-xs leading-relaxed text-(--text) whitespace-pre-wrap">
              {blueprint.synopsis}
            </p>
          </div>
        )}
        {blueprint.codexEntries.length > 0 && (
          <div className="space-y-1.5">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-(--muted)">
              <Users aria-hidden="true" className="w-3.5 h-3.5" />
              {t("ncWizardPreviewCodex").replace("{count}", String(blueprint.codexEntries.length))}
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
              {t("ncWizardPreviewChapters").replace("{count}", String(blueprint.chapters.length))}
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
                      {t("ncWizardPreviewBeatsCount").replace("{count}", String(beatCount))}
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
          <Button type="button" variant="outline" size="sm" onClick={onBack}>
            <ArrowLeft aria-hidden="true" className="w-3.5 h-3.5 mr-1" />
            {t("ncWizardBackBtn")}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={onRegenerate}>
            <RefreshCw aria-hidden="true" className="w-3.5 h-3.5 mr-1" />
            {t("ncWizardRegenerateBtn")}
          </Button>
        </div>
        <Button type="button" onClick={onApply}>
          <Sparkles aria-hidden="true" className="w-4 h-4 mr-1.5" />
          {t("ncWizardApplyBtn")}
        </Button>
      </div>
    </>
  );
}
