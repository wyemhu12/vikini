// /lib/features/live/liveEventParser.ts
// Normalizes Live Interactions API ServerEvent payloads across WebRTC DataChannel and WebSocket transports.

export type LiveStepKind = "user_input" | "model_output" | "function_call" | "other";

export type ParsedLiveInteractionEvent =
  | {
      kind: "step.start";
      index: number;
      stepType: LiveStepKind;
      callId?: string;
      callName?: string;
      callArgs?: Record<string, unknown>;
    }
  | {
      kind: "step.delta";
      index: number;
      deltaType: "text" | "audio" | "arguments" | "other";
      text?: string;
      audioBase64?: string;
      partialArgs?: string;
    }
  | { kind: "step.stop"; index: number }
  | { kind: "output.audio.start" }
  | { kind: "output.audio.append"; audioBase64: string }
  | { kind: "output.audio.stop" }
  | { kind: "output.interrupted" }
  | { kind: "output.transcript.start"; transcriptId: string; role: "user" | "assistant" }
  | { kind: "output.transcript.delta"; transcriptId: string; text: string; isInterim: boolean }
  | { kind: "output.transcript.stop"; transcriptId: string }
  | { kind: "media.active" }
  | { kind: "media.standby" }
  | { kind: "function_call"; callId: string; callName: string; callArgs: Record<string, unknown> }
  | { kind: "requires_reconnection" }
  | { kind: "completed" }
  | { kind: "cancelled" }
  | { kind: "error"; message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseStepStart(raw: Record<string, unknown>): ParsedLiveInteractionEvent | null {
  if (typeof raw.index !== "number" || !isRecord(raw.step)) return null;
  const rawType = typeof raw.step.type === "string" ? raw.step.type : "other";
  const stepType: LiveStepKind =
    rawType === "user_input" || rawType === "model_output" || rawType === "function_call"
      ? rawType
      : "other";
  return {
    kind: "step.start",
    index: raw.index,
    stepType,
    callId: typeof raw.step.id === "string" ? raw.step.id : undefined,
    callName: typeof raw.step.name === "string" ? raw.step.name : undefined,
    callArgs: isRecord(raw.step.arguments) ? raw.step.arguments : undefined,
  };
}

function parseStepDelta(raw: Record<string, unknown>): ParsedLiveInteractionEvent | null {
  if (typeof raw.index !== "number" || !isRecord(raw.delta)) return null;
  const dt = typeof raw.delta.type === "string" ? raw.delta.type : "other";
  if (dt === "text") {
    return {
      kind: "step.delta",
      index: raw.index,
      deltaType: "text",
      text: typeof raw.delta.text === "string" ? raw.delta.text : "",
    };
  }
  if (dt === "audio") {
    return {
      kind: "step.delta",
      index: raw.index,
      deltaType: "audio",
      audioBase64: typeof raw.delta.data === "string" ? raw.delta.data : "",
    };
  }
  if (dt === "arguments") {
    return {
      kind: "step.delta",
      index: raw.index,
      deltaType: "arguments",
      partialArgs:
        typeof raw.delta.arguments === "string"
          ? raw.delta.arguments
          : isRecord(raw.delta.arguments)
            ? JSON.stringify(raw.delta.arguments)
            : "",
    };
  }
  return { kind: "step.delta", index: raw.index, deltaType: "other" };
}

function parseTranscriptEvent(
  eventType: string,
  raw: Record<string, unknown>
): ParsedLiveInteractionEvent | null {
  const transcriptId = typeof raw.transcript_id === "string" ? raw.transcript_id : "";
  if (eventType === "output.transcript.start") {
    return {
      kind: "output.transcript.start",
      transcriptId,
      role: raw.source === "user" ? "user" : "assistant",
    };
  }
  if (eventType === "output.transcript.delta") {
    return {
      kind: "output.transcript.delta",
      transcriptId,
      text: typeof raw.text === "string" ? raw.text : "",
      isInterim: raw.transcription_type === "interim",
    };
  }
  return { kind: "output.transcript.stop", transcriptId };
}

/**
 * Normalizes incoming Live Interactions API ServerEvent payloads across WebRTC DataChannel
 * and WebSocket transports into typed events.
 */
export function parseLiveInteractionEvent(raw: unknown): ParsedLiveInteractionEvent | null {
  if (!isRecord(raw)) return null;
  const eventType = typeof raw.event_type === "string" ? raw.event_type : "";

  if (eventType === "step.start") return parseStepStart(raw);
  if (eventType === "step.delta") return parseStepDelta(raw);
  if (eventType === "step.stop" && typeof raw.index === "number") {
    return { kind: "step.stop", index: raw.index };
  }
  if (eventType === "output.audio.start") return { kind: "output.audio.start" };
  if (eventType === "output.audio.append") {
    return {
      kind: "output.audio.append",
      audioBase64: typeof raw.data === "string" ? raw.data : "",
    };
  }
  if (eventType === "output.audio.stop") return { kind: "output.audio.stop" };
  if (eventType === "output.interrupted") return { kind: "output.interrupted" };
  if (
    eventType === "output.transcript.start" ||
    eventType === "output.transcript.delta" ||
    eventType === "output.transcript.stop"
  ) {
    return parseTranscriptEvent(eventType, raw);
  }
  if (eventType === "media.active") return { kind: "media.active" };
  if (eventType === "media.standby") return { kind: "media.standby" };
  if (eventType === "function_call") {
    const callId = typeof raw.call_id === "string" ? raw.call_id : "";
    const callName = typeof raw.name === "string" ? raw.name : "";
    if (!callId || !callName) return null;
    return {
      kind: "function_call",
      callId,
      callName,
      callArgs: isRecord(raw.arguments) ? raw.arguments : {},
    };
  }
  if (eventType === "interaction.requires_reconnection") return { kind: "requires_reconnection" };
  if (eventType === "interaction.completed") return { kind: "completed" };
  if (eventType === "interaction.cancelled") return { kind: "cancelled" };
  if (eventType === "error") {
    const errObj = isRecord(raw.error) ? raw.error : null;
    const msg =
      (errObj && typeof errObj.message === "string" && errObj.message) ||
      (typeof raw.message === "string" && raw.message) ||
      "Live interaction error";
    return { kind: "error", message: msg };
  }
  return null;
}
