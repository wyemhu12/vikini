// /lib/features/voice/useSmartDictation.ts
// Smart Dictation via gemini-transcribe-live-1 (Bidi WS + Ephemeral Token + Hybrid VAD)
// with continuous multi-utterance SMART buffering, instant connecting state, and Web Speech fallback.

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { logger } from "@/lib/utils/logger";
import {
  isAudioWorkletCaptureSupported,
  postDictationUsage,
  type LiveBidiSessionLike,
  type Pcm16CaptureHandle,
} from "./audioPcmCapture";
import {
  acquireSmartDictationResources,
  applyParsedSmartEvent,
  composeSmartDisplayText,
  createBoundedPcmBuffer,
  createEmptyDictationBuffers,
  drainPcmBufferToSession,
  openSmartSessionWithGuard,
  parseSmartServerMessage,
  resetDictationErrorAndFlags,
  sendPcmChunkSafely,
  stopSmartCaptureAndFlush,
} from "./smartDictationHelpers";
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
  isConnecting: boolean;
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
const DICTATION_SILENCE_STOP_MS = 12_000;
const FLUSH_WAIT_MS = 1500;
const SPEECH_RMS_THRESHOLD = 0.006;

export function useSmartDictation(options: UseSmartDictationOptions = {}): UseSmartDictationReturn {
  const { language = "vi-VN", onInterimTranscript, onFinalTranscript, onError } = options;

  const [smartListening, setSmartListening] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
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
  const sessionGenRef = useRef(0);
  const isConnectingRef = useRef(false);
  const smartListeningRef = useRef(false);
  const bufRef = useRef(createEmptyDictationBuffers());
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
      if (!res.isFinal) {
        onInterimRef.current?.(
          composeSmartDisplayText(bufRef.current.fallbackAccum, res.transcript)
        );
      }
    },
    onFinalResult: (text) => {
      const next = composeSmartDisplayText(bufRef.current.fallbackAccum, text);
      bufRef.current.fallbackAccum = next;
      onInterimRef.current?.(next);
      onFinalRef.current?.(next);
    },
    onError: (msg, code) => onErrorRef.current?.(msg, code),
  });

  const cancelPendingFlush = useCallback(() => {
    if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
    flushTimerRef.current = null;
    const resolveFlush = flushResolveRef.current;
    flushResolveRef.current = null;
    resolveFlush?.();
  }, []);

  const clearTimers = useCallback(() => {
    if (heartbeatRef.current) clearInterval(heartbeatRef.current);
    if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
    heartbeatRef.current = null;
    silenceTimerRef.current = null;
  }, []);

  const cleanupSmartSession = useCallback(
    async (sendFinal: boolean, awaitFlush = true) => {
      if (stoppingRef.current) {
        if (!awaitFlush) cancelPendingFlush();
        return;
      }
      stoppingRef.current = true;
      clearTimers();
      const activeCapture = captureRef.current;
      const activeSession = sessionRef.current;
      const sid = sessionIdRef.current;
      captureRef.current = null;
      sessionIdRef.current = null;

      await stopSmartCaptureAndFlush({
        capture: activeCapture,
        session: activeSession,
        shouldAwaitFlush: awaitFlush && !bufRef.current.finalized && !unmountedRef.current,
        flushWaitMs: FLUSH_WAIT_MS,
        registerFlush: (resolve, timer) => {
          flushResolveRef.current = resolve;
          flushTimerRef.current = timer;
        },
        cancelFlush: cancelPendingFlush,
        onBeforeClose: () => {
          sessionGenRef.current += 1;
          sessionRef.current = null;
        },
        sessionId: sid,
      });

      if (
        sendFinal &&
        !bufRef.current.finalized &&
        !unmountedRef.current &&
        bufRef.current.cumulative.trim()
      ) {
        bufRef.current.finalized = true;
        onFinalRef.current?.(bufRef.current.cumulative);
      }
      isConnectingRef.current = false;
      smartListeningRef.current = false;
      if (!unmountedRef.current) {
        setIsConnecting(false);
        setSmartListening(false);
        setRmsLevel(0);
      }
      stoppingRef.current = false;
    },
    [cancelPendingFlush, clearTimers]
  );

  const armSilenceTimer = useCallback(
    (gen: number) => {
      if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = setTimeout(() => {
        if (sessionGenRef.current === gen && !stoppingRef.current) {
          void cleanupSmartSession(true, true);
        }
      }, DICTATION_SILENCE_STOP_MS);
    },
    [cleanupSmartSession]
  );

  const handleServerMessage = useCallback(
    (gen: number, msg: { serverContent?: unknown }) => {
      if (sessionGenRef.current !== gen) return;
      applyParsedSmartEvent({
        ev: parseSmartServerMessage(msg, bufRef.current.committed),
        buffers: bufRef.current,
        isStopping: stoppingRef.current,
        isUnmounted: unmountedRef.current,
        setTranscript: setSmartTranscript,
        onInterim: onInterimRef.current,
        onFinal: onFinalRef.current,
        cancelFlush: cancelPendingFlush,
        armSilence: () => armSilenceTimer(gen),
      });
    },
    [armSilenceTimer, cancelPendingFlush]
  );

  const stopListening = useCallback(async () => {
    if (isConnectingRef.current && !smartListeningRef.current) {
      sessionGenRef.current += 1;
      isConnectingRef.current = false;
      if (!unmountedRef.current) setIsConnecting(false);
      await cleanupSmartSession(false, false);
      return;
    }
    if (fallbackSpeech.isListening) fallbackSpeech.stopListening();
    await cleanupSmartSession(true, true);
  }, [cleanupSmartSession, fallbackSpeech]);

  const fallbackToWebSpeech = useCallback(
    (gen: number) => {
      if (sessionGenRef.current !== gen || unmountedRef.current) return;
      isConnectingRef.current = false;
      setIsConnecting(false);
      setEngine("fallback");
      fallbackSpeech.startListening();
    },
    [fallbackSpeech]
  );

  const startListening = useCallback(async () => {
    const gen = ++sessionGenRef.current;
    const isCurrent = () => sessionGenRef.current === gen && !unmountedRef.current;
    isConnectingRef.current = true;
    bufRef.current = createEmptyDictationBuffers();
    setIsConnecting(true);
    setSmartTranscript("");
    setSmartError(null);
    setSmartErrorCode(null);
    if (!isAudioWorkletCaptureSupported()) return fallbackToWebSpeech(gen);
    setEngine("smart");

    const pcmBuffer = createBoundedPcmBuffer();
    let localSession: LiveBidiSessionLike | null = null;
    const acquired = await acquireSmartDictationResources({
      language,
      isCurrent,
      onPcmChunk: (chunk) => {
        if (sessionGenRef.current !== gen) return;
        if (!localSession) return pcmBuffer.enqueue(chunk);
        sendPcmChunkSafely(localSession, chunk);
      },
      onRms: (rms) => {
        if (!isCurrent()) return;
        setRmsLevel(rms);
        if (rms > SPEECH_RMS_THRESHOLD && !stoppingRef.current) armSilenceTimer(gen);
      },
    });
    if (acquired.status === "cancelled") return;
    if (acquired.status === "fallback") return fallbackToWebSpeech(gen);
    if (acquired.status === "mic_error") {
      resetDictationErrorAndFlags(
        isConnectingRef,
        setIsConnecting,
        setSmartError,
        setSmartErrorCode,
        acquired.message,
        acquired.code
      );
      onErrorRef.current?.(acquired.message, acquired.code);
      return;
    }

    const { tokenData, capture } = acquired;
    const opened = await openSmartSessionWithGuard({
      tokenData,
      capture,
      isCurrent,
      onMessage: (msg) => handleServerMessage(gen, msg),
      onFatalError: () => {
        if (sessionGenRef.current !== gen) return;
        cancelPendingFlush();
        void cleanupSmartSession(true, false);
      },
      onUnexpectedClose: () => {
        if (sessionGenRef.current !== gen) return;
        cancelPendingFlush();
        if (!stoppingRef.current && sessionRef.current) void cleanupSmartSession(true, false);
      },
    });
    if (opened.status === "aborted") {
      if (isCurrent()) {
        isConnectingRef.current = false;
        setIsConnecting(false);
      }
      return;
    }
    if (opened.status === "error") {
      logger.warn("[useSmartDictation] Smart dictation unavailable, falling back:", opened.error);
      fallbackToWebSpeech(gen);
      return;
    }

    const session = opened.session;
    sessionRef.current = session;
    captureRef.current = capture;
    sessionIdRef.current = tokenData.sessionId;
    localSession = session;
    drainPcmBufferToSession(pcmBuffer, session);
    isConnectingRef.current = false;
    smartListeningRef.current = true;
    setIsConnecting(false);
    setSmartListening(true);
    armSilenceTimer(gen);
    heartbeatRef.current = setInterval(() => {
      if (sessionIdRef.current) postDictationUsage(sessionIdRef.current, "heartbeat");
    }, HEARTBEAT_INTERVAL_MS);
  }, [
    armSilenceTimer,
    cancelPendingFlush,
    cleanupSmartSession,
    fallbackToWebSpeech,
    handleServerMessage,
    language,
  ]);

  const toggleListening = useCallback(() => {
    if (isConnectingRef.current || smartListeningRef.current || fallbackSpeech.isListening) {
      void stopListening();
    } else {
      void startListening();
    }
  }, [fallbackSpeech.isListening, startListening, stopListening]);

  const resetTranscript = useCallback(() => {
    bufRef.current = createEmptyDictationBuffers();
    setSmartTranscript("");
    fallbackSpeech.resetTranscript();
  }, [fallbackSpeech]);

  useEffect(() => {
    unmountedRef.current = false;
    const onPageHide = () => {
      if (sessionIdRef.current) postDictationUsage(sessionIdRef.current, "finalize", true);
    };
    window.addEventListener("pagehide", onPageHide);
    return () => {
      unmountedRef.current = true;
      sessionGenRef.current += 1;
      window.removeEventListener("pagehide", onPageHide);
      cancelPendingFlush();
      void cleanupSmartSession(false, false);
    };
  }, [cancelPendingFlush, cleanupSmartSession]);

  return {
    isListening: smartListening || fallbackSpeech.isListening,
    isConnecting,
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
