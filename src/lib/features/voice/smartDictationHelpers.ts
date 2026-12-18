// /lib/features/voice/smartDictationHelpers.ts
// Helpers for Smart Dictation connection config, message parsing, text composition, PCM buffering, and error mapping.

import { AudioTranscriptionConfigMode, GoogleGenAI, Modality } from "@google/genai";
import { logger } from "@/lib/utils/logger";
import {
  postDictationUsage,
  requestDictationToken,
  startPcm16Capture,
  type LiveBidiSessionLike,
  type Pcm16CaptureHandle,
} from "./audioPcmCapture";
import type { SpeechErrorCode } from "./useSpeechRecognition";

export interface BoundedPcmBuffer {
  enqueue: (chunk: string) => void;
  drain: () => string[];
  clear: () => void;
}

export interface SmartServerContent {
  interimInputTranscription?: { text?: string };
  inputTranscription?: { text?: string };
  turnComplete?: boolean;
}

export type ParsedSmartEvent =
  | { kind: "committed"; text: string; turnComplete: boolean }
  | { kind: "interim"; text: string; turnComplete: boolean }
  | { kind: "turn_complete" }
  | { kind: "none" };

export function buildDictationConnectConfig(languageCodes?: string[]) {
  const validCodes = languageCodes?.filter((code) => code.trim().length > 0);
  return {
    responseModalities: [Modality.TEXT],
    inputAudioTranscription: {
      mode: AudioTranscriptionConfigMode.SMART,
      ...(validCodes && validCodes.length > 0 ? { languageCodes: validCodes } : {}),
    },
  };
}

export function composeSmartDisplayText(committed: string, interim: string): string {
  const cleanCommitted = committed.trim();
  const cleanInterim = interim.trim();
  if (!cleanInterim) return cleanCommitted;
  if (!cleanCommitted) return cleanInterim;
  if (cleanInterim.startsWith(cleanCommitted)) return cleanInterim;
  return `${cleanCommitted} ${cleanInterim}`;
}

export function parseSmartServerMessage(
  msg: { serverContent?: unknown },
  committedText: string
): ParsedSmartEvent {
  const content = msg.serverContent as SmartServerContent | undefined;
  const turnComplete = Boolean(content?.turnComplete);
  if (content?.inputTranscription !== undefined) {
    return {
      kind: "committed",
      text: content.inputTranscription.text ?? "",
      turnComplete,
    };
  }
  const interimText = content?.interimInputTranscription?.text;
  if (typeof interimText === "string" && interimText.length > 0) {
    return {
      kind: "interim",
      text: composeSmartDisplayText(committedText, interimText),
      turnComplete,
    };
  }
  return turnComplete ? { kind: "turn_complete" } : { kind: "none" };
}

export function createBoundedPcmBuffer(maxChunks = 35): BoundedPcmBuffer {
  const queue: string[] = [];
  const cap = Math.max(1, maxChunks);
  return {
    enqueue(chunk: string) {
      if (!chunk) return;
      if (queue.length >= cap) queue.shift();
      queue.push(chunk);
    },
    drain() {
      return queue.length === 0 ? [] : queue.splice(0, queue.length);
    },
    clear() {
      queue.length = 0;
    },
  };
}

export function classifyCaptureError(err: unknown): SpeechErrorCode {
  if (typeof err === "object" && err !== null && "name" in err) {
    const name = String((err as { name: unknown }).name);
    if (name === "NotAllowedError" || name === "PermissionDeniedError") {
      return "not-allowed";
    }
    if (
      name === "NotFoundError" ||
      name === "NotReadableError" ||
      name === "OverconstrainedError"
    ) {
      return "audio-capture";
    }
  }
  return "start-failed";
}

export function sendPcmChunkSafely(session: LiveBidiSessionLike | null, chunk: string): void {
  if (!session) return;
  try {
    session.sendRealtimeInput({
      audio: { data: chunk, mimeType: "audio/pcm;rate=16000" },
    });
  } catch {
    /* transient send */
  }
}

