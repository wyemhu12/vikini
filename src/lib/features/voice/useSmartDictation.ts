// /lib/features/voice/useSmartDictation.ts
// Smart Dictation via gemini-3.5-transcribe-live (Bidi WS + Ephemeral Token + Hybrid VAD)
// with cumulative span replacement and automatic fallback to browser Web Speech API.

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AudioTranscriptionConfigMode, GoogleGenAI, Modality } from "@google/genai";
import { logger } from "@/lib/utils/logger";
import {
  isAudioWorkletCaptureSupported,
  postDictationUsage,
  requestDictationToken,
  startPcm16Capture,
  type LiveBidiSessionLike,
  type Pcm16CaptureHandle,
} from "./audioPcmCapture";
import { useSpeechRecognition, type SpeechErrorCode } from "./useSpeechRecognition";

export type DictationEngine = "smart" | "fallback";

export interface UseSmartDictationOptions {
  language?: string;
  onInterimTranscript?: (cumulativeText: string) => void;
  onFinalTranscript?: (finalText: string) => void;
  onError?: (message: string, code: SpeechErrorCode) => void;
}

export interface UseSmartDictationReturn {
  isListening: boolean;
  isSupported: boolean;
  transcript: string;
  engine: DictationEngine;
  rmsLevel: number;
  error: string | null;
  errorCode: SpeechErrorCode | null;
  startListening: () => Promise<void>;
  stopListening: () => Promise<void>;
  toggleListening: () => void;
  resetTranscript: () => void;
}

const HEARTBEAT_INTERVAL_MS = 30_000;
const DICTATION_SILENCE_STOP_MS = 3000;
const FLUSH_WAIT_MS = 1000;

