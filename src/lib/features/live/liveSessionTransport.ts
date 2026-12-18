// /lib/features/live/liveSessionTransport.ts
// Pure non-React Live Interactions types, token fetcher, transport opener (WebRTC primary + WS fallback), and event pump.

import { GoogleGenAI, InteractionWebRTCTransport } from "@google/genai";
import {
  acquireLiveTokenResult,
  createPcm24kPlayer,
  startPcm16Capture,
  startVideoFrameLoop,
  stopMediaStreamTracks,
  type Pcm16CaptureHandle,
  type Pcm24kPlayer,
  type VideoFrameLoopHandle,
} from "@/lib/features/voice/audioPcmCapture";
import { logger } from "@/lib/utils/logger";

export { acquireLiveTokenResult };
import {
  buildLiveResumeSummary,
  executeLiveToolCall,
  parseLiveInteractionEvent,
  postLiveUsageAction,
  type LiveConnectionLike,
  type LiveContextType,
  type LiveSessionMode,
  type LiveTokenResponseData,
  type LiveTranscriptTurn,
  type WorkshopLiveContextInput,
} from "./liveTypes";

export type VikiniLiveStatus = "idle" | "connecting" | "connected" | "reconnecting" | "error";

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

export type LivePumpOutcome = "requires_reconnection" | "completed" | "cancelled" | "eof";

export interface OpenedLiveConnection {
  conn: LiveConnectionLike;
  transportKind: "webrtc" | "websocket";
  micStream: MediaStream | null;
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
  videoLoop: VideoFrameLoopHandle | null;
  capture: Pcm16CaptureHandle | null;
  player: Pcm24kPlayer | null;
  heartbeat: ReturnType<typeof setInterval> | null;
  silence: ReturnType<typeof setInterval> | null;
  lastActivity: number;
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
    videoLoop: null,
    capture: null,
    player: null,
    heartbeat: null,
    silence: null,
    lastActivity: Date.now(),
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
  refs.videoLoop?.stop();
  refs.videoLoop = null;
  const { capture, micStream, player, audioElement, conn } = refs;
  refs.capture = null;
  refs.micStream = null;
  refs.player = null;
  refs.conn = null;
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
const DEFAULT_MAX_RECONNECTS = 3;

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

export function runLivePumpWatcher(opts: {
  rt: LiveSessionRuntimeRefs;
  opened: OpenedLiveConnection;
  tok: LiveTokenResponseData;
  params: StartVikiniLiveParams;
  myGen: number;
  onActivity: () => void;
  onTurnDelta: (stepKey: string, role: "user" | "assistant", text: string) => void;
  onSpeaking: (v: boolean) => void;
  onError: (msg: string) => void;
  onReconnect: (nextParams: StartVikiniLiveParams) => Promise<void>;
  onClosed: () => Promise<void>;
  onPumpError: (msg: string) => Promise<void>;
}): void {
  const { rt, opened, myGen } = opts;
  void pumpLiveEvents({
    conn: opened.conn,
    sessionId: opts.tok.sessionId,
    conversationId: opts.params.conversationId,
    player: opened.player,
    onActivity: opts.onActivity,
    onTurnDelta: opts.onTurnDelta,
    onSpeaking: opts.onSpeaking,
    onError: opts.onError,
  })
    .then(async (outcome) => {
      if (rt.unmounted || rt.connectionGen !== myGen || rt.conn !== opened.conn) return;
      if (outcome === "requires_reconnection") {
        if (rt.reconnectAttempts >= DEFAULT_MAX_RECONNECTS) {
          await opts.onPumpError("Live session reconnection limit reached");
          return;
        }
        rt.reconnectAttempts += 1;
        await opts.onReconnect({
          ...opts.params,
          forceTakeover: true,
          resumeSummary: buildLiveResumeSummary(rt.turns),
        });
        return;
      }
      await opts.onClosed();
    })
    .catch(async (err: unknown) => {
      if (rt.unmounted || rt.connectionGen !== myGen || rt.conn !== opened.conn) return;
      await opts.onPumpError(err instanceof Error ? err.message : "Live stream error");
    });
}

export async function closeOpenedLiveResources(opened: {
  capture: Pcm16CaptureHandle | null;
  micStream: MediaStream | null;
  player: Pcm24kPlayer | null;
  conn: LiveConnectionLike | null;
}): Promise<void> {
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
}): Promise<OpenedLiveConnection> {
  const ai = new GoogleGenAI({ apiKey: opts.tok.authToken, httpOptions: { apiVersion: "v1beta" } });
  const interactionId = opts.tok.interactionId ?? opts.tok.sessionId;
  let micStream: MediaStream | null = null;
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
    return { conn, transportKind: "webrtc", micStream, capture: null, player: null };
  } catch (err: unknown) {
    logger.warn("[liveSessionTransport] WebRTC failed, falling back to WebSocket:", err);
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
    return { conn, transportKind: "websocket", micStream: null, capture, player };
  }
}

