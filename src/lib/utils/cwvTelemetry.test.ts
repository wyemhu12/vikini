import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearTelemetryBuffer,
  createStreamPerfTracker,
  getTelemetryBufferSnapshot,
  startCwvTelemetry,
  type CwvMetricEntry,
} from "./cwvTelemetry";

type ObserverCallback = (list: { getEntries: () => PerformanceEntry[] }) => void;

describe("cwvTelemetry (D4-F07)", () => {
  const createdObservers: Array<{
    type?: string;
    callback: ObserverCallback;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];

  beforeEach(() => {
    clearTelemetryBuffer();
    createdObservers.length = 0;

    class MockPerformanceObserver {
      static supportedEntryTypes = ["largest-contentful-paint", "layout-shift", "event"];
      private callback: ObserverCallback;
      disconnect = vi.fn();

      constructor(callback: ObserverCallback) {
        this.callback = callback;
      }

      observe(options?: PerformanceObserverInit) {
        createdObservers.push({
          type: options?.type,
          callback: this.callback,
          disconnect: this.disconnect,
        });
      }
    }

    vi.stubGlobal("PerformanceObserver", MockPerformanceObserver);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("no-ops cleanly when PerformanceObserver is unavailable", () => {
    vi.stubGlobal("PerformanceObserver", undefined);
    const cleanup = startCwvTelemetry();
    expect(() => cleanup()).not.toThrow();
    expect(getTelemetryBufferSnapshot()).toEqual([]);
  });

  it("aggregates LCP, session-window CLS (ignoring hadRecentInput), INP, and disconnects on cleanup", () => {
    const metrics: CwvMetricEntry[] = [];
    const dispatched: unknown[] = [];
    const onTelemetry = (evt: Event) => {
      dispatched.push((evt as CustomEvent).detail);
    };
    window.addEventListener("vikini:telemetry", onTelemetry);

    const cleanup = startCwvTelemetry({
      onMetric: (entry) => metrics.push(entry),
    });

    const lcpObs = createdObservers.find((o) => o.type === "largest-contentful-paint");
    const clsObs = createdObservers.find((o) => o.type === "layout-shift");
    const inpObs = createdObservers.find((o) => o.type === "event");

    lcpObs?.callback({
      getEntries: () => [{ startTime: 1200 }, { startTime: 2100 }] as unknown as PerformanceEntry[],
    });

    clsObs?.callback({
      getEntries: () =>
        [
          { startTime: 100, value: 0.04, hadRecentInput: false },
          { startTime: 500, value: 0.05, hadRecentInput: false },
          { startTime: 600, value: 0.5, hadRecentInput: true }, // ignored
          { startTime: 3000, value: 0.03, hadRecentInput: false }, // new session window
        ] as unknown as PerformanceEntry[],
    });

    inpObs?.callback({
      getEntries: () =>
        [
          { interactionId: 0, duration: 999 }, // ignored
          { interactionId: 1, duration: 120 },
          { interactionId: 1, duration: 180 },
          { interactionId: 2, duration: 90 },
        ] as unknown as PerformanceEntry[],
    });

    window.dispatchEvent(new Event("pagehide"));

    expect(metrics).toHaveLength(3);
    expect(metrics.find((m) => m.name === "LCP")).toMatchObject({ value: 2100, rating: "good" });
    expect(metrics.find((m) => m.name === "CLS")).toMatchObject({ value: 0.09, rating: "good" });
    expect(metrics.find((m) => m.name === "INP")).toMatchObject({ value: 180, rating: "good" });
    expect(dispatched).toHaveLength(3);

    cleanup();
    for (const observer of createdObservers) {
      expect(observer.disconnect).toHaveBeenCalledTimes(1);
    }
    window.removeEventListener("vikini:telemetry", onTelemetry);
  });

  it("computes TTFT, TTFT-thinking, and TPOT and caps ring buffer at 50 entries", () => {
    let t = 100;
    const tracker = createStreamPerfTracker({ model: "gemini-2.5-flash", now: () => t });
    expect(tracker.finish("complete")).toBeNull();

    tracker.markRequestStart();
    t = 140;
    tracker.markFirstThinking();
    t = 220;
    tracker.markToken();
    t = 260;
    tracker.markToken();
    t = 300;
    tracker.markToken();
    t = 320;
    const summary = tracker.finish("complete");

    expect(summary).toMatchObject({
      kind: "stream",
      ttftThinkingMs: 40,
      ttftMs: 120,
      tpotMs: 40,
      totalMs: 220,
      tokenChunks: 3,
      status: "complete",
      model: "gemini-2.5-flash",
    });

    for (let i = 0; i < 60; i++) {
      const item = createStreamPerfTracker({ now: () => i });
      item.markRequestStart();
      item.finish("complete");
    }
    expect(getTelemetryBufferSnapshot()).toHaveLength(50);
  });
});
