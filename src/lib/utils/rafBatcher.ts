/**
 * Lightweight requestAnimationFrame accumulator for coalescing rapid text deltas (D4-F02).
 * Falls back cleanly to a 16ms timeout when RAF is unavailable (e.g. non-browser test hosts).
 */

export interface RafTextAccumulator {
  push: (delta: string) => void;
  flush: () => void;
  cancel: () => void;
}

export function createRafTextAccumulator(
  onFlush: (accumulatedDelta: string) => void
): RafTextAccumulator {
  let pending = "";
  let rafId: number | null = null;
  let timerId: ReturnType<typeof setTimeout> | null = null;

  const clearScheduled = () => {
    if (rafId !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  };

  const emitPending = () => {
    if (!pending) return;
    const chunk = pending;
    pending = "";
    onFlush(chunk);
  };

  const flush = () => {
    clearScheduled();
    emitPending();
  };

  const push = (delta: string) => {
    if (!delta) return;
    pending += delta;
    if (rafId !== null || timerId !== null) return;
    if (typeof requestAnimationFrame === "function") {
      rafId = requestAnimationFrame(() => {
        rafId = null;
        emitPending();
      });
    } else {
      timerId = setTimeout(() => {
        timerId = null;
        emitPending();
      }, 16);
    }
  };

  const cancel = () => {
    clearScheduled();
    pending = "";
  };

  return { push, flush, cancel };
}