export async function pumpLiveEvents(opts: {
  conn: LiveConnectionLike;
  sessionId: string;
  conversationId: string | null | undefined;
  player: Pcm24kPlayer | null;
  onActivity: () => void;
  onTurnDelta: (stepKey: string, role: "user" | "assistant", text: string) => void;
  onSpeaking: (v: boolean) => void;
  onError: (msg: string) => void;
}): Promise<LivePumpOutcome> {
  const stepMeta = new Map<
    number,
    {
      role: "user" | "assistant";
      kind: string;
      callId?: string;
      callName?: string;
      argsText: string;
    }
  >();
  for await (const rawEvent of opts.conn.receive()) {
    const ev = parseLiveInteractionEvent(rawEvent);
    if (!ev) continue;
    if (ev.kind === "step.start") {
      opts.onActivity();
      stepMeta.set(ev.index, {
        role: ev.stepType === "user_input" ? "user" : "assistant",
        kind: ev.stepType,
        callId: ev.callId,
        callName: ev.callName,
        argsText: ev.callArgs ? JSON.stringify(ev.callArgs) : "",
      });
      if (ev.stepType === "user_input") {
        opts.player?.flush();
        opts.onSpeaking(false);
      } else if (ev.stepType === "model_output") {
        opts.onSpeaking(true);
      }
    } else if (ev.kind === "step.delta") {
      opts.onActivity();
      const meta = stepMeta.get(ev.index);
      if (ev.deltaType === "text" && ev.text) {
        opts.onTurnDelta(`${opts.sessionId}:${ev.index}`, meta?.role ?? "assistant", ev.text);
      } else if (ev.deltaType === "audio" && ev.audioBase64) {
        opts.player?.enqueueBase64(ev.audioBase64);
      } else if (ev.deltaType === "arguments" && ev.partialArgs && meta) {
        meta.argsText += ev.partialArgs;
      }
    } else if (ev.kind === "step.stop") {
      const meta = stepMeta.get(ev.index);
      if (meta?.kind === "model_output") opts.onSpeaking(false);
      if (meta?.kind === "function_call" && meta.callId && meta.callName) {
        let parsedArgs: Record<string, unknown> = {};
        try {
          parsedArgs = meta.argsText ? (JSON.parse(meta.argsText) as Record<string, unknown>) : {};
        } catch {
          parsedArgs = {};
        }
        void executeLiveToolCall(
          opts.conn,
          opts.sessionId,
          opts.conversationId,
          meta.callId,
          meta.callName,
          parsedArgs
        );
      }
    } else if (ev.kind === "requires_reconnection") return "requires_reconnection";
    else if (ev.kind === "completed") return "completed";
    else if (ev.kind === "cancelled") return "cancelled";
    else if (ev.kind === "error") opts.onError(ev.message);
  }
  return "eof";
}