export function closeSessionSafely(session: LiveBidiSessionLike | null): void {
  if (!session) return;
  try {
    session.close();
  } catch {
    /* closing */
  }
}

export interface ConnectSmartDictationParams {
  authToken: string;
  model: string;
  languageCodes?: string[];
  onMessage: (msg: { serverContent?: unknown }) => void;
  onError: () => void;
  onClose: () => void;
}

export async function connectSmartDictationSession(
  params: ConnectSmartDictationParams
): Promise<LiveBidiSessionLike> {
  const ai = new GoogleGenAI({
    apiKey: params.authToken,
    httpOptions: { apiVersion: "v1beta" },
  });
  return (await ai.live.connect({
    model: params.model,
    config: buildDictationConnectConfig(params.languageCodes),
    callbacks: {
      onmessage: params.onMessage,
      onerror: params.onError,
      onclose: params.onClose,
    },
  })) as unknown as LiveBidiSessionLike;
}

export interface DictationTokenPayload {
  sessionId: string;
  model: string;
  authToken: string;
  languageCodes?: string[];
}

export type AcquireDictationResult =
  | { status: "ready"; tokenData: DictationTokenPayload; capture: Pcm16CaptureHandle }
  | { status: "cancelled" }
  | { status: "fallback" }
  | { status: "mic_error"; message: string; code: SpeechErrorCode };

export async function acquireSmartDictationResources(params: {
  language: string;
  isCurrent: () => boolean;
  onPcmChunk: (chunk: string) => void;
  onRms: (rms: number) => void;
}): Promise<AcquireDictationResult> {
  const [tokenResult, captureResult] = await Promise.allSettled([
    requestDictationToken(params.language),
    startPcm16Capture({ onPcmChunk: params.onPcmChunk, onRms: params.onRms }),
  ]);

  if (captureResult.status === "rejected") {
    if (!params.isCurrent()) return { status: "cancelled" };
    const code = classifyCaptureError(captureResult.reason);
    if (code === "not-allowed" || code === "audio-capture") {
      const message =
        captureResult.reason instanceof Error
          ? captureResult.reason.message
          : "Microphone unavailable";
      return { status: "mic_error", message, code };
    }
    logger.warn("[useSmartDictation] PCM capture failed, falling back:", captureResult.reason);
    return { status: "fallback" };
  }

  const capture = captureResult.value;
  if (!params.isCurrent()) {
    await capture.stop();
    return { status: "cancelled" };
  }

  if (tokenResult.status === "rejected" || !tokenResult.value) {
    await capture.stop();
    if (tokenResult.status === "rejected") {
      logger.warn("[useSmartDictation] Token fetch failed, falling back:", tokenResult.reason);
    }
    return { status: "fallback" };
  }

  return { status: "ready", tokenData: tokenResult.value, capture };
}

export async function teardownAbortedConnect(
  session: LiveBidiSessionLike | null,
  capture: Pcm16CaptureHandle,
  sessionId: string
): Promise<void> {
  closeSessionSafely(session);
  await capture.stop();
  postDictationUsage(sessionId, "finalize", true);
}

export async function waitForSmartFlush(
  timeoutMs: number,
  register: (resolve: () => void, timer: ReturnType<typeof setTimeout>) => void,
  onTimeout: () => void
): Promise<void> {
  await new Promise<void>((resolve) => {
    const timer = setTimeout(onTimeout, timeoutMs);
    register(resolve, timer);
  });
}

export interface DictationBuffers {
  committed: string;
  cumulative: string;
  fallbackAccum: string;
  finalized: boolean;
}

export function createEmptyDictationBuffers(): DictationBuffers {
  return { committed: "", cumulative: "", fallbackAccum: "", finalized: false };
}

