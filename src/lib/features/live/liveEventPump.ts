// /lib/features/live/liveEventPump.ts
// Consumes normalized Live Interactions ServerEvents (step.*, output.audio.*, output.transcript.*, media.*, function_call).

import type { Pcm24kPlayer } from "@/lib/features/voice/audioPcmCapture";
import {
  buildLiveResumeSummary,
  executeLiveToolCall,
  parseLiveInteractionEvent,
  type LiveConnectionLike,
  type LiveTokenResponseData,
  type LiveTranscriptTurn,
} from "./liveTypes";

export type LivePumpOutcome = "requires_reconnection" | "completed" | "cancelled" | "eof";

export type LiveTurnUpdateMode = "append" | "replace";

export interface LivePumpWatcherRuntime {
  unmounted: boolean;
  connectionGen: number;
  conn: LiveConnectionLike | null;
  reconnectAttempts: number;
  turns: LiveTranscriptTurn[];
}

export interface PumpLiveEventsOptions {
  conn: LiveConnectionLike;
  sessionId: string;
  conversationId: string | null | undefined;
  player: Pcm24kPlayer | null;
  onActivity: () => void;
  onTurnText?: (
    stepKey: string,
    role: "user" | "assistant",
    text: string,
    mode: LiveTurnUpdateMode
  ) => void;
  /** Back-compat alias when callers only handle incremental append deltas. */
  onTurnDelta?: (stepKey: string, role: "user" | "assistant", text: string) => void;
  onSpeaking: (v: boolean) => void;
  onError: (msg: string) => void;
}

interface StepMeta {
  role: "user" | "assistant";
  kind: string;
  callId?: string;
  callName?: string;
  argsText: string;
}

interface TranscriptMeta {
  role: "user" | "assistant";
  committed: string;
}

const DEFAULT_MAX_RECONNECTS = 3;

function emitTurn(
  opts: PumpLiveEventsOptions,
  key: string,
  role: "user" | "assistant",
  text: string,
  mode: LiveTurnUpdateMode
): void {
  if (opts.onTurnText) opts.onTurnText(key, role, text, mode);
  else opts.onTurnDelta?.(key, role, text);
}

export async function pumpLiveEvents(opts: PumpLiveEventsOptions): Promise<LivePumpOutcome> {
  const stepMeta = new Map<number, StepMeta>();
  const transcriptMeta = new Map<string, TranscriptMeta>();
  let activeAudioOutput = false;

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
        activeAudioOutput = false;
        opts.player?.flush();
        opts.onSpeaking(false);
      } else if (ev.stepType === "model_output") {
        opts.onSpeaking(true);
      }
    } else if (ev.kind === "step.delta") {
      opts.onActivity();
      const meta = stepMeta.get(ev.index);
      if (ev.deltaType === "text" && ev.text) {
        emitTurn(
          opts,
          `${opts.sessionId}:${ev.index}`,
          meta?.role ?? "assistant",
          ev.text,
          "append"
        );
      } else if (ev.deltaType === "audio" && ev.audioBase64) {
        opts.player?.enqueueBase64(ev.audioBase64);
      } else if (ev.deltaType === "arguments" && ev.partialArgs && meta) {
        meta.argsText += ev.partialArgs;
      }
    } else if (ev.kind === "step.stop") {
      const meta = stepMeta.get(ev.index);
      if (meta?.kind === "model_output") {
        opts.onActivity();
        opts.onSpeaking(false);
      }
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
    } else if (ev.kind === "output.audio.start") {
      activeAudioOutput = true;
      opts.onActivity();
      opts.onSpeaking(true);
    } else if (ev.kind === "output.audio.append") {
      opts.onActivity();
      opts.onSpeaking(true);
      if (ev.audioBase64) opts.player?.enqueueBase64(ev.audioBase64);
    } else if (ev.kind === "output.audio.stop") {
      activeAudioOutput = false;
      opts.onActivity();
      opts.onSpeaking(false);
    } else if (ev.kind === "output.interrupted") {
      activeAudioOutput = false;
      opts.player?.flush();
      opts.onSpeaking(false);
      opts.onActivity();
    } else if (ev.kind === "output.transcript.start") {
      opts.onActivity();
      transcriptMeta.set(ev.transcriptId, { role: ev.role, committed: "" });
      if (ev.role === "user") {
        activeAudioOutput = false;
        opts.player?.flush();
        opts.onSpeaking(false);
      } else {
        opts.onSpeaking(true);
      }
    } else if (ev.kind === "output.transcript.delta") {
      opts.onActivity();
      const meta = transcriptMeta.get(ev.transcriptId) ?? { role: "assistant", committed: "" };
      if (!transcriptMeta.has(ev.transcriptId)) transcriptMeta.set(ev.transcriptId, meta);
      const nextText = ev.isInterim ? `${meta.committed}${ev.text}` : (meta.committed += ev.text);
      if (nextText) {
        emitTurn(opts, `${opts.sessionId}:tr:${ev.transcriptId}`, meta.role, nextText, "replace");
      }
    } else if (ev.kind === "output.transcript.stop") {
      opts.onActivity();
      const meta = transcriptMeta.get(ev.transcriptId);
      if (meta?.role === "assistant" && !activeAudioOutput) opts.onSpeaking(false);
    } else if (ev.kind === "media.active") {
      opts.onActivity();
    } else if (ev.kind === "media.standby") {
      activeAudioOutput = false;
      opts.onSpeaking(false);
    } else if (ev.kind === "function_call") {
      opts.onActivity();
      void executeLiveToolCall(
        opts.conn,
        opts.sessionId,
        opts.conversationId,
        ev.callId,
        ev.callName,
        ev.callArgs
      );
    } else if (ev.kind === "requires_reconnection") return "requires_reconnection";
    else if (ev.kind === "completed") return "completed";
    else if (ev.kind === "cancelled") return "cancelled";
    else if (ev.kind === "error") opts.onError(ev.message);
  }
  return "eof";
}

export function runLivePumpWatcher<
  TParams extends {
    conversationId?: string | null;
    forceTakeover?: boolean;
    resumeSummary?: string;
  },
>(opts: {
  rt: LivePumpWatcherRuntime;
  opened: { conn: LiveConnectionLike; player: Pcm24kPlayer | null };
  tok: LiveTokenResponseData;
  params: TParams;
  myGen: number;
  onActivity: () => void;
  onTurnText: (
    stepKey: string,
    role: "user" | "assistant",
    text: string,
    mode: LiveTurnUpdateMode
  ) => void;
  onSpeaking: (v: boolean) => void;
  onError: (msg: string) => void;
  onReconnect: (nextParams: TParams) => Promise<void>;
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
    onTurnText: opts.onTurnText,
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
