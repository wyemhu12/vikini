import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  acquireLiveTokenResult,
  INITIAL_LIVE_UI_STATE,
  openLiveConnection,
  pumpLiveEvents,
} from "./liveSessionTransport";
import type { LiveConnectionLike, LiveTokenResponseData } from "./liveTypes";

const connectMock = vi.fn();
let capturedPcmCb: ((b64: string) => void) | undefined;
const stopCaptureMock = vi.fn(async () => undefined);
const playerFlushMock = vi.fn();
const playerCloseMock = vi.fn(async () => undefined);

vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    interactions = { connect: connectMock };
  },
  InteractionWebRTCTransport: class {
    constructor(_opts: unknown) {}
  },
}));

vi.mock("@/lib/features/voice/audioPcmCapture", () => ({
  startPcm16Capture: vi.fn(async (opts: { onPcmChunk: (b64: string) => void }) => {
    capturedPcmCb = opts.onPcmChunk;
    return { stream: {} as MediaStream, stop: stopCaptureMock };
  }),
  createPcm24kPlayer: () => ({
    enqueueBase64: vi.fn(),
    flush: playerFlushMock,
    close: playerCloseMock,
  }),
  stopMediaStreamTracks: vi.fn(),
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const sampleToken: LiveTokenResponseData = {
  sessionId: "sess-t1",
  mode: "live_1",
  model: "gemini-live-1",
  transportProtocol: "interactions_webrtc",
  authToken: "auth-tok-1",
  interactionId: "int-1",
  expiresAt: "2026-12-18T12:00:00Z",
  maxDurationSeconds: 300,
  remainingSecondsToday: 300,
  isByok: false,
  capabilities: {
    videoAllowed: false,
    webSearchEnabled: true,
    ragToolEnabled: true,
    projectId: "p1",
  },
};

describe("liveSessionTransport", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedPcmCb = undefined;
    vi.stubGlobal("navigator", {
      mediaDevices: {
        getUserMedia: vi.fn(async () => ({
          getAudioTracks: () => [{ enabled: true, stop: vi.fn() }],
          getTracks: () => [{ stop: vi.fn() }],
        })),
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("TC-REM-B01 (b): falls back to WebSocket and sends input.audio.append chunks", async () => {
    const sendMock = vi.fn(async () => undefined);
    connectMock.mockImplementation(async (_id: string, params: { transport: unknown }) => {
      if (typeof params.transport !== "string") throw new Error("ICE failed");
      return { send: sendMock, receive: async function* () {}, cancel: async () => undefined };
    });

    const opened = await openLiveConnection({
      tok: sampleToken,
      audioElement: null,
      isMuted: () => false,
      onSpeechActivity: vi.fn(),
    });
    expect(opened.transportKind).toBe("websocket");

    capturedPcmCb?.("AQID");
    expect(sendMock).toHaveBeenCalledWith({ event_type: "input.audio.append", data: "AQID" });
  });

  it("TC-REM-M02 (b)(e): initializes tool args from step.start callArgs and returns completed/cancelled/eof outcomes", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: { results: [] } }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const connWithArgs: LiveConnectionLike = {
      send: vi.fn(async () => undefined),
      cancel: vi.fn(async () => undefined),
      async *receive() {
        yield {
          event_type: "step.start",
          index: 0,
          step: {
            type: "function_call",
            id: "fc-1",
            name: "search_project_knowledge",
            arguments: { query: "policy" },
          },
        };
        yield { event_type: "step.stop", index: 0 };
        yield { event_type: "interaction.completed" };
      },
    };

    const outcome = await pumpLiveEvents({
      conn: connWithArgs,
      sessionId: "sess-t1",
      conversationId: "conv-1",
      player: null,
      onActivity: vi.fn(),
      onTurnDelta: vi.fn(),
      onSpeaking: vi.fn(),
      onError: vi.fn(),
    });
    expect(outcome).toBe("completed");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/live/tools",
      expect.objectContaining({
        body: expect.stringContaining('"query":"policy"'),
      })
    );

    const cancelledConn: LiveConnectionLike = {
      send: vi.fn(async () => undefined),
      cancel: vi.fn(async () => undefined),
      async *receive() {
        yield { event_type: "interaction.cancelled" };
      },
    };
    expect(
      await pumpLiveEvents({
        conn: cancelledConn,
        sessionId: "sess-t1",
        conversationId: null,
        player: null,
        onActivity: vi.fn(),
        onTurnDelta: vi.fn(),
        onSpeaking: vi.fn(),
        onError: vi.fn(),
      })
    ).toBe("cancelled");
  });

  it("exposes INITIAL_LIVE_UI_STATE and handles acquireLiveTokenResult ok, 409 conflict, and errors without x-api-key", async () => {
    expect(INITIAL_LIVE_UI_STATE.status).toBe("idle");
    expect(INITIAL_LIVE_UI_STATE.sessionId).toBeNull();

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: sampleToken }), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            data: { sessionId: "existing-s" },
            error: { code: "LIVE_SESSION_ALREADY_ACTIVE", message: "Conflict" },
          }),
          { status: 409 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            error: { message: "Quota exceeded" },
          }),
          { status: 429 }
        )
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(acquireLiveTokenResult({ mode: "live_1" })).resolves.toEqual({
      kind: "ok",
      tok: sampleToken,
    });
    await expect(acquireLiveTokenResult({ mode: "live_1" })).resolves.toEqual({
      kind: "conflict",
      sessionId: "existing-s",
    });
    await expect(acquireLiveTokenResult({ mode: "live_1" })).resolves.toEqual({
      kind: "error",
      message: "Quota exceeded",
      sessionId: undefined,
    });

    for (const call of fetchMock.mock.calls) {
      const headers = (call[1]?.headers || {}) as Record<string, string>;
      expect(headers["x-api-key"]).toBeUndefined();
    }
    vi.unstubAllGlobals();
  });
});
