import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useVikiniLiveSession, type LiveAutoDisconnectSnapshot } from "./useVikiniLiveSession";

const connectMock = vi.fn();
const stopCaptureMock = vi.fn(async () => undefined);
const startCaptureMock = vi.fn(async () => ({ stream: {} as MediaStream, stop: stopCaptureMock }));
const playerFlushMock = vi.fn();
const playerCloseMock = vi.fn(async () => undefined);
const playerEnqueueMock = vi.fn();
const micTrackStopMock = vi.fn();
const videoStopMock = vi.fn();
let capturedVideoOnFrame: ((frame: string) => void) | undefined;
let capturedVideoOnEnded: (() => void) | undefined;
const startVideoFrameLoopMock = vi.fn(
  async (
    _target: "camera" | "screen",
    onFrame: (frame: string) => void,
    _interval?: number,
    onEnded?: () => void
  ) => {
    capturedVideoOnFrame = onFrame;
    capturedVideoOnEnded = onEnded;
    return { stream: {} as MediaStream, stop: videoStopMock };
  }
);

vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    interactions = { connect: connectMock };
  },
  InteractionWebRTCTransport: class {
    constructor(_opts: unknown) {}
  },
}));

vi.mock("@/lib/features/image-gen/studioHelpers", () => ({
  readStoredApiKey: () => null,
}));

vi.mock("@/lib/features/voice/audioPcmCapture", async () => {
  const actual = await vi.importActual<typeof import("@/lib/features/voice/audioPcmCapture")>(
    "@/lib/features/voice/audioPcmCapture"
  );
  return {
    ...actual,
    startPcm16Capture: (...args: unknown[]) => startCaptureMock(...(args as [])),
    createPcm24kPlayer: () => ({
      enqueueBase64: playerEnqueueMock,
      flush: playerFlushMock,
      close: playerCloseMock,
    }),
    stopMediaStreamTracks: (stream: { getTracks?: () => Array<{ stop: () => void }> } | null) => {
      stream?.getTracks?.().forEach((t) => t.stop());
    },
    startVideoFrameLoop: (...args: unknown[]) =>
      startVideoFrameLoopMock(
        ...(args as ["camera" | "screen", (f: string) => void, number?, (() => void)?])
      ),
  };
});

let capturedMicOnActivity: (() => void) | undefined;
let capturedRemoteOnActivity: (() => void) | undefined;
const micMonitorStopMock = vi.fn(async () => undefined);
const remoteMonitorStopMock = vi.fn(async () => undefined);

vi.mock("@/lib/features/voice/audioStreamMonitor", () => ({
  startStreamRmsMonitor: (_stream: unknown, opts: { onActivity: () => void }) => {
    capturedMicOnActivity = opts.onActivity;
    return { stop: micMonitorStopMock };
  },
  startRemoteAudioActivityMonitor: (opts: { onActivity: () => void }) => {
    capturedRemoteOnActivity = opts.onActivity;
    return { stop: remoteMonitorStopMock };
  },
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

function makeDefaultFetchMock(sessionId = "11111111-1111-4111-8111-111111111111") {
  return vi.fn(async (url: string) => {
    if (url === "/api/live/token") {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            sessionId,
            mode: "live_1",
            model: "gemini-live-1",
            transportProtocol: "interactions_webrtc",
            authToken: "auth-tok",
            interactionId: "int-1",
            expiresAt: "2026-12-17T12:05:00Z",
            maxDurationSeconds: 300,
            remainingSecondsToday: 300,
            isByok: false,
            capabilities: {
              videoAllowed: true,
              webSearchEnabled: true,
              ragToolEnabled: true,
              projectId: "p1",
            },
          },
        }),
      };
    }
    if (url === "/api/live/tools") {
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: { results: [{ filename: "doc.md" }] } }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: { remainingSecondsToday: 270, shouldDisconnect: false },
      }),
    };
  });
}