export function useSmartDictation(options: UseSmartDictationOptions = {}): UseSmartDictationReturn {
  const { language = "vi-VN", onInterimTranscript, onFinalTranscript, onError } = options;

  const [smartListening, setSmartListening] = useState(false);
  const [smartTranscript, setSmartTranscript] = useState("");
  const [engine, setEngine] = useState<DictationEngine>("smart");
  const [rmsLevel, setRmsLevel] = useState(0);
  const [smartError, setSmartError] = useState<string | null>(null);
  const [smartErrorCode, setSmartErrorCode] = useState<SpeechErrorCode | null>(null);

  const captureRef = useRef<Pcm16CaptureHandle | null>(null);
  const sessionRef = useRef<LiveBidiSessionLike | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushResolveRef = useRef<(() => void) | null>(null);
  const cumulativeRef = useRef("");
  const finalizedRef = useRef(false);
  const unmountedRef = useRef(false);
  const stoppingRef = useRef(false);

  const onInterimRef = useRef(onInterimTranscript);
  const onFinalRef = useRef(onFinalTranscript);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onInterimRef.current = onInterimTranscript;
    onFinalRef.current = onFinalTranscript;
    onErrorRef.current = onError;
  }, [onInterimTranscript, onFinalTranscript, onError]);

  const fallbackSpeech = useSpeechRecognition({
    language,
    continuous: true,
    interimResults: true,
    silenceTimeout: DICTATION_SILENCE_STOP_MS,
    onTranscript: (res) => {
      if (!res.isFinal) onInterimRef.current?.(res.transcript);
    },
    onFinalResult: (text) => onFinalRef.current?.(text),
    onError: (msg, code) => onErrorRef.current?.(msg, code),
  });

  const cancelPendingFlush = useCallback(() => {
    if (flushTimerRef.current) {
      clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    const resolveFlush = flushResolveRef.current;
    flushResolveRef.current = null;
    resolveFlush?.();
  }, []);

  const cleanupSmartSession = useCallback(
    async (sendFinal: boolean, awaitFlush = true) => {
      if (stoppingRef.current) {
        if (!awaitFlush) cancelPendingFlush();
        return;
      }
      stoppingRef.current = true;

      if (heartbeatRef.current) clearInterval(heartbeatRef.current);
      if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
      heartbeatRef.current = null;
      silenceTimerRef.current = null;

      const activeCapture = captureRef.current;
      captureRef.current = null;
      if (activeCapture) await activeCapture.stop();

      const activeSession = sessionRef.current;
      if (activeSession) {
        try {
          activeSession.sendRealtimeInput({ audioStreamEnd: true });
        } catch {
          /* closing */
        }
        if (awaitFlush && !finalizedRef.current && !unmountedRef.current) {
          await new Promise<void>((resolve) => {
            flushResolveRef.current = resolve;
            flushTimerRef.current = setTimeout(() => cancelPendingFlush(), FLUSH_WAIT_MS);
          });
        }
        sessionRef.current = null;
        try {
          activeSession.close();
        } catch {
          /* closing */
        }
      }

      const sid = sessionIdRef.current;
      sessionIdRef.current = null;
      if (sid) postDictationUsage(sid, "finalize", true);

      if (
        sendFinal &&
        !finalizedRef.current &&
        !unmountedRef.current &&
        cumulativeRef.current.trim()
      ) {
        finalizedRef.current = true;
        onFinalRef.current?.(cumulativeRef.current);
      }
      if (!unmountedRef.current) {
        setSmartListening(false);
        setRmsLevel(0);
      }
      stoppingRef.current = false;
    },
    [cancelPendingFlush]
  );

  const stopListening = useCallback(async () => {
    if (fallbackSpeech.isListening) fallbackSpeech.stopListening();
    await cleanupSmartSession(true, true);
  }, [cleanupSmartSession, fallbackSpeech]);

  const startSmartSession = useCallback(async (): Promise<boolean> => {
    if (!isAudioWorkletCaptureSupported()) return false;
    const tokenData = await requestDictationToken(language);
    if (!tokenData || unmountedRef.current) return false;

    sessionIdRef.current = tokenData.sessionId;
    cumulativeRef.current = "";
    finalizedRef.current = false;
    setSmartTranscript("");
    setSmartError(null);
    setSmartErrorCode(null);
    setEngine("smart");

    const ai = new GoogleGenAI({
      apiKey: tokenData.authToken,
      httpOptions: { apiVersion: "v1beta" },
    });
    let wsErrored = false;
    const session = (await ai.live.connect({
      model: tokenData.model,
      config: {
        responseModalities: [Modality.TEXT],
        inputAudioTranscription: { mode: AudioTranscriptionConfigMode.SMART },
      },
      callbacks: {
        onmessage: (msg) => {
          const content = msg.serverContent as
            | {
                interimInputTranscription?: { text?: string };
                inputTranscription?: { text?: string };
                turnComplete?: boolean;
              }
            | undefined;
          const nextText =
            content?.inputTranscription?.text ?? content?.interimInputTranscription?.text;
          if (typeof nextText === "string" && nextText.length > 0) {
            cumulativeRef.current = nextText;
            if (!unmountedRef.current) setSmartTranscript(nextText);
            onInterimRef.current?.(nextText);
            if (
              content?.inputTranscription?.text &&
              !finalizedRef.current &&
              !unmountedRef.current
            ) {
              finalizedRef.current = true;
              onFinalRef.current?.(nextText);
              cancelPendingFlush();
              void cleanupSmartSession(false, false);
              return;
            }
          }
          if (content?.turnComplete) cancelPendingFlush();
        },
        onerror: () => {
          wsErrored = true;
          cancelPendingFlush();
          void cleanupSmartSession(true, false);
        },
        onclose: () => {
          cancelPendingFlush();
          if (!stoppingRef.current && sessionRef.current) void cleanupSmartSession(true, false);
        },
      },
    })) as unknown as LiveBidiSessionLike;

    if (wsErrored || unmountedRef.current) {
      try {
        session.close();
      } catch {
        /* closing */
      }
      await cleanupSmartSession(false, false);
      return false;
    }
    sessionRef.current = session;
    captureRef.current = await startPcm16Capture({
      onPcmChunk: (base64Pcm) => {
        try {
          sessionRef.current?.sendRealtimeInput({
            audio: { data: base64Pcm, mimeType: "audio/pcm;rate=16000" },
          });
        } catch {
          /* transient send */
        }
      },
      onRms: (rms) => {
        if (!unmountedRef.current) setRmsLevel(rms);
        if (rms > 0.015) {
          if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
          silenceTimerRef.current = setTimeout(() => {
            void cleanupSmartSession(true, true);
          }, DICTATION_SILENCE_STOP_MS);
        }
      },
    });
    if (unmountedRef.current) {
      await cleanupSmartSession(false, false);
      return false;
    }
    setSmartListening(true);
    heartbeatRef.current = setInterval(() => {
      if (sessionIdRef.current) postDictationUsage(sessionIdRef.current, "heartbeat");
    }, HEARTBEAT_INTERVAL_MS);
    return true;
  }, [cancelPendingFlush, cleanupSmartSession, language]);

  const startListening = useCallback(async () => {
    try {
      const ok = await startSmartSession();
      if (ok) return;
    } catch (err: unknown) {
      logger.warn(
        "[useSmartDictation] Smart dictation unavailable, falling back to Web Speech:",
        err
      );
      await cleanupSmartSession(false, false);
    }

    if (!unmountedRef.current) {
      setEngine("fallback");
      fallbackSpeech.startListening();
    }
  }, [cleanupSmartSession, fallbackSpeech, startSmartSession]);

  const toggleListening = useCallback(() => {
    if (smartListening || fallbackSpeech.isListening) void stopListening();
    else void startListening();
  }, [fallbackSpeech.isListening, smartListening, startListening, stopListening]);

  const resetTranscript = useCallback(() => {
    cumulativeRef.current = "";
    setSmartTranscript("");
    fallbackSpeech.resetTranscript();
  }, [fallbackSpeech]);

  useEffect(() => {
    unmountedRef.current = false;
    const onPageHide = () => {
      const sid = sessionIdRef.current;
      if (sid) postDictationUsage(sid, "finalize", true);
    };
    window.addEventListener("pagehide", onPageHide);
    return () => {
      unmountedRef.current = true;
      window.removeEventListener("pagehide", onPageHide);
      cancelPendingFlush();
      void cleanupSmartSession(false, false);
    };
  }, [cancelPendingFlush, cleanupSmartSession]);

  return {
    isListening: smartListening || fallbackSpeech.isListening,
    isSupported: isAudioWorkletCaptureSupported() || fallbackSpeech.isSupported,
    transcript: engine === "smart" ? smartTranscript : fallbackSpeech.transcript,
    engine,
    rmsLevel,
    error: engine === "smart" ? smartError : fallbackSpeech.error,
    errorCode: engine === "smart" ? smartErrorCode : fallbackSpeech.errorCode,
    startListening,
    stopListening,
    toggleListening,
    resetTranscript,
  };
}
