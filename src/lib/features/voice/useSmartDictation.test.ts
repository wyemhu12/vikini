import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { AudioTranscriptionConfigMode, Modality } from "@google/genai";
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
let capturedAudioHandlers:
  | { onPcmChunk?: (b64: string) => void; onRms?: (rms: number) => void }
  | undefined;
vi.mock("./audioPcmCapture", async () => {
  const actual = await vi.importActual<typeof import("./audioPcmCapture")>("./audioPcmCapture");
  return {
    ...actual,
    isAudioWorkletCaptureSupported: () => true,
    startPcm16Capture: vi.fn(async (opts: typeof capturedAudioHandlers) => {
      capturedAudioHandlers = opts;
      return { stream: {}, stop: stopCaptureMock };
    }),
  };
});

let capturedCallbacks:
  | {
      onmessage?: (msg: unknown) => void;
      onerror?: () => void;
      onclose?: () => void;
    }
  | undefined;
let lastConnectConfig: unknown;
const connectMock = vi.fn();
const sendRealtimeInputMock = vi.fn();
const closeSessionMock = vi.fn();

vi.mock("@google/genai", async () => {
  const actual = await vi.importActual<typeof import("@google/genai")>("@google/genai");
  return {
    ...actual,
    GoogleGenAI: vi.fn().mockImplementation(function () {
      return {
        live: {
          connect: (opts: { config?: unknown; callbacks?: typeof capturedCallbacks }) => {
            lastConnectConfig = opts.config;
            capturedCallbacks = opts.callbacks;
            return connectMock(opts);
          },
        },
      };
    }),
  };
});

vi.mock("@/lib/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

function mockOkTokenFetch(languageCodes?: string[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          sessionId: "11111111-1111-4111-8111-111111111111",
          model: "gemini-transcribe-live-1",
          authToken: "tok-smart-1",
          ...(languageCodes ? { languageCodes } : {}),
        },
      }),
    })
  );
}

describe("useSmartDictation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedCallbacks = undefined;
    capturedAudioHandlers = undefined;
    lastConnectConfig = undefined;
    connectMock.mockImplementation(async () => ({
      sendRealtimeInput: sendRealtimeInputMock,
      close: closeSessionMock,
    }));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("keeps recording across multiple SMART utterances and emits final text once on manual stop", async () => {
    mockOkTokenFetch(["vi-VN", "en-US"]);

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
    expect(result.current.isConnecting).toBe(false);
    expect(result.current.engine).toBe("smart");
    expect(lastConnectConfig).toEqual({
      responseModalities: [Modality.TEXT],
      inputAudioTranscription: {
        mode: AudioTranscriptionConfigMode.SMART,
        languageCodes: ["vi-VN", "en-US"],
      },
    });

    await act(async () => {
      capturedCallbacks?.onmessage?.({
        serverContent: { interimInputTranscription: { text: "xin chào" } },
      });
      capturedCallbacks?.onmessage?.({
        serverContent: { inputTranscription: { text: "Xin chào." } },
      });
      capturedCallbacks?.onmessage?.({
        serverContent: { interimInputTranscription: { text: "tôi muốn hỏi" } },
      });
      await Promise.resolve();
    });

    // Must NOT stop on first committed inputTranscription
    expect(result.current.isListening).toBe(true);
    expect(closeSessionMock).not.toHaveBeenCalled();
    expect(onFinal).not.toHaveBeenCalled();
    expect(onInterim).toHaveBeenNthCalledWith(1, "xin chào");
    expect(onInterim).toHaveBeenNthCalledWith(2, "Xin chào.");
    expect(onInterim).toHaveBeenNthCalledWith(3, "Xin chào. tôi muốn hỏi");

    let stopPromise: Promise<void> | null = null;
    await act(async () => {
      stopPromise = result.current.stopListening();
      await Promise.resolve();
      capturedCallbacks?.onmessage?.({
        serverContent: { inputTranscription: { text: "Xin chào. Tôi muốn hỏi." } },
      });
      await stopPromise;
    });

    expect(onFinal).toHaveBeenCalledTimes(1);
    expect(onFinal).toHaveBeenCalledWith("Xin chào. Tôi muốn hỏi.");
    expect(stopCaptureMock).toHaveBeenCalled();
    expect(sendRealtimeInputMock).toHaveBeenCalledWith({ audioStreamEnd: true });
    expect(closeSessionMock).toHaveBeenCalledTimes(1);
  });

  it("sets isConnecting synchronously, drains early PCM chunks, and cancels cleanly on 2nd toggle", async () => {
    mockOkTokenFetch();
    let resolveConnect: ((val: unknown) => void) | null = null;
    connectMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveConnect = resolve;
        })
    );

    const { result } = renderHook(() => useSmartDictation({ language: "vi-VN" }));

    act(() => {
      void result.current.startListening();
    });
    expect(result.current.isConnecting).toBe(true);

    // Wait until acquire resolves and connect() is pending
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    capturedAudioHandlers?.onPcmChunk?.("chunk-1");
    capturedAudioHandlers?.onPcmChunk?.("chunk-2");

    await act(async () => {
      resolveConnect?.({ sendRealtimeInput: sendRealtimeInputMock, close: closeSessionMock });
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.isConnecting).toBe(false);
    expect(result.current.isListening).toBe(true);
    expect(sendRealtimeInputMock).toHaveBeenNthCalledWith(1, {
      audio: { data: "chunk-1", mimeType: "audio/pcm;rate=16000" },
    });
    expect(sendRealtimeInputMock).toHaveBeenNthCalledWith(2, {
      audio: { data: "chunk-2", mimeType: "audio/pcm;rate=16000" },
    });

    // Clicking toggle again while connecting cancels instead of spawning a second session
    await act(async () => {
      await result.current.stopListening();
    });
    closeSessionMock.mockClear();
    let resolvePending2: ((val: unknown) => void) | null = null;
    connectMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePending2 = resolve;
        })
    );
    act(() => {
      result.current.toggleListening();
    });
    expect(result.current.isConnecting).toBe(true);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    act(() => {
      result.current.toggleListening();
    });
    expect(result.current.isConnecting).toBe(false);
    await act(async () => {
      resolvePending2?.({ sendRealtimeInput: sendRealtimeInputMock, close: closeSessionMock });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(closeSessionMock).toHaveBeenCalledTimes(1);
    expect(result.current.isListening).toBe(false);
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
    expect(result.current.isConnecting).toBe(false);
    expect(fallbackStartMock).toHaveBeenCalledTimes(1);
  });

  it("waits up to 1500ms for final smart transcript after audioStreamEnd before closing", async () => {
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
    expect(closeSessionMock).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
      capturedCallbacks?.onmessage?.({
        serverContent: { inputTranscription: { text: "Alo, khỏe không?" } },
      });
      await stopPromise;
    });
    expect(closeSessionMock).toHaveBeenCalledTimes(1);
    expect(onFinal).toHaveBeenCalledWith("Alo, khỏe không?");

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
      await vi.advanceTimersByTimeAsync(1500);
      await stopPromise;
    });
    expect(closeSessionMock).toHaveBeenCalledTimes(1);
    expect(onFinal).toHaveBeenCalledWith("tạm biệt");
  });

  it("NP-M03-1: cancels flush timer immediately on unmount during flush and closes immediately on onerror", async () => {
    vi.useFakeTimers();
    mockOkTokenFetch();
    const onFinal = vi.fn();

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
