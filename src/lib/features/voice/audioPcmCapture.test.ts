import { describe, it, expect, vi, afterEach } from "vitest";
import {
  arrayBufferToBase64,
  base64ToInt16Array,
  createCaptureAudioContext,
  requestDictationToken,
  acquireLiveTokenResult,
  startPcm16Capture,
  startVideoFrameLoop,
} from "./audioPcmCapture";

describe("audioPcmCapture", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("round-trips PCM16 buffers through base64 cleanly", () => {
    const samples = new Int16Array([-16384, 0, 16384, 32767]);
    const b64 = arrayBufferToBase64(samples.buffer);
    const decoded = base64ToInt16Array(b64);
    expect(Array.from(decoded)).toEqual([-16384, 0, 16384, 32767]);
  });

  it("requestDictationToken and acquireLiveTokenResult do not send client x-api-key header", async () => {
    const fetchMock = vi.fn().mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { sessionId: "s-1", model: "gemini-transcribe-live-1", authToken: "tok-1" },
          }),
          { status: 200 }
        )
    );
    vi.stubGlobal("fetch", fetchMock);
    window.localStorage.setItem("vikini-gemini-key", "legacy-should-not-send");

    await requestDictationToken("vi");
    await acquireLiveTokenResult({ mode: "live_1" });

    for (const call of fetchMock.mock.calls) {
      const headers = (call[1]?.headers || {}) as Record<string, string>;
      expect(headers["x-api-key"]).toBeUndefined();
    }
  });

  it("TC-REM-m03: routes worklet through silent GainNode(0) -> destination and disconnects all 3 on stop()", async () => {
    const stopTrackMock = vi.fn();
    const disconnectSourceMock = vi.fn();
    const connectSourceMock = vi.fn();
    const connectWorkletMock = vi.fn();
    const disconnectWorkletMock = vi.fn();
    const connectGainMock = vi.fn();
    const disconnectGainMock = vi.fn();
    const closeCtxMock = vi.fn().mockResolvedValue(undefined);
    const addModuleMock = vi.fn().mockResolvedValue(undefined);

    const mockWorkletPort = { onmessage: null as ((e: MessageEvent) => void) | null };
    const destinationObj = { kind: "destination" };
    const gainNodeObj = {
      gain: { value: 1 },
      connect: connectGainMock,
      disconnect: disconnectGainMock,
    };
    const workletNodeObj = {
      port: mockWorkletPort,
      connect: connectWorkletMock,
      disconnect: disconnectWorkletMock,
    };

    vi.stubGlobal("navigator", {
      mediaDevices: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: stopTrackMock }],
        }),
      },
    });
    vi.stubGlobal(
      "AudioContext",
      vi.fn().mockImplementation(function () {
        return {
          state: "running",
          destination: destinationObj,
          audioWorklet: { addModule: addModuleMock },
          createMediaStreamSource: () => ({
            connect: connectSourceMock,
            disconnect: disconnectSourceMock,
          }),
          createGain: () => gainNodeObj,
          close: closeCtxMock,
        };
      })
    );
    vi.stubGlobal(
      "AudioWorkletNode",
      vi.fn().mockImplementation(function () {
        return workletNodeObj;
      })
    );

    const onChunk = vi.fn();
    const onRms = vi.fn();
    const handle = await startPcm16Capture({ onPcmChunk: onChunk, onRms });

    expect(addModuleMock).toHaveBeenCalledWith("/worklets/pcm16-processor.js");
    expect(connectSourceMock).toHaveBeenCalledWith(workletNodeObj);
    expect(gainNodeObj.gain.value).toBe(0);
    expect(connectWorkletMock).toHaveBeenCalledWith(gainNodeObj);
    expect(connectGainMock).toHaveBeenCalledWith(destinationObj);

    const pcm = new Int16Array([100, -100]).buffer;
    mockWorkletPort.onmessage?.({
      data: { type: "pcm16", buffer: pcm, rms: 0.25 },
    } as MessageEvent);
    expect(onChunk).toHaveBeenCalledTimes(1);
    expect(onRms).toHaveBeenCalledWith(0.25);

    await handle.stop();
    expect(disconnectWorkletMock).toHaveBeenCalledTimes(1);
    expect(disconnectGainMock).toHaveBeenCalledTimes(1);
    expect(disconnectSourceMock).toHaveBeenCalledTimes(1);
    expect(stopTrackMock).toHaveBeenCalledTimes(1);
    expect(closeCtxMock).toHaveBeenCalledTimes(1);
    expect(mockWorkletPort.onmessage).toBeNull();
  });

  it("TC-REM-M02 (f): attaches track.onended in startVideoFrameLoop and clears it on manual stop()", async () => {
    const track: { stop: () => void; onended: (() => void) | null } = {
      stop: vi.fn(),
      onended: null,
    };
    vi.stubGlobal("navigator", {
      mediaDevices: {
        getDisplayMedia: vi.fn().mockResolvedValue({
          getTracks: () => [track],
        }),
      },
    });
    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      if (tag === "video") {
        return {
          muted: false,
          playsInline: false,
          srcObject: null,
          play: vi.fn(async () => undefined),
        } as unknown as HTMLElement;
      }
      return { width: 0, height: 0, getContext: () => null } as unknown as HTMLElement;
    });

    const onEnded = vi.fn();
    const handle = await startVideoFrameLoop("screen", vi.fn(), 1000, onEnded);
    expect(typeof track.onended).toBe("function");

    // Browser "Stop sharing" fires onended
    track.onended?.();
    expect(onEnded).toHaveBeenCalledTimes(1);
    expect(track.stop).toHaveBeenCalledTimes(1);

    // Manual stop clears onended before stopping tracks
    const onEnded2 = vi.fn();
    const track2: { stop: () => void; onended: (() => void) | null } = {
      stop: vi.fn(),
      onended: null,
    };
    vi.stubGlobal("navigator", {
      mediaDevices: {
        getDisplayMedia: vi.fn().mockResolvedValue({
          getTracks: () => [track2],
        }),
      },
    });
    const handle2 = await startVideoFrameLoop("screen", vi.fn(), 1000, onEnded2);
    handle2.stop();
    expect(track2.onended).toBeNull();
    expect(onEnded2).not.toHaveBeenCalled();
    expect(handle).toBeDefined();
  });

  it("createCaptureAudioContext requests 16kHz and falls back when options constructor throws", () => {
    const ctorMock = vi.fn(function (opts?: AudioContextOptions) {
      return { sampleRate: opts?.sampleRate ?? 48000 };
    });
    vi.stubGlobal("AudioContext", ctorMock);
    const ctx1 = createCaptureAudioContext();
    expect(ctorMock).toHaveBeenCalledWith({ sampleRate: 16000 });
    expect(ctx1.sampleRate).toBe(16000);

    const fallbackCtor = vi.fn(function (opts?: AudioContextOptions) {
      if (opts?.sampleRate) throw new Error("NotSupportedError");
      return { sampleRate: 48000 };
    });
    vi.stubGlobal("AudioContext", fallbackCtor);
    const ctx2 = createCaptureAudioContext();
    expect(fallbackCtor).toHaveBeenCalledTimes(2);
    expect(ctx2.sampleRate).toBe(48000);
  });
});
