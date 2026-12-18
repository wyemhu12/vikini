"use client";

import React from "react";
import { Loader2, Mic } from "lucide-react";
import { useSmartDictation } from "@/lib/features/voice";
import { toast } from "@/lib/store/toastStore";
import { cn } from "@/lib/utils/cn";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";

export interface SmartDictationButtonProps {
  language?: string;
  disabled?: boolean;
  compact?: boolean;
  className?: string;
  testId?: string;
  onStart?: () => void;
  onInterimTranscript?: (cumulativeText: string) => void;
  onFinalTranscript?: (finalText: string) => void;
}

/**
 * Reusable Smart Dictation trigger (gemini-transcribe-live-1 + Web Speech fallback)
 * for Novelcrafter Studio and Image Studio prompt input.
 */
export function SmartDictationButton({
  language,
  disabled = false,
  compact = true,
  className,
  testId = "smart-dictation-button",
  onStart,
  onInterimTranscript,
  onFinalTranscript,
}: SmartDictationButtonProps) {
  const { t, language: uiLang } = useLanguage();
  const effectiveLang = language ?? (uiLang === "en" ? "en-US" : "vi-VN");

  const { isListening, isConnecting, isSupported, toggleListening } = useSmartDictation({
    language: effectiveLang,
    onInterimTranscript,
    onFinalTranscript,
    onError: (msg) => {
      toast.error(msg || t("voiceStartFailed"));
    },
  });

  if (!isSupported) return null;

  const handleClick = () => {
    if (disabled) return;
    if (!isListening && !isConnecting) {
      onStart?.();
    }
    toggleListening();
  };

  return (
    <button
      type="button"
      data-testid={testId}
      disabled={disabled}
      onClick={handleClick}
      aria-busy={isConnecting}
      aria-pressed={isListening || isConnecting}
      aria-label={isListening || isConnecting ? t("stopListening") : t("startListening")}
      title={isListening || isConnecting ? t("clickToStop") : t("clickToSpeak")}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-xl border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) disabled:opacity-45 disabled:cursor-not-allowed",
        compact ? "h-8 w-8" : "h-10 w-10",
        isListening
          ? "border-(--danger) bg-(--danger)/15 text-(--danger) animate-pulse"
          : isConnecting
            ? "border-(--accent)/40 bg-(--accent)/10 text-(--accent)"
            : "border-(--line) bg-(--surface) text-(--muted) hover:bg-(--raised-hover) hover:text-(--text)",
        className
      )}
    >
      {isConnecting ? (
        <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
      ) : (
        <Mic aria-hidden="true" className="h-4 w-4" />
      )}
    </button>
  );
}
