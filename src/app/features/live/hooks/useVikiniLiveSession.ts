// /app/features/live/hooks/useVikiniLiveSession.ts
// Client controller for Vikini Live 1 & Live Duplex 1 (WebRTC primary + WS fallback, 24kHz PCM, RAG tools, 75s silence cutoff).
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  acquireLiveTokenResult,
  closeOpenedLiveResources,
  createLiveSessionRuntimeRefs,
  disposeLiveSessionHandles,
  openLiveConnection,
  runLivePumpWatcher,
  startLiveSessionTimers,
  toggleLiveVideoSessionLoop,
  type LiveAutoDisconnectSnapshot,
  type LiveCaptionTurn,
  type LiveSessionRuntimeRefs,
  type LiveTurnUpdateMode,
  type StartVikiniLiveParams,
  type VikiniLiveStatus,
} from "@/lib/features/live/liveSessionTransport";
import { buildLiveResumeSummary, postLiveUsageAction } from "@/lib/features/live/liveTypes";
import {
  INITIAL_LIVE_UI_STATE,
  type LiveSessionUiState,
} from "@/lib/features/voice/audioPcmCapture";

export type {
  LiveAutoDisconnectSnapshot,
  LiveCaptionTurn,
  StartVikiniLiveParams,
  VikiniLiveStatus,
};

export interface UseVikiniLiveSessionOptions {
  onAutoDisconnect?: (snapshot: LiveAutoDisconnectSnapshot) => void;
}

