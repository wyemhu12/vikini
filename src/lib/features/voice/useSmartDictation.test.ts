import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useSmartDictation } from "./useSmartDictation";

const fallbackStartMock = vi.fn();
const fallbackStopMock = vi.fn();
const fallbackResetMock = vi.fn();

vi.mock("./useSpeechRecognition", () => ({
  useSpeechRecognition: () => ({
    status: "idle",
    transcript: "",
    isSupported: true,
    isListening: false,
    startListening: fallbackStartMock,
    stopListening: fallbackStopMock,
    toggleListening: vi.fn(),
    resetTranscript: fallbackResetMock,
    error: null,
    errorCode: null,
  }),
}));

const stopCaptureMock = vi.fn().mockResolvedValue(undefined);
vi.mock("./audioPcmCapture", async () => {
  const actual = await vi.importActual<typeof import("./audioPcmCapture")>("./audioPcmCapture");
  return {
    ...actual,
    isAudioWorkletCaptureSupported: () => true,
    startPcm16Capture: vi.fn(async () => ({ stream: {}, stop: stopCaptureMock })),
  };
});

let capturedCallbacks:
  | {
      onmessage?: (msg: unknown) => void;
      onerror?: () => void;
      onclose?: () => void;
    }
  | undefined;
const sendRealtimeInputMock = vi.fn();
const closeSessionMock = vi.fn();

vi.mock("@google/genai", async () => {
  const actual = await vi.importActual<typeof import("@google/genai")>("@google/genai");
  return {
    ...actual,
    GoogleGenAI: vi.fn().mockImplementation(function () {
      return {
        live: {
          connect: vi.fn(async (opts: { callbacks?: typeof capturedCallbacks }) => {
            capturedCallbacks = opts.callbacks;
            return {
              sendRealtimeInput: sendRealtimeInputMock,
              close: closeSessionMock,
            };
          }),
        },
      };
    }),
  };
});

vi.mock("@/lib/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

function mockOkTokenFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          sessionId: "11111111-1111-4111-8111-111111111111",
          model: "gemini-3.5-transcribe-live",
          authToken: "tok-smart-1",
        },
      }),
    })
  );
}

