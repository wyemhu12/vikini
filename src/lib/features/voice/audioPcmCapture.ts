// /lib/features/voice/audioPcmCapture.ts
// Browser PCM 16kHz AudioWorklet capture (static /worklets/pcm16-processor.js) and 24kHz PCM playback queue.

import { readStoredApiKey } from "@/lib/features/image-gen/studioHelpers";
import type { LiveTokenResponseData } from "@/lib/features/live/liveTypes";
import { logger } from "@/lib/utils/logger";

export interface LiveBidiSessionLike {
  sendRealtimeInput: (params: Record<string, unknown>) => void;
  close: () => void;
}

export function postDictationUsage(
  sessionId: string,
  action: "heartbeat" | "finalize",
  keepalive = false
): void {
  void fetch("/api/live/usage", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    keepalive,
    body: JSON.stringify({ sessionId, mode: "dictation", action }),
  }).catch((err: unknown) => {
    logger.warn("[useSmartDictation] Usage sync failed:", err);
  });
}

export async function requestDictationToken(
  language: string
): Promise<{
  sessionId: string;
  model: string;
  authToken: string;
  languageCodes?: string[];
} | null> {
  const byokKey = readStoredApiKey("vikini-gemini-key");
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (byokKey) headers["x-api-key"] = byokKey;

  const tokenRes = await fetch("/api/live/token", {
    method: "POST",
    headers,
    body: JSON.stringify({
      mode: "dictation",
      languageCode: language.startsWith("en") ? "en-US" : "vi-VN",
      forceTakeover: true,
    }),
  });
  if (!tokenRes.ok) return null;

  const json = (await tokenRes.json()) as {
    success?: boolean;
    data?: { sessionId: string; model: string; authToken: string; languageCodes?: string[] };
  };
  return json?.success && json.data?.authToken ? json.data : null;
}

export interface Pcm16CaptureHandle {
  stream: MediaStream;
  stop: () => Promise<void>;
}

export interface StartPcm16CaptureOptions {
  workletUrl?: string;
  onPcmChunk: (base64Pcm16: string) => void;
  onRms?: (rms: number) => void;
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToInt16Array(base64: string): Int16Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer);
}

export function isAudioWorkletCaptureSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof window.AudioContext !== "undefined" &&
    typeof AudioWorkletNode !== "undefined"
  );
}

export function createCaptureAudioContext(): AudioContext {
  try {
    return new AudioContext({ sampleRate: 16000 });
  } catch {
    return new AudioContext();
  }
}

export async function startPcm16Capture(
  options: StartPcm16CaptureOptions
): Promise<Pcm16CaptureHandle> {
  if (!isAudioWorkletCaptureSupported()) {
    throw new Error("AudioWorklet capture is not supported in this browser");
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
    },
  });

  const audioCtx = createCaptureAudioContext();
  let sourceNode: MediaStreamAudioSourceNode | null = null;
  let workletNode: AudioWorkletNode | null = null;
  let silentGain: GainNode | null = null;
  let stopped = false;

  const stop = async () => {
    if (stopped) return;
    stopped = true;
    try {
      if (workletNode) {
        workletNode.port.onmessage = null;
        workletNode.disconnect();
      }
      if (silentGain) {
        silentGain.disconnect();
      }
      if (sourceNode) {
        sourceNode.disconnect();
      }
    } finally {
      stream.getTracks().forEach((track) => track.stop());
      if (audioCtx.state !== "closed") {
        await audioCtx.close().catch(() => undefined);
      }
    }
  };

  try {
    if (audioCtx.state === "suspended") {
      await audioCtx.resume();
    }
    await audioCtx.audioWorklet.addModule(options.workletUrl ?? "/worklets/pcm16-processor.js");
    sourceNode = audioCtx.createMediaStreamSource(stream);
    workletNode = new AudioWorkletNode(audioCtx, "pcm16-processor", {
      processorOptions: { targetSampleRate: 16000, chunkSamples: 1600 },
    });
    silentGain = audioCtx.createGain();
    silentGain.gain.value = 0;

    workletNode.port.onmessage = (
      event: MessageEvent<{ type?: string; buffer?: ArrayBuffer; rms?: number }>
    ) => {
      if (stopped) return;
      const data = event.data;
      if (data?.type === "pcm16" && data.buffer instanceof ArrayBuffer) {
        options.onPcmChunk(arrayBufferToBase64(data.buffer));
        if (typeof data.rms === "number") {
          options.onRms?.(data.rms);
        }
      }
    };

    sourceNode.connect(workletNode);
    workletNode.connect(silentGain);
    silentGain.connect(audioCtx.destination);
    return { stream, stop };
  } catch (err) {
    await stop();
    throw err;
  }
}

export interface Pcm24kPlayer {
  enqueueBase64: (base64Pcm24k: string) => void;
  flush: () => void;
  close: () => Promise<void>;
}

/**
 * Gapless 24kHz PCM mono player used when Live Interactions falls back to WebSocket transport.
 */
