import { logger } from "@/lib/utils/logger";

export type CwvMetricName = "LCP" | "INP" | "CLS";
export type MetricRating = "good" | "needs-improvement" | "poor";

export interface CwvMetricEntry {
  kind: "cwv";
  name: CwvMetricName;
  value: number;
  rating: MetricRating;
  timestamp: number;
}

export interface StreamPerfEntry {
  kind: "stream";
  ttftMs: number | null;
  ttftThinkingMs: number | null;
  tpotMs: number | null;
  totalMs: number;
  tokenChunks: number;
  status: "complete" | "aborted" | "error";
  model?: string;
  timestamp: number;
}

export type VikiniTelemetryEntry = CwvMetricEntry | StreamPerfEntry;

const MAX_TELEMETRY_BUFFER_SIZE = 50;
const telemetryBuffer: VikiniTelemetryEntry[] = [];

function recordTelemetry(entry: VikiniTelemetryEntry): void {
  telemetryBuffer.push(entry);
  if (telemetryBuffer.length > MAX_TELEMETRY_BUFFER_SIZE) {
    telemetryBuffer.splice(0, telemetryBuffer.length - MAX_TELEMETRY_BUFFER_SIZE);
  }
  logger.debug?.("[cwvTelemetry]", entry);
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    try {
      window.dispatchEvent(new CustomEvent("vikini:telemetry", { detail: entry }));
    } catch {
      // Ignore environments without CustomEvent construction support
    }
  }
}

function classifyMetric(name: CwvMetricName, value: number): MetricRating {
  if (name === "LCP") {
    if (value <= 2500) return "good";
    if (value <= 4000) return "needs-improvement";
    return "poor";
  }
  if (name === "INP") {
    if (value <= 200) return "good";
    if (value <= 500) return "needs-improvement";
    return "poor";
  }
  if (value <= 0.1) return "good";
  if (value <= 0.25) return "needs-improvement";
  return "poor";
}

interface LayoutShiftLike extends PerformanceEntry {
  value?: number;
  hadRecentInput?: boolean;
}

interface EventTimingLike extends PerformanceEntry {
  interactionId?: number;
  duration: number;
}

export function getTelemetryBufferSnapshot(): readonly VikiniTelemetryEntry[] {
  return telemetryBuffer.slice();
}

export function clearTelemetryBuffer(): void {
  telemetryBuffer.length = 0;
}

/**
 * Starts browser-native PerformanceObserver tracking for LCP, CLS (session windows), and INP.
 * Uses zero external dependencies and no-ops safely when PerformanceObserver is unavailable.
 */
