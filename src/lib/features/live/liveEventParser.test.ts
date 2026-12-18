import { describe, it, expect } from "vitest";
import { parseLiveInteractionEvent } from "./liveEventParser";

describe("parseLiveInteractionEvent", () => {
  it("parses output.audio.*, output.interrupted, media.*, and top-level function_call events", () => {
    expect(parseLiveInteractionEvent({ event_type: "output.audio.start" })).toEqual({
      kind: "output.audio.start",
    });
    expect(parseLiveInteractionEvent({ event_type: "output.audio.append", data: "AQID" })).toEqual({
      kind: "output.audio.append",
      audioBase64: "AQID",
    });
    expect(parseLiveInteractionEvent({ event_type: "output.audio.stop" })).toEqual({
      kind: "output.audio.stop",
    });
    expect(parseLiveInteractionEvent({ event_type: "output.interrupted" })).toEqual({
      kind: "output.interrupted",
    });
    expect(parseLiveInteractionEvent({ event_type: "media.active" })).toEqual({
      kind: "media.active",
    });
    expect(parseLiveInteractionEvent({ event_type: "media.standby" })).toEqual({
      kind: "media.standby",
    });
    expect(
      parseLiveInteractionEvent({
        event_type: "function_call",
        call_id: "fc-9",
        name: "search_project_knowledge",
        arguments: { query: "lore", limit: 2 },
      })
    ).toEqual({
      kind: "function_call",
      callId: "fc-9",
      callName: "search_project_knowledge",
      callArgs: { query: "lore", limit: 2 },
    });
  });

  it("parses output.transcript.{start,delta,stop} for both user and model sources", () => {
    expect(
      parseLiveInteractionEvent({
        event_type: "output.transcript.start",
        transcript_id: "tr_0",
        source: "user",
      })
    ).toEqual({
      kind: "output.transcript.start",
      transcriptId: "tr_0",
      role: "user",
    });
    expect(
      parseLiveInteractionEvent({
        event_type: "output.transcript.start",
        transcript_id: "tr_1",
        source: "model",
      })
    ).toEqual({
      kind: "output.transcript.start",
      transcriptId: "tr_1",
      role: "assistant",
    });
    expect(
      parseLiveInteractionEvent({
        event_type: "output.transcript.delta",
        transcript_id: "tr_0",
        text: "xin chào",
        transcription_type: "interim",
      })
    ).toEqual({
      kind: "output.transcript.delta",
      transcriptId: "tr_0",
      text: "xin chào",
      isInterim: true,
    });
    expect(
      parseLiveInteractionEvent({
        event_type: "output.transcript.delta",
        transcript_id: "tr_1",
        text: "Ngày xưa...",
        transcription_type: "final",
      })
    ).toEqual({
      kind: "output.transcript.delta",
      transcriptId: "tr_1",
      text: "Ngày xưa...",
      isInterim: false,
    });
    expect(
      parseLiveInteractionEvent({
        event_type: "output.transcript.stop",
        transcript_id: "tr_1",
      })
    ).toEqual({
      kind: "output.transcript.stop",
      transcriptId: "tr_1",
    });
  });

  it("preserves step.*, lifecycle, and error events and rejects malformed/unknown payloads", () => {
    expect(
      parseLiveInteractionEvent({
        event_type: "step.start",
        index: 0,
        step: { type: "model_output" },
      })
    ).toEqual({
      kind: "step.start",
      index: 0,
      stepType: "model_output",
      callId: undefined,
      callName: undefined,
      callArgs: undefined,
    });
    expect(
      parseLiveInteractionEvent({
        event_type: "step.delta",
        index: 0,
        delta: { type: "audio", data: "AAAA" },
      })
    ).toEqual({
      kind: "step.delta",
      index: 0,
      deltaType: "audio",
      audioBase64: "AAAA",
    });
    expect(parseLiveInteractionEvent({ event_type: "step.stop", index: 0 })).toEqual({
      kind: "step.stop",
      index: 0,
    });
    expect(parseLiveInteractionEvent({ event_type: "interaction.requires_reconnection" })).toEqual({
      kind: "requires_reconnection",
    });
    expect(parseLiveInteractionEvent({ event_type: "interaction.completed" })).toEqual({
      kind: "completed",
    });
    expect(parseLiveInteractionEvent({ event_type: "interaction.cancelled" })).toEqual({
      kind: "cancelled",
    });
    expect(parseLiveInteractionEvent({ event_type: "error", error: { message: "boom" } })).toEqual({
      kind: "error",
      message: "boom",
    });
    expect(
      parseLiveInteractionEvent({ event_type: "function_call", call_id: "only-id" })
    ).toBeNull();
    expect(parseLiveInteractionEvent({ event_type: "unknown.event" })).toBeNull();
    expect(parseLiveInteractionEvent(null)).toBeNull();
    expect(parseLiveInteractionEvent("raw")).toBeNull();
  });
});
