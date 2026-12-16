// /app/features/novelcrafter/components/prompt-studio/PromptStudioTestRunPanel.tsx
"use client";

import React from "react";
import { Loader2, Play, Square } from "lucide-react";
import { useLanguage } from "../../../chat/hooks/useLanguage";
import { NovelcrafterHelpButton } from "../NovelcrafterHelpButton";
import { NovelcrafterActionTooltip } from "../NovelcrafterActionTooltip";

export interface PromptStudioTestRunPanelProps {
  isRunning: boolean;
  outputText: string;
  usedSampleFallback: boolean;
  errorMessage: string | null;
  onRunTest: () => void;
  onStopTestRun: () => void;
}

export default function PromptStudioTestRunPanel({
  isRunning,
  outputText,
  usedSampleFallback,
  errorMessage,
  onRunTest,
  onStopTestRun,
}: PromptStudioTestRunPanelProps) {
  const { t } = useLanguage();

  return (
    <div
      data-testid="prompt-studio-test-run-panel"
      className="rounded-xl border border-(--line) bg-(--bg) p-3 space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-semibold text-(--text)">
            {t("novelcrafterPromptStudioTestRunTitle")}
          </span>
          <NovelcrafterHelpButton topicId="prompt_studio_test_run" side="bottom" align="start" />
        </div>
        {isRunning ? (
          <NovelcrafterActionTooltip content={t("ncTipStopStream")} side="bottom">
            <button
              type="button"
              onClick={onStopTestRun}
              data-testid="prompt-test-run-stop"
              className="inline-flex items-center gap-1 rounded-lg bg-(--danger) px-2.5 py-1 text-xs font-semibold text-(--danger-foreground)"
            >
              <Square className="w-3 h-3" />
              <span>{t("stopBtn")}</span>
            </button>
          </NovelcrafterActionTooltip>
        ) : (
          <NovelcrafterActionTooltip content={t("ncTipPromptStudioTestRun")} side="bottom">
            <button
              type="button"
              onClick={onRunTest}
              data-testid="prompt-test-run-start"
              className="inline-flex items-center gap-1 rounded-lg border border-(--accent)/45 bg-(--soft) px-2.5 py-1 text-xs font-semibold text-(--accent) hover:bg-(--accent)/15 transition-colors"
            >
              <Play className="w-3 h-3" />
              <span>{t("novelcrafterPromptStudioTestRunBtn")}</span>
            </button>
          </NovelcrafterActionTooltip>
        )}
      </div>

      {usedSampleFallback && (
        <p className="text-xs text-(--warning)">
          {t("novelcrafterPromptStudioTestRunSampleNotice")}
        </p>
      )}

      {errorMessage && <p className="text-xs text-(--danger)">{errorMessage}</p>}

      {isRunning && !outputText && (
        <div className="flex items-center gap-1.5 text-xs text-(--muted)">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-(--accent)" />
          <span>{t("novelcrafterPromptStudioTestRunBtn")}</span>
        </div>
      )}

      {outputText ? (
        <div
          data-testid="prompt-test-run-output"
          className="max-h-40 overflow-y-auto whitespace-pre-wrap text-xs leading-relaxed text-(--text) border-t border-(--line) pt-2 custom-scrollbar"
        >
          {outputText}
        </div>
      ) : (
        !isRunning &&
        !errorMessage && (
          <p className="text-xs text-(--muted)">{t("novelcrafterPromptStudioTestRunEmpty")}</p>
        )
      )}
    </div>
  );
}