export async function stopSmartCaptureAndFlush(params: {
  capture: Pcm16CaptureHandle | null;
  session: LiveBidiSessionLike | null;
  shouldAwaitFlush: boolean;
  flushWaitMs: number;
  registerFlush: (resolve: () => void, timer: ReturnType<typeof setTimeout>) => void;
  cancelFlush: () => void;
  onBeforeClose: () => void;
  sessionId: string | null;
}): Promise<void> {
  if (params.capture) await params.capture.stop();
  if (params.session) {
    try {
      params.session.sendRealtimeInput({ audioStreamEnd: true });
    } catch {
      /* closing */
    }
    if (params.shouldAwaitFlush) {
      await waitForSmartFlush(params.flushWaitMs, params.registerFlush, params.cancelFlush);
    }
    params.onBeforeClose();
    closeSessionSafely(params.session);
  }
  if (params.sessionId) postDictationUsage(params.sessionId, "finalize", true);
}

export function applyParsedSmartEvent(params: {
  ev: ParsedSmartEvent;
  buffers: DictationBuffers;
  isStopping: boolean;
  isUnmounted: boolean;
  setTranscript: (text: string) => void;
  onInterim?: (text: string) => void;
  onFinal?: (text: string) => void;
  cancelFlush: () => void;
  armSilence: () => void;
}): void {
  const { ev, buffers, isStopping, isUnmounted } = params;
  if (ev.kind === "committed" || ev.kind === "interim") {
    if (ev.kind === "committed") buffers.committed = ev.text;
    buffers.cumulative = ev.text;
    if (!isUnmounted) params.setTranscript(ev.text);
    params.onInterim?.(ev.text);
    if (ev.kind === "committed" && isStopping) {
      if (!buffers.finalized && !isUnmounted && ev.text.trim()) {
        buffers.finalized = true;
        params.onFinal?.(ev.text);
      }
      params.cancelFlush();
    } else if (!isStopping) {
      params.armSilence();
    }
  }
  if (isStopping && (ev.kind === "turn_complete" || (ev.kind !== "none" && ev.turnComplete))) {
    params.cancelFlush();
  }
}

export function drainPcmBufferToSession(
  buffer: BoundedPcmBuffer,
  session: LiveBidiSessionLike
): void {
  for (const chunk of buffer.drain()) {
    sendPcmChunkSafely(session, chunk);
  }
}

export function resetDictationErrorAndFlags(
  isConnectingRef: { current: boolean },
  setIsConnecting: (v: boolean) => void,
  setError: (v: string | null) => void,
  setErrorCode: (v: SpeechErrorCode | null) => void,
  message: string,
  code: SpeechErrorCode
): void {
  isConnectingRef.current = false;
  setIsConnecting(false);
  setError(message);
  setErrorCode(code);
}

export async function openSmartSessionWithGuard(params: {
  tokenData: DictationTokenPayload;
  capture: Pcm16CaptureHandle;
  isCurrent: () => boolean;
  onMessage: (msg: { serverContent?: unknown }) => void;
  onFatalError: () => void;
  onUnexpectedClose: () => void;
}): Promise<
  | { status: "open"; session: LiveBidiSessionLike }
  | { status: "aborted" }
  | { status: "error"; error: unknown }
> {
  let wsErrored = false;
  try {
    const session = await connectSmartDictationSession({
      authToken: params.tokenData.authToken,
      model: params.tokenData.model,
      languageCodes: params.tokenData.languageCodes,
      onMessage: params.onMessage,
      onError: () => {
        wsErrored = true;
        params.onFatalError();
      },
      onClose: params.onUnexpectedClose,
    });
    if (wsErrored || !params.isCurrent()) {
      await teardownAbortedConnect(session, params.capture, params.tokenData.sessionId);
      return { status: "aborted" };
    }
    return { status: "open", session };
  } catch (error: unknown) {
    await teardownAbortedConnect(null, params.capture, params.tokenData.sessionId);
    return { status: "error", error };
  }
}