describe("useSmartDictation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedCallbacks = undefined;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("TC-DIC-01: emits cumulative interim/final transcription without duplicating words and tears down cleanly", async () => {
    mockOkTokenFetch();

    const onInterim = vi.fn();
    const onFinal = vi.fn();

    const { result } = renderHook(() =>
      useSmartDictation({
        language: "vi-VN",
        onInterimTranscript: onInterim,
        onFinalTranscript: onFinal,
      })
    );

    await act(async () => {
      await result.current.startListening();
    });

    expect(result.current.isListening).toBe(true);
    expect(result.current.engine).toBe("smart");

    await act(async () => {
      capturedCallbacks?.onmessage?.({
        serverContent: { interimInputTranscription: { text: "xin chào" } },
      });
      capturedCallbacks?.onmessage?.({
        serverContent: { inputTranscription: { text: "Xin chào, tôi muốn hỏi." } },
      });
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(onInterim).toHaveBeenNthCalledWith(1, "xin chào");
    expect(onInterim).toHaveBeenNthCalledWith(2, "Xin chào, tôi muốn hỏi.");
    expect(onFinal).toHaveBeenCalledTimes(1);
    expect(onFinal).toHaveBeenCalledWith("Xin chào, tôi muốn hỏi.");
    expect(stopCaptureMock).toHaveBeenCalled();
    expect(sendRealtimeInputMock).toHaveBeenCalledWith({ audioStreamEnd: true });
  });

  it("TC-DIC-01: falls back automatically to browser Web Speech API when /api/live/token returns 429", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
        json: async () => ({ success: false }),
      })
    );

    const { result } = renderHook(() => useSmartDictation({ language: "vi-VN" }));

    await act(async () => {
      await result.current.startListening();
    });

    expect(result.current.engine).toBe("fallback");
    expect(fallbackStartMock).toHaveBeenCalledTimes(1);
  });

  it("TC-REM-M03 (a)(b): waits for final smart transcript up to 1000ms after audioStreamEnd before closing", async () => {
    vi.useFakeTimers();
    mockOkTokenFetch();
    const onFinal = vi.fn();

    const { result } = renderHook(() =>
      useSmartDictation({ language: "vi-VN", onFinalTranscript: onFinal })
    );
    await act(async () => {
      await result.current.startListening();
    });

    act(() => {
      capturedCallbacks?.onmessage?.({
        serverContent: { interimInputTranscription: { text: "alo" } },
      });
    });

    let stopPromise: Promise<void> | null = null;
    await act(async () => {
      stopPromise = result.current.stopListening();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(stopCaptureMock).toHaveBeenCalledTimes(1);
    expect(sendRealtimeInputMock).toHaveBeenCalledWith({ audioStreamEnd: true });
    // Still waiting for final transcript -> close NOT called synchronously
    expect(closeSessionMock).not.toHaveBeenCalled();

    // Case (a): server replies with punctuated final transcript at 200ms -> closes immediately
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
      capturedCallbacks?.onmessage?.({
        serverContent: { inputTranscription: { text: "Alo, khỏe không?" } },
      });
      await stopPromise;
    });
    expect(closeSessionMock).toHaveBeenCalledTimes(1);
    expect(onFinal).toHaveBeenCalledTimes(1);
    expect(onFinal).toHaveBeenCalledWith("Alo, khỏe không?");

    // Case (b): server stays silent -> closes at 1000ms and falls back to cumulativeRef
    closeSessionMock.mockClear();
    onFinal.mockClear();
    await act(async () => {
      await result.current.startListening();
    });
    act(() => {
      capturedCallbacks?.onmessage?.({
        serverContent: { interimInputTranscription: { text: "tạm biệt" } },
      });
    });
    await act(async () => {
      stopPromise = result.current.stopListening();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(closeSessionMock).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
      await stopPromise;
    });
    expect(closeSessionMock).toHaveBeenCalledTimes(1);
    expect(onFinal).toHaveBeenCalledWith("tạm biệt");
  });

  it("NP-M03-1: cancels flush timer immediately on unmount during flush and closes immediately on onerror", async () => {
    vi.useFakeTimers();
    mockOkTokenFetch();
    const onFinal = vi.fn();

    // Unmount at T=100ms while stopListening is awaiting flush
    const { result, unmount } = renderHook(() =>
      useSmartDictation({ language: "vi-VN", onFinalTranscript: onFinal })
    );
    await act(async () => {
      await result.current.startListening();
    });
    act(() => {
      capturedCallbacks?.onmessage?.({
        serverContent: { interimInputTranscription: { text: "đang nói" } },
      });
    });

    let stopPromise: Promise<void> | null = null;
    await act(async () => {
      stopPromise = result.current.stopListening();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(closeSessionMock).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
      unmount();
      await stopPromise;
    });
    expect(closeSessionMock).toHaveBeenCalledTimes(1);
    expect(onFinal).not.toHaveBeenCalled();

    // onerror closes immediately without 1000ms wait
    closeSessionMock.mockClear();
    const hook2 = renderHook(() =>
      useSmartDictation({ language: "vi-VN", onFinalTranscript: onFinal })
    );
    await act(async () => {
      await hook2.result.current.startListening();
    });
    act(() => {
      capturedCallbacks?.onmessage?.({
        serverContent: { interimInputTranscription: { text: "err text" } },
      });
    });
    await act(async () => {
      capturedCallbacks?.onerror?.();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(closeSessionMock).toHaveBeenCalledTimes(1);
    expect(onFinal).toHaveBeenCalledWith("err text");
  });
});
