import { describe, it, expect, vi, afterEach } from "vitest";
import { pumpLiveEvents } from "./liveEventPump";
import type { LiveConnectionLike } from "./liveTypes";

function makeConn(events: unknown[], sendMock = vi.fn(async () => undefined)): LiveConnectionLike {
  return {
    send: sendMock,
    cancel: vi.fn(async () => undefined),
    async *receive() {
      for (const ev of events) {
        yield ev;
      }
    },
  };
}

describe("pumpLiveEvents", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("handles output.audio.*, output.interrupted, media.active, and media.standby events", async () => {
    const onActivity = vi.fn();
    const onSpeaking = vi.fn();
    const enqueueBase64 = vi.fn();
    const flush = vi.fn();

    const conn = makeConn([
      { event_type: "output.audio.start" },
      { event_type: "output.audio.append", data: "AQID" },
      { event_type: "media.active" },
      { event_type: "output.interrupted" },
      { event_type: "output.audio.stop" },
      { event_type: "media.standby" },
    ]);

    const outcome = await pumpLiveEvents({
      conn,
      sessionId: "s-audio",
      conversationId: null,
      player: { enqueueBase64, flush, close: async () => undefined },
      onActivity,
      onSpeaking,
      onError: vi.fn(),
    });

    expect(outcome).toBe("eof");
    expect(enqueueBase64).toHaveBeenCalledWith("AQID");
    expect(flush).toHaveBeenCalledTimes(1);
    expect(onActivity).toHaveBeenCalledTimes(5);
    expect(onSpeaking.mock.calls).toEqual([[true], [true], [false], [false], [false]]);
  });

  it("replaces interim/committed transcript segments cleanly and handles user barge-in", async () => {
    const onTurnText = vi.fn();
    const onSpeaking = vi.fn();
    const flush = vi.fn();

    const conn = makeConn([
      { event_type: "output.transcript.start", transcript_id: "tr_m", source: "model" },
      {
        event_type: "output.transcript.delta",
        transcript_id: "tr_m",
        text: "Ngày",
        transcription_type: "interim",
      },
      {
        event_type: "output.transcript.delta",
        transcript_id: "tr_m",
        text: "Ngày xưa ",
        transcription_type: "final",
      },
      {
        event_type: "output.transcript.delta",
        transcript_id: "tr_m",
        text: "có một",
        transcription_type: "interim",
      },
      { event_type: "output.transcript.start", transcript_id: "tr_u", source: "user" },
      {
        event_type: "output.transcript.delta",
        transcript_id: "tr_u",
        text: "Dừng lại",
        transcription_type: "final",
      },
      { event_type: "output.transcript.stop", transcript_id: "tr_m" },
    ]);

    await pumpLiveEvents({
      conn,
      sessionId: "s-tr",
      conversationId: null,
      player: { enqueueBase64: vi.fn(), flush, close: async () => undefined },
      onActivity: vi.fn(),
      onTurnText,
      onSpeaking,
      onError: vi.fn(),
    });

    expect(onTurnText.mock.calls).toEqual([
      ["s-tr:tr:tr_m", "assistant", "Ngày", "replace"],
      ["s-tr:tr:tr_m", "assistant", "Ngày xưa ", "replace"],
      ["s-tr:tr:tr_m", "assistant", "Ngày xưa có một", "replace"],
      ["s-tr:tr:tr_u", "user", "Dừng lại", "replace"],
    ]);
    expect(flush).toHaveBeenCalledTimes(1);
    expect(onSpeaking).toHaveBeenCalledWith(true);
    expect(onSpeaking).toHaveBeenCalledWith(false);
  });

  it("executes top-level function_call events and resets activity on model_output step.stop", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: { results: [] } }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const sendMock = vi.fn(async () => undefined);
    const onActivity = vi.fn();

    const conn = makeConn(
      [
        { event_type: "step.start", index: 0, step: { type: "model_output" } },
        { event_type: "step.stop", index: 0 },
        {
          event_type: "function_call",
          call_id: "fc-top",
          name: "search_project_knowledge",
          arguments: { query: "magic", limit: 1 },
        },
      ],
      sendMock
    );

    await pumpLiveEvents({
      conn,
      sessionId: "s-fc",
      conversationId: "c-1",
      player: null,
      onActivity,
      onSpeaking: vi.fn(),
      onError: vi.fn(),
    });

    // Wait microtasks for async executeLiveToolCall
    await Promise.resolve();
    await Promise.resolve();

    expect(onActivity).toHaveBeenCalledTimes(3);
    expect(sendMock).toHaveBeenCalledWith(
      expect.objectContaining({
        event_type: "function_result",
        call_id: "fc-top",
        name: "search_project_knowledge",
        is_error: false,
      })
    );
  });
});
