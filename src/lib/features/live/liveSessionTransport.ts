// /lib/features/live/liveSessionTransport.ts
// Pure non-React Live Interactions types, token fetcher, transport opener (WebRTC primary + WS fallback), and event pump.

import { GoogleGenAI, InteractionWebRTCTransport } from "@google/genai";
import {
  createPcm24kPlayer,
  startPcm16Capture,
  startVideoFrameLoop,
  stopMediaStreamTracks,
  type Pcm16CaptureHandle,
  type Pcm24kPlayer,
  type VideoFrameLoopHandle,
} from "@/lib/features/voice/audioPcmCapture";
import {
  startRemoteAudioActivityMonitor,
  startStreamRmsMonitor,
  type StreamRmsMonitorHandle,
} from "@/lib/features/voice/audioStreamMonitor";
import { logger } from "@/lib/utils/logger";

export {
  pumpLiveEvents,
  runLivePumpWatcher,
  type LivePumpOutcome,
  type LiveTurnUpdateMode,
} from "./liveEventPump";
import {
  postLiveUsageAction,
  type LiveConnectionLike,
  type LiveContextType,
  type LiveSessionMode,
  type LiveTokenResponseData,
  type LiveTranscriptTurn,
  type WorkshopLiveContextInput,
} from "./liveTypes";

export type VikiniLiveStatus = "idle" | "connecting" | "connected" | "reconnecting" | "error";

