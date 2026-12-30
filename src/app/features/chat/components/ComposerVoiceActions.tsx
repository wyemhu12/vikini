"use client";

import React from "react";
import { AudioLines } from "lucide-react";
import { useLanguage } from "../hooks/useLanguage";
import { ChatFeatureTooltip } from "./ChatFeatureTooltip";
import { VoiceButton } from "./VoiceButton";

export interface ComposerVoiceActionsProps {
  onStart?: () => void;
  onInterimTranscript?: (text: string) => void;
  onFinalTranscript?: (text: string) => void;
  onOpenLive?: () => void;
  disabled?: boolean;
  language: string;
}

export function ComposerVoiceActions({
  onStart,
  onInterimTranscript,
  onFinalTranscript,
  onOpenLive,
  disabled = false,
  language,
}: ComposerVoiceActionsProps) {
  const { t } = useLanguage();

  return (
    <div className="flex items-center gap-0.5 sm:gap-1">
      <VoiceButton
        onStart={onStart}
        onInterimTranscript={onInterimTranscript}
        onFinalTranscript={onFinalTranscript}
        disabled={disabled}
        language={language}
      />
      {onOpenLive && (
        <ChatFeatureTooltip id="liveVoice">
          <button
            type="button"
            data-testid="live-voice-trigger"
            onClick={onOpenLive}
            disabled={disabled}
            aria-label={t("liveVoiceOpenAria")}
            className="touch-target-44 flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full text-(--muted) hover:bg-(--raised-hover) hover:text-(--accent) transition-[background-color,color,scale] duration-150 ease-out active:scale-[0.95] motion-reduce:active:scale-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <AudioLines className="w-5 h-5" />
          </button>
        </ChatFeatureTooltip>
      )}
    </div>
  );
}