export function startCwvTelemetry(options?: {
  onMetric?: (entry: CwvMetricEntry) => void;
}): () => void {
  if (
    typeof window === "undefined" ||
    typeof PerformanceObserver === "undefined" ||
    !Array.isArray(PerformanceObserver.supportedEntryTypes)
  ) {
    return () => {};
  }

  const supported = new Set(PerformanceObserver.supportedEntryTypes);
  const observers: PerformanceObserver[] = [];

  const emitMetric = (name: CwvMetricName, rawValue: number) => {
    const value = name === "CLS" ? Math.round(rawValue * 10000) / 10000 : Math.round(rawValue);
    const entry: CwvMetricEntry = {
      kind: "cwv",
      name,
      value,
      rating: classifyMetric(name, value),
      timestamp: Date.now(),
    };
    recordTelemetry(entry);
    options?.onMetric?.(entry);
  };

  let lastLcpValue = 0;
  let hasLcp = false;
  if (supported.has("largest-contentful-paint")) {
    const lcpObserver = new PerformanceObserver((list) => {
      const entries = list.getEntries();
      const latest = entries[entries.length - 1];
      if (!latest) return;
      lastLcpValue = latest.startTime;
      hasLcp = true;
    });
    lcpObserver.observe({ type: "largest-contentful-paint", buffered: true });
    observers.push(lcpObserver);
  }

  let clsMaxValue = 0;
  let clsSessionValue = 0;
  let clsFirstTimestamp = -1;
  let clsLastTimestamp = -1;
  if (supported.has("layout-shift")) {
    const clsObserver = new PerformanceObserver((list) => {
      for (const rawEntry of list.getEntries()) {
        const entry = rawEntry as LayoutShiftLike;
        if (entry.hadRecentInput) continue;
        const shiftValue = typeof entry.value === "number" ? entry.value : 0;
        if (shiftValue <= 0) continue;

        const withinSessionGap =
          clsLastTimestamp >= 0 && entry.startTime - clsLastTimestamp <= 1000;
        const withinSessionMax =
          clsFirstTimestamp >= 0 && entry.startTime - clsFirstTimestamp <= 5000;

        if (withinSessionGap && withinSessionMax) {
          clsSessionValue += shiftValue;
        } else {
          clsSessionValue = shiftValue;
          clsFirstTimestamp = entry.startTime;
        }
        clsLastTimestamp = entry.startTime;
        if (clsSessionValue > clsMaxValue) {
          clsMaxValue = clsSessionValue;
        }
      }
    });
    clsObserver.observe({ type: "layout-shift", buffered: true });
    observers.push(clsObserver);
  }

  const inpByInteraction = new Map<number, number>();
  if (supported.has("event")) {
    const inpObserver = new PerformanceObserver((list) => {
      for (const rawEntry of list.getEntries()) {
        const entry = rawEntry as EventTimingLike;
        const interactionId = entry.interactionId ?? 0;
        if (interactionId <= 0) continue;
        const prev = inpByInteraction.get(interactionId) ?? 0;
        if (entry.duration > prev) {
          inpByInteraction.set(interactionId, entry.duration);
        }
      }
    });
    inpObserver.observe({
      type: "event",
      buffered: true,
      durationThreshold: 16,
    } as PerformanceObserverInit);
    observers.push(inpObserver);
  }

  let flushed = false;
  const flushMetrics = () => {
    if (flushed) return;
    flushed = true;
    if (hasLcp) {
      emitMetric("LCP", lastLcpValue);
    }
    if (supported.has("layout-shift")) {
      emitMetric("CLS", clsMaxValue);
    }
    if (inpByInteraction.size > 0) {
      let worstInp = 0;
      for (const duration of inpByInteraction.values()) {
        if (duration > worstInp) worstInp = duration;
      }
      emitMetric("INP", worstInp);
    }
  };

  const onVisibilityChange = () => {
    if (typeof document !== "undefined" && document.visibilityState === "hidden") {
      flushMetrics();
    }
  };

  const onPageHide = () => {
    flushMetrics();
  };

  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onVisibilityChange);
  }
  window.addEventListener("pagehide", onPageHide);

  return () => {
    for (const observer of observers) {
      observer.disconnect();
    }
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", onVisibilityChange);
    }
    window.removeEventListener("pagehide", onPageHide);
  };
}

export interface StreamPerfTracker {
  markRequestStart: () => void;
  markFirstThinking: () => void;
  markToken: () => void;
  finish: (status: "complete" | "aborted" | "error") => StreamPerfEntry | null;
}

export function createStreamPerfTracker(meta?: {
  model?: string;
  now?: () => number;
}): StreamPerfTracker {
  const clock =
    meta?.now ?? (() => (typeof performance !== "undefined" ? performance.now() : Date.now()));

  let startedAt: number | null = null;
  let firstThinkingAt: number | null = null;
  let firstTokenAt: number | null = null;
  let lastTokenAt: number | null = null;
  let tokenChunks = 0;
  let finished = false;

  return {
    markRequestStart: () => {
      if (startedAt === null) startedAt = clock();
    },
    markFirstThinking: () => {
      if (firstThinkingAt === null) firstThinkingAt = clock();
    },
    markToken: () => {
      const now = clock();
      if (firstTokenAt === null) firstTokenAt = now;
      lastTokenAt = now;
      tokenChunks += 1;
    },
    finish: (status) => {
      if (finished || startedAt === null) return null;
      finished = true;
      const endedAt = clock();
      const ttftMs =
        firstTokenAt !== null ? Math.max(0, Math.round(firstTokenAt - startedAt)) : null;
      const ttftThinkingMs =
        firstThinkingAt !== null ? Math.max(0, Math.round(firstThinkingAt - startedAt)) : null;
      const tpotMs =
        tokenChunks > 1 && firstTokenAt !== null && lastTokenAt !== null
          ? Math.max(0, Math.round((lastTokenAt - firstTokenAt) / (tokenChunks - 1)))
          : null;

      const entry: StreamPerfEntry = {
        kind: "stream",
        ttftMs,
        ttftThinkingMs,
        tpotMs,
        totalMs: Math.max(0, Math.round(endedAt - startedAt)),
        tokenChunks,
        status,
        ...(meta?.model ? { model: meta.model } : {}),
        timestamp: Date.now(),
      };
      recordTelemetry(entry);
      return entry;
    },
  };
}
