// app/features/chat/components/VoiceButton.tsx
"use client";

import React, { useEffect, useCallback } from "react";
import { Loader2, Mic, MicOff, Volume2 } from "lucide-react";
import { IconSwap } from "@/components/ui/MotionIcon";
import { useSmartDictation, useSpeechSynthesis, type SpeechErrorCode } from "@/lib/features/voice";
import { toast } from "@/lib/store/toastStore";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { TranslationKey } from "@/lib/utils/translations";
import { useLanguage } from "../hooks/useLanguage";
import { ChatFeatureTooltip } from "./ChatFeatureTooltip";

interface VoiceButtonProps {
  /** Callback invoked when dictation begins from idle */
  onStart?: () => void;
  /** Callback when cumulative interim dictation transcript updates */
  onInterimTranscript?: (text: string) => void;
  /** Callback when voice transcript is available */
  onTranscript?: (text: string) => void;
  /** Callback when final transcript is ready (append to input) */
  onFinalTranscript?: (text: string) => void;
  /** Text to speak (AI response) */
  textToSpeak?: string;
  /** Whether TTS is enabled */
  ttsEnabled?: boolean;
  /** Whether input is disabled */
  disabled?: boolean;
  /** Language setting */
  language?: string;
}

function resolveVoiceErrorMessage(
  errorCode: SpeechErrorCode | null | undefined,
  t: (key: TranslationKey) => string
): string | null {
  switch (errorCode) {
    case "not-supported":
      return t("voiceNotSupported");
    case "not-allowed":
      return t("voiceMicDenied");
    case "no-speech":
      return t("voiceNoSpeech");
    case "audio-capture":
      return t("voiceAudioCaptureError");
    case "network":
      return t("voiceNetworkError");
    case "start-failed":
    case "unknown":
      return t("voiceStartFailed");
    case "aborted":
    default:
      return null;
  }
}

/**
 * Voice input/output button for chat
 * - Hold or click to start voice input (STT)
 * - Shows visual feedback while listening
 * - Optionally speaks AI responses (TTS)
 */
export function VoiceButton({
  onStart,
  onInterimTranscript,
  onTranscript,
  onFinalTranscript,
  textToSpeak,
  ttsEnabled = false,
  disabled = false,
  language = "vi-VN",
}: VoiceButtonProps) {
  const { t } = useLanguage();
  // Smart Dictation (gemini-transcribe-live-1 + Web Speech fallback)
  const {
    isListening,
    isConnecting,
    isSupported: sttSupported,
    transcript,
    toggleListening,
    errorCode: sttErrorCode,
  } = useSmartDictation({
    language,
    onInterimTranscript,
    onFinalTranscript: (text) => {
      onFinalTranscript?.(text);
    },
    onError: (_msg, code) => {
      const translated = resolveVoiceErrorMessage(code, t);
      if (translated) toast.error(translated);
    },
  });

  const translatedSttError = resolveVoiceErrorMessage(sttErrorCode, t);

  // Speech Synthesis (TTS)
  const {
    isSpeaking,
    isSupported: ttsSupported,
    speak,
    stop: stopSpeaking,
    error: _ttsError,
  } = useSpeechSynthesis({
    language,
    rate: 1.0,
  });

  // Update transcript callback
  useEffect(() => {
    if (transcript) {
      onTranscript?.(transcript);
    }
  }, [transcript, onTranscript]);

  // Auto-speak AI responses when ttsEnabled
  useEffect(() => {
    if (ttsEnabled && textToSpeak && ttsSupported) {
      speak(textToSpeak);
    }
  }, [textToSpeak, ttsEnabled, ttsSupported, speak]);

  // Handle click - toggle listening
  const handleClick = useCallback(() => {
    if (disabled) return;

    // If speaking, stop first
    if (isSpeaking) {
      stopSpeaking();
    }

    if (!isListening && !isConnecting) {
      onStart?.();
    }
    toggleListening();
  }, [disabled, isConnecting, isListening, isSpeaking, onStart, stopSpeaking, toggleListening]);

  // Handle TTS toggle
  const handleTTSToggle = useCallback(() => {
    if (isSpeaking) {
      stopSpeaking();
    }
  }, [isSpeaking, stopSpeaking]);

  // Not supported
  if (!sttSupported) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            disabled
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-(--muted) opacity-50 cursor-not-allowed"
            aria-label={t("voiceNotSupported")}
          >
            <MicOff className="w-5 h-5" />
          </button>
        </TooltipTrigger>
        <TooltipContent>
          <p>{t("voiceNotSupported")}</p>
          <p className="text-xs text-(--warning) mt-1">{t("useChromeOrEdge")}</p>
        </TooltipContent>
      </Tooltip>
    );
  }

  const micStateKey = isListening ? "listening" : isConnecting ? "connecting" : "idle";

  const micButton = (
    <button
      type="button"
      onClick={handleClick}
      disabled={disabled}
      aria-busy={isConnecting}
      aria-pressed={isListening || isConnecting}
      className={`touch-target-44 relative flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full transition-[background-color,color,scale] duration-150 ease-out active:scale-[0.95] motion-reduce:active:scale-100 ${
        isListening
          ? "bg-(--danger) text-(--danger-foreground) animate-pulse motion-reduce:animate-none shadow-lg shadow-(--danger)/50"
          : isConnecting
            ? "bg-(--accent)/15 text-(--accent)"
            : "text-(--muted) hover:bg-(--raised-hover) hover:text-(--accent)"
      } disabled:opacity-50 disabled:cursor-not-allowed`}
      aria-label={isListening || isConnecting ? t("stopListening") : t("startListening")}
    >
      <IconSwap stateKey={micStateKey} variant="pop">
        {isConnecting ? (
          <Loader2 className="w-5 h-5 animate-spin motion-reduce:animate-none" />
        ) : (
          <Mic className="w-5 h-5" />
        )}
      </IconSwap>
      {isListening && (
        /* Listening indicator rings */
        <span className="absolute inset-0 rounded-full border-2 border-(--danger) animate-ping motion-reduce:animate-none opacity-75" />
      )}
    </button>
  );

  return (
    <div className="flex items-center gap-1">
      {/* Voice Input Button (STT) */}
      {translatedSttError ? (
        <Tooltip>
          <TooltipTrigger asChild>{micButton}</TooltipTrigger>
          <TooltipContent>
            <p>{isListening ? t("clickToStop") : t("clickToSpeak")}</p>
            <p className="text-(--danger) text-xs">{translatedSttError}</p>
          </TooltipContent>
        </Tooltip>
      ) : (
        <ChatFeatureTooltip id="voiceDictation">{micButton}</ChatFeatureTooltip>
      )}

      {/* TTS Status/Toggle (only show when speaking) */}
      {isSpeaking && (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={handleTTSToggle}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-(--accent)/10 text-(--accent) hover:bg-(--accent)/20 transition-colors"
              aria-label={t("stopSpeaking")}
            >
              <Volume2 className="w-4 h-4 animate-pulse motion-reduce:animate-none" />
            </button>
          </TooltipTrigger>
          <TooltipContent>
            <p>{t("clickToStopSpeaking")}</p>
          </TooltipContent>
        </Tooltip>
      )}

      {/* ARIA Live Region for screen readers */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {isListening ? t("listeningAnnouncement").replace("{transcript}", transcript) : ""}
      </div>
    </div>
  );
}

export default VoiceButton;
