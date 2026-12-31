import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createPerformanceMonitor } from "./performance";
import { setErrorTracker, setLogCorrelationProvider } from "./logger";

describe("PerformanceMonitor (D9-F01, D9-F06)", () => {
  const originalNodeEnv = process.env.NODE_ENV;

  function setNodeEnv(value: string) {
    Object.defineProperty(process.env, "NODE_ENV", {
      value,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    setLogCorrelationProvider(() => ({ requestId: "req-perf-1" }));
  });

  afterEach(() => {
    vi.useRealTimers();
    setErrorTracker(null);
    setLogCorrelationProvider(null);
    if (originalNodeEnv !== undefined) {
      setNodeEnv(originalNodeEnv);
    }
  });

  it("anonymizes userId email and attaches requestId on slow non-streaming requests", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const monitor = createPerformanceMonitor("/api/test", "GET", "alice@example.com");
      vi.advanceTimersByTime(1500);
      monitor.end(200);

      expect(warnSpy).toHaveBeenCalledTimes(1);
      const serialized = JSON.stringify(warnSpy.mock.calls[0]);
      expect(serialized).not.toContain("alice@example.com");
      expect(serialized).toMatch(/usr_[0-9a-f]{16}/);
      expect(serialized).toContain("req-perf-1");
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("never triggers perfLogger.error or errorTracker for 200 SSE streams lasting 25_000ms", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const tracker = vi.fn();
    setErrorTracker(tracker);
    setNodeEnv("production");

    try {
      const monitor = createPerformanceMonitor("/api/chat-stream", "POST", "alice@example.com");
      vi.advanceTimersByTime(25_000);
      monitor.end(200, { streaming: true, ttftMs: 420 });

      expect(errorSpy).not.toHaveBeenCalled();
      expect(tracker).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();

      // Very slow TTFT (>= 5000ms) warns without firing errorTracker
      const slowTtftMonitor = createPerformanceMonitor(
        "/api/chat-stream",
        "POST",
        "alice@example.com"
      );
      vi.advanceTimersByTime(25_000);
      slowTtftMonitor.end(200, { streaming: true, ttftMs: 6_200 });

      expect(errorSpy).not.toHaveBeenCalled();
      expect(tracker).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledTimes(1);
      const warnPayload = JSON.parse(String(warnSpy.mock.calls[0]?.[0])) as Record<string, unknown>;
      expect(warnPayload.level).toBe("WARN");
      expect(warnPayload.requestId).toBe("req-perf-1");
      expect(JSON.stringify(warnPayload)).not.toContain("alice@example.com");

      // Non-streaming 500 lasting 6_000ms still logs error
      const failMonitor = createPerformanceMonitor("/api/chat-stream", "POST", "alice@example.com");
      vi.advanceTimersByTime(6_000);
      failMonitor.end(500, { streaming: false });
      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(tracker).toHaveBeenCalledTimes(1);
    } finally {
      errorSpy.mockRestore();
      warnSpy.mockRestore();
      infoSpy.mockRestore();
    }
  });
});
