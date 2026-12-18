import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { startRemoteAudioActivityMonitor, startStreamRmsMonitor } from "./audioStreamMonitor";

describe("audioStreamMonitor", () => {
  let sampleFillValue = 0;
  let disconnectSourceMock: ReturnType<typeof vi.fn<() => void>>;
  let disconnectAnalyserMock: ReturnType<typeof vi.fn<() => void>>;
  let closeMock: ReturnType<typeof vi.fn<() => Promise<void>>>;
  let resumeMock: ReturnType<typeof vi.fn<() => Promise<void>>>;

  function installMockAudioContext() {
    disconnectSourceMock = vi.fn();
    disconnectAnalyserMock = vi.fn();
    closeMock = vi.fn(async () => undefined);
    resumeMock = vi.fn(async () => undefined);

    class MockAudioContext {
      state: AudioContextState = "running";
      destination = {};
      resume = async () => {
        await resumeMock();
      };
      close = async () => {
        this.state = "closed";
        await closeMock();
      };
      createMediaStreamSource = () => ({
        connect: vi.fn(),
        disconnect: disconnectSourceMock,
      });
      createAnalyser = () => ({
        fftSize: 512,
        connect: vi.fn(),
        disconnect: disconnectAnalyserMock,
        getFloatTimeDomainData: (arr: Float32Array) => {
          arr.fill(sampleFillValue);
        },
      });
    }

    Object.defineProperty(window, "AudioContext", {
      configurable: true,
      writable: true,
      value: MockAudioContext,
    });
  }

  beforeEach(() => {
    vi.useFakeTimers();
    sampleFillValue = 0;
    installMockAudioContext();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("fires onActivity only when RMS exceeds threshold and not muted, then cleans up on stop", async () => {
    let muted = false;
    const onActivity = vi.fn();
    const handle = startStreamRmsMonitor({} as MediaStream, {
      threshold: 0.015,
      intervalMs: 200,
      isMuted: () => muted,
      onActivity,
    });

    // Below threshold
    sampleFillValue = 0.005;
    await vi.advanceTimersByTimeAsync(400);
    expect(onActivity).not.toHaveBeenCalled();

    // Above threshold
    sampleFillValue = 0.05;
    await vi.advanceTimersByTimeAsync(200);
    expect(onActivity).toHaveBeenCalledTimes(1);

    // Muted suppresses callback even with loud RMS
    muted = true;
    await vi.advanceTimersByTimeAsync(400);
    expect(onActivity).toHaveBeenCalledTimes(1);

    await handle.stop();
    muted = false;
    await vi.advanceTimersByTimeAsync(400);
    expect(onActivity).toHaveBeenCalledTimes(1);
    expect(disconnectSourceMock).toHaveBeenCalledTimes(1);
    expect(disconnectAnalyserMock).toHaveBeenCalledTimes(1);
    expect(closeMock).toHaveBeenCalledTimes(1);
  });

  it("returns a safe no-op handle when AudioContext is unavailable", async () => {
    Object.defineProperty(window, "AudioContext", {
      configurable: true,
      writable: true,
      value: undefined,
    });

    const onActivity = vi.fn();
    const handle = startStreamRmsMonitor({} as MediaStream, { onActivity });
    await vi.advanceTimersByTimeAsync(1000);
    expect(onActivity).not.toHaveBeenCalled();
    await expect(handle.stop()).resolves.toBeUndefined();
  });

  it("attaches remote monitor once stream appears and cleans up polling + listeners on stop", async () => {
    let remoteStream: MediaStream | null = null;
    const onActivity = vi.fn();
    const audioEl = document.createElement("audio");
    const addSpy = vi.spyOn(audioEl, "addEventListener");
    const removeSpy = vi.spyOn(audioEl, "removeEventListener");

    const handle = startRemoteAudioActivityMonitor({
      getStream: () => remoteStream,
      audioElement: audioEl,
      threshold: 0.008,
      pollIntervalMs: 500,
      onActivity,
    });

    expect(addSpy).toHaveBeenCalledWith("loadedmetadata", expect.any(Function));
    expect(addSpy).toHaveBeenCalledWith("playing", expect.any(Function));

    sampleFillValue = 0.02;
    await vi.advanceTimersByTimeAsync(500);
    expect(onActivity).not.toHaveBeenCalled();

    remoteStream = {} as MediaStream;
    await vi.advanceTimersByTimeAsync(500);
    await vi.advanceTimersByTimeAsync(200);
    expect(onActivity).toHaveBeenCalledTimes(1);

    await handle.stop();
    expect(removeSpy).toHaveBeenCalledWith("loadedmetadata", expect.any(Function));
    expect(removeSpy).toHaveBeenCalledWith("playing", expect.any(Function));
    expect(closeMock).toHaveBeenCalledTimes(1);
  });
});