describe("useVikiniLiveSession (TC-LIV-01 & TC-REM-B01/M02)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    capturedVideoOnFrame = undefined;
    capturedVideoOnEnded = undefined;
    capturedMicOnActivity = undefined;
    capturedRemoteOnActivity = undefined;
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn(async () => ({
          getTracks: () => [{ stop: micTrackStopMock }],
          getAudioTracks: () => [{ enabled: true, stop: micTrackStopMock }],
        })),
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("falls back to WebSocket, executes RAG tool, sends input.video.append, and fires onAutoDisconnect at 75s silence", async () => {
    const fetchMock = makeDefaultFetchMock();
    vi.stubGlobal("fetch", fetchMock);

    const sendMock = vi.fn(async () => undefined);
    const cancelMock = vi.fn(async () => undefined);
    let receiveRound = 0;

    connectMock.mockImplementation(async (_id: string, params: { transport: unknown }) => {
      if (typeof params.transport !== "string") throw new Error("ICE failed");
      receiveRound += 1;
      const round = receiveRound;
      return {
        send: sendMock,
        cancel: cancelMock,
        async *receive() {
          if (round === 1) {
            yield { event_type: "step.start", index: 0, step: { type: "model_output" } };
            yield {
              event_type: "step.delta",
              index: 0,
              delta: { type: "text", text: "Checking docs..." },
            };
            yield { event_type: "step.stop", index: 0 };
            yield {
              event_type: "step.start",
              index: 1,
              step: { type: "function_call", id: "call-1", name: "search_project_knowledge" },
            };
            yield {
              event_type: "step.delta",
              index: 1,
              delta: { type: "arguments", arguments: '{"query":"refund"}' },
            };
            yield { event_type: "step.stop", index: 1 };
            yield { event_type: "interaction.requires_reconnection" };
          } else {
            await new Promise<void>(() => {});
          }
        },
      };
    });

    const onAutoDisconnect = vi.fn<(s: LiveAutoDisconnectSnapshot) => void>();
    const { result } = renderHook(() => useVikiniLiveSession({ onAutoDisconnect }));

    await act(async () => {
      await result.current.connect({
        mode: "live_1",
        contextType: "chat",
        conversationId: "22222222-2222-4222-8222-222222222222",
      });
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.transportKind).toBe("websocket");
    expect(micTrackStopMock).toHaveBeenCalled();
    expect(result.current.turns.some((t) => t.content.includes("Checking docs"))).toBe(true);
    expect(sendMock).toHaveBeenCalledWith(
      expect.objectContaining({
        event_type: "function_result",
        call_id: "call-1",
        name: "search_project_knowledge",
        is_error: false,
      })
    );

    // TC-REM-B01 (c) & TC-REM-M02 (f): Video uses input.video.append & resets on track.onended
    await act(async () => {
      await result.current.toggleVideoSource("camera");
    });
    expect(result.current.videoSource).toBe("camera");
    capturedVideoOnFrame?.("jpeg-b64");
    expect(sendMock).toHaveBeenCalledWith({
      event_type: "input.video.append",
      data: "jpeg-b64",
      mime_type: "image/jpeg",
      stream_id: "camera",
    });
    act(() => {
      capturedVideoOnEnded?.();
    });
    expect(result.current.videoSource).toBe("none");

    // Silence warning at 60s & auto-disconnect at 75s preserves transcript via onAutoDisconnect
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(result.current.silenceWarningSeconds).toBe(15);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
    });
    expect(result.current.status).toBe("idle");
    expect(stopCaptureMock).toHaveBeenCalled();
    expect(playerCloseMock).toHaveBeenCalled();
    expect(cancelMock).toHaveBeenCalled();
    expect(onAutoDisconnect).toHaveBeenCalledWith(
      expect.objectContaining({
        reason: "silence",
        turns: expect.arrayContaining([expect.objectContaining({ content: "Checking docs..." })]),
      })
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/live/usage",
      expect.objectContaining({
        method: "POST",
        body: expect.stringContaining('"action":"finalize"'),
      })
    );
  });

  it("TC-REM-M02 (a)(f): sets error status + finalizes when openLiveConnection fails, and ignores screen cancel safely", async () => {
    const fetchMock = makeDefaultFetchMock();
    vi.stubGlobal("fetch", fetchMock);
    connectMock.mockRejectedValue(new Error("WebSocket refused"));

    const { result } = renderHook(() => useVikiniLiveSession());
    await act(async () => {
      const ok = await result.current.connect({ mode: "live_1", contextType: "chat" });
      expect(ok).toBe(false);
    });
    expect(result.current.status).toBe("error");
    expect(result.current.errorMessage).toContain("WebSocket refused");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/live/usage",
      expect.objectContaining({ body: expect.stringContaining('"action":"finalize"') })
    );

    startVideoFrameLoopMock.mockRejectedValueOnce(new Error("Permission dismissed"));
    await act(async () => {
      await result.current.toggleVideoSource("screen");
    });
    expect(result.current.videoSource).toBe("none");
  });

  it("NP-M02-1: caps reconnect at 3 attempts, resets on new connect(), and ignores stale EOF/mid-connect abort", async () => {
    const fetchMock = makeDefaultFetchMock();
    vi.stubGlobal("fetch", fetchMock);

    const onAutoDisconnect = vi.fn();
    let releaseStaleEof: (() => void) | null = null;
    const staleCancel = vi.fn(async () => undefined);

    // 4 consecutive requires_reconnection -> stops at attempt 3 and sets error
    connectMock.mockImplementation(async () => ({
      send: vi.fn(async () => undefined),
      cancel: vi.fn(async () => undefined),
      async *receive() {
        yield { event_type: "interaction.requires_reconnection" };
      },
    }));

    const { result, unmount } = renderHook(() => useVikiniLiveSession({ onAutoDisconnect }));
    await act(async () => {
      await result.current.connect({ mode: "live_1", contextType: "chat" });
      for (let i = 0; i < 30; i += 1) await Promise.resolve();
    });

    expect(connectMock).toHaveBeenCalledTimes(4); // initial + 3 reconnect attempts
    expect(result.current.status).toBe("error");
    expect(onAutoDisconnect).toHaveBeenCalledWith(expect.objectContaining({ reason: "error" }));

    // New connect() resets reconnectAttemptsRef and blocks stale EOF from conn1
    connectMock.mockClear();
    onAutoDisconnect.mockClear();
    let round = 0;
    connectMock.mockImplementation(async () => {
      round += 1;
      if (round === 1) {
        return {
          send: vi.fn(async () => undefined),
          cancel: staleCancel,
          async *receive() {
            await new Promise<void>((res) => {
              releaseStaleEof = res;
            });
            yield null;
          },
        };
      }
      return {
        send: vi.fn(async () => undefined),
        cancel: vi.fn(async () => undefined),
        async *receive() {
          await new Promise<void>(() => {});
          yield null;
        },
      };
    });

    await act(async () => {
      await result.current.connect({ mode: "live_1", contextType: "chat" });
      await result.current.connect({ mode: "live_1", contextType: "chat" });
      releaseStaleEof?.();
      for (let i = 0; i < 10; i += 1) await Promise.resolve();
    });
    expect(result.current.status).toBe("connected");
    expect(onAutoDisconnect).not.toHaveBeenCalled();

    // Mid-connect abort while openLiveConnection is pending cleans opened.* and finalizes
    let resolvePendingConn: ((v: unknown) => void) | null = null;
    const orphanCancel = vi.fn(async () => undefined);
    connectMock.mockImplementationOnce(
      () =>
        new Promise((res) => {
          resolvePendingConn = res;
        })
    );

    const fetchMid = makeDefaultFetchMock("22222222-2222-4222-8222-222222222222");
    vi.stubGlobal("fetch", fetchMid);

    let connectPromise: Promise<boolean> | null = null;
    await act(async () => {
      connectPromise = result.current.connect({ mode: "live_1", contextType: "chat" });
      for (let i = 0; i < 20 && !resolvePendingConn; i += 1) {
        await Promise.resolve();
      }
      expect(resolvePendingConn).not.toBeNull();
      await result.current.disconnect();
      resolvePendingConn?.({
        send: vi.fn(async () => undefined),
        cancel: orphanCancel,
        async *receive() {
          yield null;
        },
      });
      await connectPromise;
    });
    expect(orphanCancel).toHaveBeenCalled();
    expect(fetchMid).toHaveBeenCalledWith(
      "/api/live/usage",
      expect.objectContaining({
        body: expect.stringContaining('"sessionId":"22222222-2222-4222-8222-222222222222"'),
      })
    );
    unmount();
  });

  it("pauses silence countdown while AI speaks and cancels active warning when user speaks on WebRTC", async () => {
    const fetchMock = makeDefaultFetchMock("33333333-3333-4333-8333-333333333333");
    vi.stubGlobal("fetch", fetchMock);
    const onAutoDisconnect = vi.fn();

    let pushEvent: ((ev: unknown) => void) | null = null;
    const queue: unknown[] = [];
    let waiter: (() => void) | null = null;

    connectMock.mockImplementationOnce(async () => ({
      send: vi.fn(async () => undefined),
      cancel: vi.fn(async () => undefined),
      async *receive() {
        while (true) {
          if (queue.length > 0) {
            yield queue.shift();
          } else {
            await new Promise<void>((resolve) => {
              waiter = resolve;
            });
          }
        }
      },
    }));

    pushEvent = (ev: unknown) => {
      queue.push(ev);
      waiter?.();
      waiter = null;
    };

    const { result, unmount } = renderHook(() => useVikiniLiveSession({ onAutoDisconnect }));

    await act(async () => {
      await result.current.connect({ mode: "live_1", contextType: "chat" });
      await Promise.resolve();
    });

    expect(result.current.transportKind).toBe("webrtc");
    expect(capturedMicOnActivity).toBeDefined();
    expect(capturedRemoteOnActivity).toBeDefined();

    // Bug 1: AI tells a story for 120s via output.audio.start -> NO warning, NO disconnect
    await act(async () => {
      pushEvent?.({ event_type: "output.audio.start" });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.isSpeaking).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });
    expect(result.current.silenceWarningSeconds).toBeNull();
    expect(result.current.status).toBe("connected");
    expect(onAutoDisconnect).not.toHaveBeenCalled();

    // AI finishes speaking -> fresh 60s countdown starts
    await act(async () => {
      pushEvent?.({ event_type: "output.audio.stop" });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.isSpeaking).toBe(false);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(65_000);
    });
    expect(result.current.silenceWarningSeconds).toBe(10);

    // Bug 2a: User speaks -> local WebRTC mic monitor immediately cancels warning & prevents disconnect
    await act(async () => {
      capturedMicOnActivity?.();
    });
    expect(result.current.silenceWarningSeconds).toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });
    expect(result.current.status).toBe("connected");
    expect(onAutoDisconnect).not.toHaveBeenCalled();

    // Bug 2b: Warning returns at 65s, then user transcript / barge-in clears it cleanly
    await act(async () => {
      await vi.advanceTimersByTimeAsync(45_000);
    });
    expect(result.current.silenceWarningSeconds).toBe(10);

    await act(async () => {
      pushEvent?.({
        event_type: "output.transcript.start",
        transcript_id: "tr_u1",
        source: "user",
      });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.silenceWarningSeconds).toBeNull();

    // Remote AI audio activity also keeps session alive
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50_000);
      capturedRemoteOnActivity?.();
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(result.current.status).toBe("connected");
    expect(onAutoDisconnect).not.toHaveBeenCalled();

    // Complete mutual silence after last activity eventually auto-disconnects
    await act(async () => {
      await vi.advanceTimersByTimeAsync(45_000);
    });
    expect(onAutoDisconnect).toHaveBeenCalledWith(expect.objectContaining({ reason: "silence" }));
    expect(micMonitorStopMock).toHaveBeenCalled();
    expect(remoteMonitorStopMock).toHaveBeenCalled();
    unmount();
  });
});