export function createPcm24kPlayer(): Pcm24kPlayer {
  const audioCtx = new AudioContext({ sampleRate: 24000 });
  const activeSources = new Set<AudioBufferSourceNode>();
  let nextStartTime = 0;

  const enqueueBase64 = (base64Pcm24k: string) => {
    if (!base64Pcm24k || audioCtx.state === "closed") return;
    if (audioCtx.state === "suspended") {
      void audioCtx.resume();
    }
    const pcm16 = base64ToInt16Array(base64Pcm24k);
    if (pcm16.length === 0) return;

    const audioBuffer = audioCtx.createBuffer(1, pcm16.length, 24000);
    const channelData = audioBuffer.getChannelData(0);
    for (let i = 0; i < pcm16.length; i += 1) {
      channelData[i] = pcm16[i] / 0x8000;
    }

    const src = audioCtx.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(audioCtx.destination);
    const startAt = Math.max(audioCtx.currentTime, nextStartTime);
    nextStartTime = startAt + audioBuffer.duration;
    activeSources.add(src);
    src.onended = () => {
      activeSources.delete(src);
    };
    src.start(startAt);
  };

  const flush = () => {
    for (const src of activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    activeSources.clear();
    nextStartTime = audioCtx.currentTime;
  };

  const close = async () => {
    flush();
    if (audioCtx.state !== "closed") {
      await audioCtx.close().catch(() => undefined);
    }
  };

  return { enqueueBase64, flush, close };
}

export function stopMediaStreamTracks(stream: MediaStream | null | undefined): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // Ignore already-ended tracks
    }
  }
}

export function captureVideoFrameBase64(
  videoEl: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  maxWidth = 640
): string | null {
  if (videoEl.readyState < 2 || videoEl.videoWidth <= 0 || videoEl.videoHeight <= 0) return null;
  const scale = Math.min(1, maxWidth / videoEl.videoWidth);
  canvas.width = Math.max(1, Math.round(videoEl.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(videoEl.videoHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL("image/jpeg", 0.65);
  const commaIdx = dataUrl.indexOf(",");
  return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : null;
}

export interface VideoFrameLoopHandle {
  stream: MediaStream;
  stop: () => void;
}

export async function startVideoFrameLoop(
  target: "camera" | "screen",
  onFrame: (base64Jpeg: string) => void,
  intervalMs = 1000,
  onEnded?: () => void
): Promise<VideoFrameLoopHandle> {
  const stream =
    target === "camera"
      ? await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } })
      : await navigator.mediaDevices.getDisplayMedia({ video: true });
  const videoEl = document.createElement("video");
  videoEl.muted = true;
  videoEl.playsInline = true;
  videoEl.srcObject = stream;
  await videoEl.play().catch(() => undefined);

  const canvas = document.createElement("canvas");
  let stopped = false;
  const timer = setInterval(() => {
    const frame = captureVideoFrameBase64(videoEl, canvas);
    if (frame) onFrame(frame);
  }, intervalMs);

  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    for (const track of stream.getTracks()) {
      track.onended = null;
    }
    stopMediaStreamTracks(stream);
    videoEl.srcObject = null;
  };

  for (const track of stream.getTracks()) {
    track.onended = () => {
      stop();
      onEnded?.();
    };
  }

  return { stream, stop };
}

export interface LiveSessionUiState {
  status: "idle" | "connecting" | "connected" | "reconnecting" | "error";
  transportKind: "webrtc" | "websocket" | null;
  isMuted: boolean;
  videoSource: "none" | "camera" | "screen";
  isSpeaking: boolean;
  silenceWarningSeconds: number | null;
  remainingSecondsToday: number | null;
  isByok: boolean;
  conflictPending: boolean;
  errorMessage: string | null;
  sessionId: string | null;
}

export const INITIAL_LIVE_UI_STATE: LiveSessionUiState = {
  status: "idle",
  transportKind: null,
  isMuted: false,
  videoSource: "none",
  isSpeaking: false,
  silenceWarningSeconds: null,
  remainingSecondsToday: null,
  isByok: false,
  conflictPending: false,
  errorMessage: null,
  sessionId: null,
};

export async function acquireLiveTokenResult(
  params: object
): Promise<
  | { kind: "ok"; tok: LiveTokenResponseData }
  | { kind: "conflict"; sessionId?: string }
  | { kind: "error"; message: string; sessionId?: string }
> {
  const byokKey = readStoredApiKey("vikini-gemini-key");
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (byokKey) headers["x-api-key"] = byokKey;
  const res = await fetch("/api/live/token", {
    method: "POST",
    headers,
    body: JSON.stringify(params),
  });
  const json = (await res.json()) as {
    success?: boolean;
    data?: LiveTokenResponseData;
    error?: { code?: string; message?: string };
  };
  if (res.status === 409 && json.error?.code === "LIVE_SESSION_ALREADY_ACTIVE") {
    return { kind: "conflict", sessionId: json.data?.sessionId };
  }
  if (!res.ok || !json.success || !json.data) {
    return {
      kind: "error",
      message: json.error?.message || "Failed to start Live session",
      sessionId: json.data?.sessionId,
    };
  }
  return { kind: "ok", tok: json.data };
}
