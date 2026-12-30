import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRafTextAccumulator } from "./rafBatcher";

describe("createRafTextAccumulator (D4-F02)", () => {
  let rafCallbacks: Map<number, FrameRequestCallback>;
  let nextRafId: number;

  beforeEach(() => {
    rafCallbacks = new Map();
    nextRafId = 1;
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      const id = nextRafId++;
      rafCallbacks.set(id, cb);
      return id;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => {
      rafCallbacks.delete(id);
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("coalesces multiple pushes in the same animation frame into one flush", () => {
    const onFlush = vi.fn();
    const acc = createRafTextAccumulator(onFlush);

    acc.push("");
    acc.push("A");
    acc.push("B");
    acc.push("C");

    expect(onFlush).not.toHaveBeenCalled();
    expect(rafCallbacks.size).toBe(1);

    const entry = Array.from(rafCallbacks.entries())[0];
    if (entry) {
      rafCallbacks.delete(entry[0]);
      entry[1](16);
    }
    expect(onFlush).toHaveBeenCalledTimes(1);
    expect(onFlush).toHaveBeenCalledWith("ABC");
    expect(rafCallbacks.size).toBe(0);
  });

  it("flushes pending text synchronously before phase transition and ignores empty flushes", () => {
    const onFlush = vi.fn();
    const acc = createRafTextAccumulator(onFlush);

    acc.flush();
    expect(onFlush).not.toHaveBeenCalled();

    acc.push("thought-1 ");
    acc.push("thought-2");
    acc.flush();

    expect(onFlush).toHaveBeenCalledTimes(1);
    expect(onFlush).toHaveBeenCalledWith("thought-1 thought-2");
    expect(rafCallbacks.size).toBe(0);
  });

  it("cancels scheduled frame and drops buffered text on cancel()", () => {
    const onFlush = vi.fn();
    const acc = createRafTextAccumulator(onFlush);

    acc.push("stale-chunk");
    expect(rafCallbacks.size).toBe(1);

    acc.cancel();
    expect(rafCallbacks.size).toBe(0);

    acc.flush();
    expect(onFlush).not.toHaveBeenCalled();
  });

  it("falls back to setTimeout when requestAnimationFrame is unavailable", () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", undefined);
    vi.stubGlobal("cancelAnimationFrame", undefined);

    const onFlush = vi.fn();
    const acc = createRafTextAccumulator(onFlush);
    acc.push("x");
    acc.push("y");
    expect(onFlush).not.toHaveBeenCalled();

    vi.advanceTimersByTime(16);
    expect(onFlush).toHaveBeenCalledTimes(1);
    expect(onFlush).toHaveBeenCalledWith("xy");
  });
});