export interface LiveSessionUiState {
  status: VikiniLiveStatus;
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
  const res = await fetch("/api/live/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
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

export interface LiveCaptionTurn extends LiveTranscriptTurn {
  id: string;
}

export interface LiveAutoDisconnectSnapshot {
  sessionId: string;
  mode: Exclude<LiveSessionMode, "dictation">;
  isByok: boolean;
  turns: LiveCaptionTurn[];
  reason: "silence" | "quota" | "server_closed" | "error";
}

export interface StartVikiniLiveParams {
  mode: Exclude<LiveSessionMode, "dictation">;
  contextType: LiveContextType;
  conversationId?: string | null;
  gemId?: string | null;
  personaId?: string | null;
  voiceName?: string;
  languageCode?: "vi-VN" | "en-US";
  thinkingLevel?: "minimal" | "low" | "medium";
  enableVideo?: boolean;
  enableWebSearch?: boolean;
  forceTakeover?: boolean;
  workshopContext?: WorkshopLiveContextInput;
  resumeSummary?: string;
}

export interface OpenedLiveConnection {
  conn: LiveConnectionLike;
  transportKind: "webrtc" | "websocket";
  micStream: MediaStream | null;
  micMonitor: StreamRmsMonitorHandle | null;
  remoteMonitor: StreamRmsMonitorHandle | null;
  capture: Pcm16CaptureHandle | null;
  player: Pcm24kPlayer | null;
}

export async function toggleLiveVideoSessionLoop(opts: {
  rt: LiveSessionRuntimeRefs;
  target: "camera" | "screen";
  onSourceChange: (src: "none" | "camera" | "screen") => void;
}): Promise<void> {
  const { rt, target, onSourceChange } = opts;
  const current = rt.videoSource;
  rt.videoLoop?.stop();
  rt.videoLoop = null;
  if (current === target) {
    rt.videoSource = "none";
    onSourceChange("none");
    return;
  }
  try {
    const handle = await startVideoFrameLoop(
      target,
      (frame) => {
        void rt.conn
          ?.send({
            event_type: "input.video.append",
            data: frame,
            mime_type: "image/jpeg",
            stream_id: target,
          })
          .catch(() => undefined);
      },
      1000,
      () => {
        rt.videoLoop = null;
        rt.videoSource = "none";
        if (!rt.unmounted) onSourceChange("none");
      }
    );
    if (rt.unmounted) {
      handle.stop();
      return;
    }
    rt.videoLoop = handle;
    rt.videoSource = target;
    onSourceChange(target);
  } catch {
    rt.videoSource = "none";
    if (!rt.unmounted) onSourceChange("none");
  }
}

export interface LiveSessionRuntimeRefs {
  audioElement: HTMLAudioElement | null;
  conn: LiveConnectionLike | null;
  micStream: MediaStream | null;
  micMonitor: StreamRmsMonitorHandle | null;
  remoteMonitor: StreamRmsMonitorHandle | null;
  videoLoop: VideoFrameLoopHandle | null;
  capture: Pcm16CaptureHandle | null;
  player: Pcm24kPlayer | null;
  heartbeat: ReturnType<typeof setInterval> | null;
  silence: ReturnType<typeof setInterval> | null;
  lastActivity: number;
  isSpeaking: boolean;
  sessionId: string | null;
  activeParams: StartVikiniLiveParams | null;
  isByok: boolean;
  muted: boolean;
  videoSource: "none" | "camera" | "screen";
  cleaningUp: boolean;
  unmounted: boolean;
  turns: LiveCaptionTurn[];
  connectionGen: number;
  reconnectAttempts: number;
}

export function createLiveSessionRuntimeRefs(): LiveSessionRuntimeRefs {
  return {
    audioElement: null,
    conn: null,
    micStream: null,
    micMonitor: null,
    remoteMonitor: null,
    videoLoop: null,
    capture: null,
    player: null,
    heartbeat: null,
    silence: null,
    lastActivity: Date.now(),
    isSpeaking: false,
    sessionId: null,
    activeParams: null,
    isByok: false,
    muted: false,
    videoSource: "none",
    cleaningUp: false,
    unmounted: false,
    turns: [],
    connectionGen: 0,
    reconnectAttempts: 0,
  };
}

export async function disposeLiveSessionHandles(refs: LiveSessionRuntimeRefs): Promise<void> {
  if (refs.heartbeat) clearInterval(refs.heartbeat);
  if (refs.silence) clearInterval(refs.silence);
  refs.heartbeat = null;
  refs.silence = null;
  refs.isSpeaking = false;
  refs.videoLoop?.stop();
  refs.videoLoop = null;
  const { capture, micStream, micMonitor, remoteMonitor, player, audioElement, conn } = refs;
  refs.capture = null;
  refs.micStream = null;
  refs.micMonitor = null;
  refs.remoteMonitor = null;
  refs.player = null;
  refs.conn = null;
  if (micMonitor) await micMonitor.stop().catch(() => undefined);
  if (remoteMonitor) await remoteMonitor.stop().catch(() => undefined);
  if (capture) await capture.stop();
  stopMediaStreamTracks(micStream);
  if (player) await player.close();
  if (audioElement) {
    audioElement.pause();
    audioElement.srcObject = null;
  }
  if (conn) await conn.cancel().catch(() => undefined);
}

const DEFAULT_HEARTBEAT_MS = 30_000;
const DEFAULT_SILENCE_WARN_SEC = 60;
const DEFAULT_SILENCE_STOP_SEC = 75;

export function startLiveSessionTimers(opts: {
  rt: LiveSessionRuntimeRefs;
  mode: Exclude<LiveSessionMode, "dictation">;
  onRemaining: (v: number | null) => void;
  onSilenceWarning: (v: number | null) => void;
  onAutoStop: (reason: "silence" | "quota") => void;
}): void {
  const { rt } = opts;
  rt.heartbeat = setInterval(() => {
    if (!rt.sessionId) return;
    void postLiveUsageAction(rt.sessionId, opts.mode, "heartbeat").then((u) => {
      if (u?.remainingSecondsToday !== undefined) opts.onRemaining(u.remainingSecondsToday);
      if (u?.shouldDisconnect) opts.onAutoStop("quota");
    });
  }, DEFAULT_HEARTBEAT_MS);
  rt.silence = setInterval(() => {
    if (rt.isSpeaking) {
      rt.lastActivity = Date.now();
      opts.onSilenceWarning(null);
      return;
    }
    const silentSec = Math.floor((Date.now() - rt.lastActivity) / 1000);
    if (silentSec >= DEFAULT_SILENCE_STOP_SEC) {
      opts.onAutoStop("silence");
    } else {
      opts.onSilenceWarning(
        silentSec >= DEFAULT_SILENCE_WARN_SEC ? DEFAULT_SILENCE_STOP_SEC - silentSec : null
      );
    }
  }, 1000);
}

export async function closeOpenedLiveResources(opened: {
  capture: Pcm16CaptureHandle | null;
  micStream: MediaStream | null;
  micMonitor?: StreamRmsMonitorHandle | null;
  remoteMonitor?: StreamRmsMonitorHandle | null;
  player: Pcm24kPlayer | null;
  conn: LiveConnectionLike | null;
}): Promise<void> {
  if (opened.micMonitor) await opened.micMonitor.stop().catch(() => undefined);
  if (opened.remoteMonitor) await opened.remoteMonitor.stop().catch(() => undefined);
  if (opened.capture) await opened.capture.stop().catch(() => undefined);
  stopMediaStreamTracks(opened.micStream);
  if (opened.player) await opened.player.close().catch(() => undefined);
  if (opened.conn) await opened.conn.cancel().catch(() => undefined);
}

export async function openLiveConnection(opts: {
  tok: LiveTokenResponseData;
  audioElement: HTMLAudioElement | null;
  isMuted: () => boolean;
  onSpeechActivity: () => void;
  onRemoteActivity?: () => void;
}): Promise<OpenedLiveConnection> {
  const ai = new GoogleGenAI({ apiKey: opts.tok.authToken, httpOptions: { apiVersion: "v1beta" } });
  const interactionId = opts.tok.interactionId ?? opts.tok.sessionId;
  let micStream: MediaStream | null = null;
  let micMonitor: StreamRmsMonitorHandle | null = null;
  let remoteMonitor: StreamRmsMonitorHandle | null = null;
  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    for (const t of micStream.getAudioTracks()) t.enabled = !opts.isMuted();
    const transport = new InteractionWebRTCTransport({
      mediaStream: micStream,
      audioElement: opts.audioElement,
    });
    const conn = (await ai.interactions.connect(interactionId, {
      api_version: "v1beta",
      transport,
    })) as unknown as LiveConnectionLike;
    micMonitor = startStreamRmsMonitor(micStream, {
      isMuted: opts.isMuted,
      threshold: 0.015,
      onActivity: opts.onSpeechActivity,
    });
    remoteMonitor = startRemoteAudioActivityMonitor({
      getStream: () =>
        (transport.remoteMediaStream as MediaStream | undefined) ??
        (opts.audioElement?.srcObject as MediaStream | null),
      audioElement: opts.audioElement,
      threshold: 0.008,
      onActivity: opts.onRemoteActivity ?? opts.onSpeechActivity,
    });
    return {
      conn,
      transportKind: "webrtc",
      micStream,
      micMonitor,
      remoteMonitor,
      capture: null,
      player: null,
    };
  } catch (err: unknown) {
    logger.warn("[liveSessionTransport] WebRTC failed, falling back to WebSocket:", err);
    if (micMonitor) await micMonitor.stop().catch(() => undefined);
    if (remoteMonitor) await remoteMonitor.stop().catch(() => undefined);
    stopMediaStreamTracks(micStream);
    const conn = (await ai.interactions.connect(interactionId, {
      api_version: "v1beta",
      transport: "websocket",
    })) as unknown as LiveConnectionLike;
    const player = createPcm24kPlayer();
    const capture = await startPcm16Capture({
      onPcmChunk: (base64Pcm) => {
        if (!opts.isMuted()) {
          void conn
            .send({ event_type: "input.audio.append", data: base64Pcm })
            .catch(() => undefined);
        }
      },
      onRms: (rms) => {
        if (rms > 0.015) opts.onSpeechActivity();
      },
    });
    return {
      conn,
      transportKind: "websocket",
      micStream: null,
      micMonitor: null,
      remoteMonitor: null,
      capture,
      player,
    };
  }
}
