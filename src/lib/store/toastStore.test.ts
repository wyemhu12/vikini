import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { useToastStore, toast, computeToastDuration, MAX_VISIBLE_TOASTS } from "./toastStore";

describe("toastStore — timer lifecycle, pause/resume & invariants", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useToastStore.getState().clearAllToasts();
  });

  afterEach(() => {
    useToastStore.getState().clearAllToasts();
    vi.useRealTimers();
  });

  it("auto-dismisses a normal toast after its duration", () => {
    toast.success("Saved", 3000);
    expect(useToastStore.getState().toasts).toHaveLength(1);

    vi.advanceTimersByTime(2999);
    expect(useToastStore.getState().toasts).toHaveLength(1);

    vi.advanceTimersByTime(1);
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });

  it("pauses on hover and resumes for only the remaining time", () => {
    const id = useToastStore.getState().addToast("Hello", "info", 5000);

    vi.advanceTimersByTime(2000);
    useToastStore.getState().pauseToast(id);

    // Must NOT expire while hovered even well past original duration
    vi.advanceTimersByTime(10_000);
    expect(useToastStore.getState().toasts).toHaveLength(1);

    // Resume: should expire after the remaining 3000ms
    useToastStore.getState().resumeToast(id);
    vi.advanceTimersByTime(2999);
    expect(useToastStore.getState().toasts).toHaveLength(1);

    vi.advanceTimersByTime(1);
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });

  it("Negative Probe #3a: does not dismiss toasts while tab is hidden (visibilityPaused)", () => {
    useToastStore.getState().addToast("Before hide", "info", 5000);
    vi.advanceTimersByTime(1000);

    useToastStore.getState().setVisibilityPaused(true);
    vi.advanceTimersByTime(10_000);
    expect(useToastStore.getState().toasts).toHaveLength(1);

    useToastStore.getState().setVisibilityPaused(false);
    vi.advanceTimersByTime(3999);
    expect(useToastStore.getState().toasts).toHaveLength(1);

    vi.advanceTimersByTime(1);
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });

  it("Negative Probe #3b: addToast while visibilityPaused=true does not schedule timer until visible", () => {
    useToastStore.getState().setVisibilityPaused(true);
    useToastStore.getState().addToast("Background error", "error", 5000);

    vi.advanceTimersByTime(20_000);
    expect(useToastStore.getState().toasts).toHaveLength(1);

    useToastStore.getState().setVisibilityPaused(false);
    vi.advanceTimersByTime(4999);
    expect(useToastStore.getState().toasts).toHaveLength(1);

    vi.advanceTimersByTime(1);
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });

  it("Negative Probe #3c: setVisibilityPaused(false) does not resume a toast that is hover-paused", () => {
    const id = useToastStore.getState().addToast("Hovered", "warning", 5000);
    useToastStore.getState().pauseToast(id);
    useToastStore.getState().setVisibilityPaused(true);
    useToastStore.getState().setVisibilityPaused(false);

    vi.advanceTimersByTime(10_000);
    expect(useToastStore.getState().toasts).toHaveLength(1);
  });

  it("Negative Probe #3d: sticky toast (duration <= 0) survives pauseToast -> resumeToast", () => {
    const id = useToastStore.getState().addToast("Sticky", "info", 0);
    useToastStore.getState().pauseToast(id);
    useToastStore.getState().resumeToast(id);
    useToastStore.getState().setVisibilityPaused(true);
    useToastStore.getState().setVisibilityPaused(false);

    vi.advanceTimersByTime(60_000);
    expect(useToastStore.getState().toasts).toHaveLength(1);
  });

  it("safely ignores pauseToast/resumeToast/removeToast on unknown ids", () => {
    expect(() => {
      useToastStore.getState().pauseToast("missing");
      useToastStore.getState().resumeToast("missing");
      useToastStore.getState().removeToast("missing");
    }).not.toThrow();
  });

  it("computes dynamic reading-time durations with error bonus, action floor, cap, and overrides", () => {
    const words = (count: number) => Array.from({ length: count }, (_, i) => `w${i}`).join(" ");

    expect(computeToastDuration("Saved", "success")).toBe(4000);
    expect(computeToastDuration(words(9), "info")).toBe(4000);
    expect(computeToastDuration(words(10), "warning")).toBe(5000);
    expect(computeToastDuration(words(25), "success")).toBe(6000);

    // Error bonus (+1000ms)
    expect(computeToastDuration("Failed", "error")).toBe(5000);
    expect(computeToastDuration(words(20), "error")).toBe(7000);

    // Action floor (7000ms minimum)
    const noop = () => {};
    expect(
      computeToastDuration("Deleted", "success", { action: { label: "Undo", onClick: noop } })
    ).toBe(7000);
    expect(
      computeToastDuration(words(40), "error", { action: { label: "Retry", onClick: noop } })
    ).toBe(9000);

    // Auto cap (10_000ms)
    expect(computeToastDuration(words(100), "error")).toBe(10_000);

    // Explicit numeric overrides are honored verbatim (no clamping)
    expect(computeToastDuration(words(100), "error", { duration: 15_000 })).toBe(15_000);
    expect(computeToastDuration("Sticky", "info", { duration: 0 })).toBe(0);

    toast.success("Custom short", 2500);
    expect(useToastStore.getState().toasts[0]?.duration).toBe(2500);
    vi.advanceTimersByTime(2499);
    expect(useToastStore.getState().toasts).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });

  it("deduplicates identical non-action toasts, increments repeat count, and resets timer without altering different types or actions", () => {
    const firstId = toast.error("Network error");
    expect(useToastStore.getState().toasts[0]?.count).toBe(1);
    vi.advanceTimersByTime(4000);

    const secondId = toast.error("Network error");
    expect(secondId).toBe(firstId);
    expect(useToastStore.getState().toasts).toHaveLength(1);
    expect(useToastStore.getState().toasts[0]?.count).toBe(2);

    toast.error("Network error");
    expect(useToastStore.getState().toasts[0]?.count).toBe(3);

    // Timer was reset to full 5000ms error duration
    vi.advanceTimersByTime(4999);
    expect(useToastStore.getState().toasts).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(useToastStore.getState().toasts).toHaveLength(0);

    // Same message with different type creates 2 distinct toasts
    toast.info("Status update");
    toast.error("Status update");
    expect(useToastStore.getState().toasts).toHaveLength(2);

    // Action toasts are never deduped so distinct callbacks are preserved
    const firstUndo = vi.fn();
    const secondUndo = vi.fn();
    const a1 = toast.info("Item deleted", { action: { label: "Undo", onClick: firstUndo } });
    useToastStore.getState().clearAllToasts();
    const id1 = toast.info("Item deleted", { action: { label: "Undo", onClick: firstUndo } });
    const id2 = toast.info("Item deleted", { action: { label: "Undo", onClick: secondUndo } });
    expect(a1).not.toBe("");
    expect(id2).not.toBe(id1);
    expect(useToastStore.getState().toasts).toHaveLength(2);
    expect(useToastStore.getState().toasts.every((t) => t.count === 1)).toBe(true);
  });

  it("enforces MAX_VISIBLE_TOASTS cap with smart eviction and clears evicted timers", () => {
    expect(MAX_VISIBLE_TOASTS).toBe(3);

    const t1 = toast.info("First", 4000);
    const t2 = toast.info("Second", 4000);
    const t3 = toast.info("Third", 4000);
    const t4 = toast.info("Fourth", 4000);

    expect(useToastStore.getState().toasts.map((t) => t.id)).toEqual([t2, t3, t4]);
    expect(t1).not.toBe(t2);

    // Evicting hovered toast is avoided when an unpaused toast exists
    useToastStore.getState().clearAllToasts();
    const h1 = toast.info("Hovered 1", 4000);
    const u2 = toast.info("Unpaused 2", 4000);
    toast.info("Unpaused 3", 4000);
    useToastStore.getState().pauseToast(h1);
    toast.info("Unpaused 4", 4000);

    const remainingIds = useToastStore.getState().toasts.map((t) => t.id);
    expect(remainingIds).toContain(h1);
    expect(remainingIds).not.toContain(u2);
    expect(remainingIds).toHaveLength(3);

    // Sticky-only stack still enforces hard cap of 3 (evicts oldest)
    useToastStore.getState().clearAllToasts();
    const s1 = toast.info("Sticky 1", 0);
    const s2 = toast.info("Sticky 2", 0);
    const s3 = toast.info("Sticky 3", 0);
    const s4 = toast.info("Sticky 4", 0);
    expect(useToastStore.getState().toasts.map((t) => t.id)).toEqual([s2, s3, s4]);
    expect(s1).not.toBe(s2);
  });
});