export function useVikiniLiveSession(options?: UseVikiniLiveSessionOptions) {
  const [ui, setUi] = useState<LiveSessionUiState>(INITIAL_LIVE_UI_STATE);
  const [turns, setTurns] = useState<LiveCaptionTurn[]>([]);

  const patchUi = useCallback((patch: Partial<LiveSessionUiState>) => {
    setUi((prev) => ({ ...prev, ...patch }));
  }, []);

  const audioElementRef = useRef<HTMLAudioElement | null>(null);
  const rRef = useRef<LiveSessionRuntimeRefs | null>(null);
  const getRt = useCallback(() => {
    rRef.current ??= createLiveSessionRuntimeRefs();
    return rRef.current;
  }, []);
  const onAutoDisconnectRef = useRef(options?.onAutoDisconnect);

  useEffect(() => {
    onAutoDisconnectRef.current = options?.onAutoDisconnect;
  }, [options?.onAutoDisconnect]);

  const teardownMediaAndConnection = useCallback(
    async (opts: {
      sendFinalize: boolean;
      preserveTranscript?: boolean;
      keepErrorStatus?: boolean;
    }): Promise<number> => {
      const rt = getRt();
      const myTeardownGen = ++rt.connectionGen;
      if (rt.cleaningUp) return myTeardownGen;
      rt.cleaningUp = true;
      rt.audioElement = audioElementRef.current;
      await disposeLiveSessionHandles(rt);

      const sid = rt.sessionId;
      if (opts.sendFinalize && sid) {
        rt.sessionId = null;
        await postLiveUsageAction(sid, rt.activeParams?.mode ?? "live_1", "finalize", true);
      }
      if (!rt.unmounted) {
        rt.videoSource = "none";
        rt.isSpeaking = false;
        patchUi({
          isSpeaking: false,
          silenceWarningSeconds: null,
          videoSource: "none",
          ...(opts.preserveTranscript
            ? {}
            : {
                ...(opts.keepErrorStatus ? {} : { status: "idle" }),
                transportKind: null,
                sessionId: null,
              }),
        });
      }
      rt.cleaningUp = false;
      return myTeardownGen;
    },
    [getRt, patchUi]
  );

  const triggerAutoDisconnect = useCallback(
    async (reason: LiveAutoDisconnectSnapshot["reason"]) => {
      const rt = getRt();
      const sid = rt.sessionId;
      const mode = rt.activeParams?.mode ?? "live_1";
      const snapshot: LiveAutoDisconnectSnapshot | null = sid
        ? { sessionId: sid, mode, isByok: rt.isByok, turns: [...rt.turns], reason }
        : null;
      await teardownMediaAndConnection({
        sendFinalize: true,
        preserveTranscript: reason === "error",
        keepErrorStatus: reason === "error",
      });
      if (snapshot && !rt.unmounted) onAutoDisconnectRef.current?.(snapshot);
    },
    [getRt, teardownMediaAndConnection]
  );

  const disconnect = useCallback(async () => {
    await teardownMediaAndConnection({ sendFinalize: true, preserveTranscript: false });
  }, [teardownMediaAndConnection]);

  const upsertTurnText = useCallback(
    (stepKey: string, role: "user" | "assistant", text: string, mode: LiveTurnUpdateMode) => {
      if (!text) return;
      setTurns((prev) => {
        const idx = prev.findIndex((t) => t.id === stepKey);
        const next =
          idx >= 0
            ? prev.map((t, i) =>
                i === idx ? { ...t, content: mode === "replace" ? text : t.content + text } : t
              )
            : [...prev, { id: stepKey, role, content: text, timestampMs: Date.now() }];
        getRt().turns = next;
        return next;
      });
    },
    [getRt]
  );

  const startSessionInternal = useCallback(
    async (params: StartVikiniLiveParams, preserveTurns: boolean): Promise<boolean> => {
      const rt = getRt();
      const myGen = ++rt.connectionGen;
      if (!preserveTurns) rt.reconnectAttempts = 0;
      rt.activeParams = params;
      patchUi({
        conflictPending: false,
        errorMessage: null,
        silenceWarningSeconds: null,
        status: preserveTurns ? "reconnecting" : "connecting",
      });
      if (!preserveTurns) {
        rt.turns = [];
        setTurns([]);
      }

      const tokenRes = await acquireLiveTokenResult(params);
      if (rt.unmounted || rt.connectionGen !== myGen) {
        const sid = tokenRes.kind === "ok" ? tokenRes.tok.sessionId : tokenRes.sessionId;
        if (sid) void postLiveUsageAction(sid, params.mode, "finalize", true);
        return false;
      }
      if (tokenRes.kind === "conflict") {
        patchUi({ conflictPending: true, status: "idle" });
        return false;
      }
      if (tokenRes.kind === "error") {
        patchUi({ errorMessage: tokenRes.message, status: "error" });
        return false;
      }

      const { tok } = tokenRes;
      rt.sessionId = tok.sessionId;
      rt.isByok = tok.isByok;
      patchUi({
        sessionId: tok.sessionId,
        isByok: tok.isByok,
        remainingSecondsToday: tok.remainingSecondsToday,
      });

      const markActive = () => {
        rt.lastActivity = Date.now();
        patchUi({ silenceWarningSeconds: null });
      };
      let opened: Awaited<ReturnType<typeof openLiveConnection>>;
      try {
        opened = await openLiveConnection({
          tok,
          audioElement: audioElementRef.current,
          isMuted: () => rt.muted,
          onSpeechActivity: markActive,
          onRemoteActivity: markActive,
        });
      } catch (err: unknown) {
        if (!rt.unmounted && rt.connectionGen === myGen) {
          patchUi({
            errorMessage: err instanceof Error ? err.message : "Failed to open Live connection",
            status: "error",
          });
          await teardownMediaAndConnection({
            sendFinalize: true,
            preserveTranscript: true,
            keepErrorStatus: true,
          });
        } else {
          if (rt.sessionId === tok.sessionId) rt.sessionId = null;
          void postLiveUsageAction(tok.sessionId, params.mode, "finalize", true);
        }
        return false;
      }

      if (rt.unmounted || rt.connectionGen !== myGen) {
        await closeOpenedLiveResources(opened);
        if (rt.sessionId === tok.sessionId) rt.sessionId = null;
        void postLiveUsageAction(tok.sessionId, params.mode, "finalize", true);
        return false;
      }

      rt.conn = opened.conn;
      rt.micStream = opened.micStream;
      rt.micMonitor = opened.micMonitor;
      rt.remoteMonitor = opened.remoteMonitor;
      rt.capture = opened.capture;
      rt.player = opened.player;
      markActive();
      patchUi({ transportKind: opened.transportKind, status: "connected" });

      startLiveSessionTimers({
        rt,
        mode: params.mode,
        onRemaining: (v) => patchUi({ remainingSecondsToday: v }),
        onSilenceWarning: (v) => patchUi({ silenceWarningSeconds: v }),
        onAutoStop: (reason) => void triggerAutoDisconnect(reason),
      });

      runLivePumpWatcher({
        rt,
        opened,
        tok,
        params,
        myGen,
        onActivity: markActive,
        onTurnText: upsertTurnText,
        onSpeaking: (v) => {
          rt.isSpeaking = v;
          rt.lastActivity = Date.now();
          patchUi({ isSpeaking: v, silenceWarningSeconds: null });
        },
        onError: (msg) => patchUi({ errorMessage: msg }),
        onReconnect: async (nextParams) => {
          await teardownMediaAndConnection({ sendFinalize: true, preserveTranscript: true });
          await startSessionInternal(nextParams, true);
        },
        onClosed: () => triggerAutoDisconnect("server_closed"),
        onPumpError: async (msg) => {
          patchUi({ errorMessage: msg, status: "error" });
          await triggerAutoDisconnect("error");
        },
      });
      return true;
    },
    [upsertTurnText, getRt, patchUi, teardownMediaAndConnection, triggerAutoDisconnect]
  );

  const restartSession = useCallback(
    async (params: StartVikiniLiveParams, preserveTranscript: boolean): Promise<boolean> => {
      const rt = getRt();
      const teardownGen = await teardownMediaAndConnection({
        sendFinalize: true,
        preserveTranscript,
      });
      if (rt.unmounted || rt.connectionGen !== teardownGen) return false;
      return startSessionInternal(params, preserveTranscript);
    },
    [getRt, startSessionInternal, teardownMediaAndConnection]
  );

  const connect = useCallback(
    (params: StartVikiniLiveParams) => restartSession(params, false),
    [restartSession]
  );

  const switchContext = useCallback(
    async (patch: Partial<StartVikiniLiveParams>): Promise<boolean> => {
      const rt = getRt();
      if (!rt.activeParams) return false;
      return restartSession(
        {
          ...rt.activeParams,
          ...patch,
          forceTakeover: true,
          resumeSummary: buildLiveResumeSummary(rt.turns),
        },
        true
      );
    },
    [getRt, restartSession]
  );

  const toggleMute = useCallback(() => {
    const rt = getRt();
    const next = !rt.muted;
    rt.muted = next;
    patchUi({ isMuted: next });
    for (const t of rt.micStream?.getAudioTracks() ?? []) t.enabled = !next;
  }, [getRt, patchUi]);

  const toggleVideoSource = useCallback(
    async (target: "camera" | "screen") => {
      await toggleLiveVideoSessionLoop({
        rt: getRt(),
        target,
        onSourceChange: (src) => patchUi({ videoSource: src }),
      });
    },
    [getRt, patchUi]
  );

  useEffect(() => {
    const rt = getRt();
    rt.unmounted = false;
    const onPageHide = () => {
      if (rt.sessionId) {
        void postLiveUsageAction(rt.sessionId, rt.activeParams?.mode ?? "live_1", "finalize", true);
      }
    };
    window.addEventListener("pagehide", onPageHide);
    return () => {
      rt.unmounted = true;
      window.removeEventListener("pagehide", onPageHide);
      void teardownMediaAndConnection({ sendFinalize: true, preserveTranscript: false });
    };
  }, [getRt, teardownMediaAndConnection]);

  return {
    ...ui,
    turns,
    audioElementRef,
    connect,
    disconnect,
    switchContext,
    toggleMute,
    toggleVideoSource,
  };
}
