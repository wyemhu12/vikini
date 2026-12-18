// /lib/features/voice/audioStreamMonitor.ts
// Echo-free RMS activity monitors for WebRTC local microphone and remote AI audio streams.

export interface StreamRmsMonitorHandle {
  stop: () => Promise<void>;
}

const NOOP_HANDLE: StreamRmsMonitorHandle = {
  stop: async () => undefined,
};

export interface StartStreamRmsMonitorOptions {
  threshold?: number;
  intervalMs?: number;
  isMuted?: () => boolean;
  onActivity: () => void;
}

function computeRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    sumSq += s * s;
  }
  return Math.sqrt(sumSq / samples.length);
}

/**
 * Monitors RMS energy on a MediaStream using an AnalyserNode without connecting to
 * audioCtx.destination (zero echo/feedback). Returns a no-op handle if unsupported.
 */
export function startStreamRmsMonitor(
  stream: MediaStream,
  opts: StartStreamRmsMonitorOptions
): StreamRmsMonitorHandle {
  if (typeof window === "undefined" || typeof window.AudioContext === "undefined") {
    return NOOP_HANDLE;
  }

  let audioCtx: AudioContext | null = null;
  let sourceNode: MediaStreamAudioSourceNode | null = null;
  let analyser: AnalyserNode | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let stopped = false;

  try {
    audioCtx = new window.AudioContext();
    if (audioCtx.state === "suspended") {
      void audioCtx.resume().catch(() => undefined);
    }
    sourceNode = audioCtx.createMediaStreamSource(stream);
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 512;
    sourceNode.connect(analyser);

    const buffer = new Float32Array(analyser.fftSize);
    const threshold = opts.threshold ?? 0.015;
    const intervalMs = opts.intervalMs ?? 200;

    timer = setInterval(() => {
      if (stopped || !analyser || opts.isMuted?.()) return;
      if (audioCtx && audioCtx.state === "suspended") {
        void audioCtx.resume().catch(() => undefined);
      }
      analyser.getFloatTimeDomainData(buffer);
      if (computeRms(buffer) > threshold) {
        opts.onActivity();
      }
    }, intervalMs);
  } catch {
    if (timer) clearInterval(timer);
    if (sourceNode) {
      try {
        sourceNode.disconnect();
      } catch {
        // Ignore disconnect errors on partial init
      }
    }
    if (analyser) {
      try {
        analyser.disconnect();
      } catch {
        // Ignore disconnect errors on partial init
      }
    }
    if (audioCtx && audioCtx.state !== "closed") {
      void audioCtx.close().catch(() => undefined);
    }
    return NOOP_HANDLE;
  }

  const stop = async () => {
    if (stopped) return;
    stopped = true;
    if (timer) clearInterval(timer);
    timer = null;
    try {
      sourceNode?.disconnect();
    } catch {
      // Ignore already disconnected source
    }
    try {
      analyser?.disconnect();
    } catch {
      // Ignore already disconnected analyser
    }
    if (audioCtx && audioCtx.state !== "closed") {
      await audioCtx.close().catch(() => undefined);
    }
  };

  return { stop };
}

export interface StartRemoteAudioActivityMonitorOptions {
  getStream: () => MediaStream | null | undefined;
  audioElement: HTMLAudioElement | null;
  threshold?: number;
  pollIntervalMs?: number;
  onActivity: () => void;
}

/**
 * Waits for a WebRTC remote MediaStream to attach (from transport or audioElement.srcObject)
 * and monitors its audio energy to detect when the AI is actively speaking.
 */
export function startRemoteAudioActivityMonitor(
  opts: StartRemoteAudioActivityMonitorOptions
): StreamRmsMonitorHandle {
  let inner: StreamRmsMonitorHandle | null = null;
  let attachedStream: MediaStream | null = null;
  let stopped = false;

  const tryAttach = () => {
    if (stopped) return;
    const candidate = opts.getStream() ?? null;
    if (!candidate || candidate === attachedStream) return;
    const previous = inner;
    attachedStream = candidate;
    inner = startStreamRmsMonitor(candidate, {
      threshold: opts.threshold ?? 0.008,
      onActivity: opts.onActivity,
    });
    if (previous) void previous.stop();
  };

  const pollTimer = setInterval(tryAttach, opts.pollIntervalMs ?? 500);
  opts.audioElement?.addEventListener("loadedmetadata", tryAttach);
  opts.audioElement?.addEventListener("playing", tryAttach);
  tryAttach();

  return {
    stop: async () => {
      if (stopped) return;
      stopped = true;
      clearInterval(pollTimer);
      opts.audioElement?.removeEventListener("loadedmetadata", tryAttach);
      opts.audioElement?.removeEventListener("playing", tryAttach);
      const handle = inner;
      inner = null;
      attachedStream = null;
      if (handle) await handle.stop();
    },
  };
}
