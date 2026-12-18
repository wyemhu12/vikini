import { describe, it, expect, vi, afterEach } from "vitest";
import {
  CURATED_LIVE_VOICES,
  LiveTokenRequestSchema,
  LiveTranscriptRequestSchema,
  executeLiveToolCall,
  mergeSmartDictationText,
  parseLiveInteractionEvent,
  type LiveConnectionLike,
} from "./liveTypes";

describe("liveTypes", () => {
  it("validates LiveTokenRequestSchema and rejects unsupported voices or huge resumeSummary", () => {
    expect(CURATED_LIVE_VOICES).toHaveLength(12);
    expect(
      LiveTokenRequestSchema.safeParse({
        mode: "live_1",
        voiceName: "Kore",
        gemId: "11111111-1111-4111-8111-111111111111",
        personaId: null,
      }).success
    ).toBe(true);

    expect(
      LiveTokenRequestSchema.safeParse({
        mode: "live_1",
        voiceName: "CustomVoiceNotAllowed",
      }).success
    ).toBe(false);

    expect(
      LiveTokenRequestSchema.safeParse({
        mode: "live_1",
        resumeSummary: "a".repeat(2001),
      }).success
    ).toBe(false);
  });

  it("caps transcript payload to <= 200 turns", () => {
    const turns = Array.from({ length: 201 }, () => ({
      role: "user" as const,
      content: "hello",
    }));
    expect(
      LiveTranscriptRequestSchema.safeParse({
        conversationId: "11111111-1111-4111-8111-111111111111",
        sessionId: "22222222-2222-4222-8222-222222222222",
        model: "gemini-live-1",
        durationSec: 12,
        isByok: false,
        turns,
      }).success
    ).toBe(false);
  });

  it("replaces cumulative Smart Dictation text cleanly without doubling words", () => {
    const first = mergeSmartDictationText("Chào bạn", "xin chào");
    expect(first).toBe("Chào bạn xin chào");
    const updated = mergeSmartDictationText("Chào bạn", "Xin chào, tôi muốn hỏi.");
    expect(updated).toBe("Chào bạn Xin chào, tôi muốn hỏi.");
    expect(mergeSmartDictationText("", "  Hello world")).toBe("Hello world");
  });

  it("parses Live Interactions ServerEvent payloads (step.start/delta/stop & requires_reconnection)", () => {
    expect(
      parseLiveInteractionEvent({
        event_type: "step.start",
        index: 0,
        step: {
          type: "function_call",
          id: "fc-1",
          name: "search_project_knowledge",
          arguments: { query: "abc" },
        },
      })
    ).toEqual({
      kind: "step.start",
      index: 0,
      stepType: "function_call",
      callId: "fc-1",
      callName: "search_project_knowledge",
      callArgs: { query: "abc" },
    });

    expect(
      parseLiveInteractionEvent({
        event_type: "step.delta",
        index: 1,
        delta: { type: "text", text: "Hello" },
      })
    ).toEqual({
      kind: "step.delta",
      index: 1,
      deltaType: "text",
      text: "Hello",
    });

    expect(parseLiveInteractionEvent({ event_type: "interaction.requires_reconnection" })).toEqual({
      kind: "requires_reconnection",
    });
  });

  it("TC-REM-B01 (a): executeLiveToolCall sends typed function_result on success and network error", async () => {
    const send = vi.fn(async () => undefined);
    const conn: LiveConnectionLike = {
      send,
      receive: async function* () {},
      cancel: async () => undefined,
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ success: true, data: { results: [{ filename: "a.md" }] } }),
      }))
    );

    await executeLiveToolCall(conn, "s1", "c1", "call-ok", "search_project_knowledge", {
      query: "refund",
    });
    expect(send).toHaveBeenCalledWith({
      event_type: "function_result",
      call_id: "call-ok",
      name: "search_project_knowledge",
      result: { results: [{ filename: "a.md" }] },
      is_error: false,
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      })
    );
    await executeLiveToolCall(conn, "s1", "c1", "call-err", "search_project_knowledge", {
      query: "refund",
    });
    expect(send).toHaveBeenLastCalledWith({
      event_type: "function_result",
      call_id: "call-err",
      name: "search_project_knowledge",
      result: { error: "Network failure executing knowledge lookup" },
      is_error: true,
    });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});
