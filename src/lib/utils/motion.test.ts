import { describe, it, expect } from "vitest";
import {
  DURATION,
  EASE,
  TRANSITION,
  staggerDelay,
  reducedMotionTransition,
  getDisclosureMotionProps,
} from "./motion";

describe("motion design tokens & helpers (CT-6A-01, NP-5)", () => {
  it("keeps interactive UI durations crisp (<= 0.25s) and preserves legacy constants", () => {
    expect(DURATION.FAST).toBe(0.15);
    expect(DURATION.SNAPPY).toBe(0.2);
    expect(DURATION.NORMAL).toBe(0.25);
    expect(DURATION.SLOW).toBe(0.4);
    expect(DURATION.SLOWER).toBe(0.6);
    expect(DURATION.AMBIENT_CURSOR).toBe(0.8);
    expect(DURATION.AMBIENT_PULSE).toBe(1.25);
    expect(DURATION.AMBIENT_SLOW).toBe(2.0);
    expect(DURATION.AMBIENT_FLOAT).toBe(3.0);
    expect(DURATION.AMBIENT_SPIN).toBe(4.0);
  });

  it("exposes valid easing curves and transition presets", () => {
    expect(EASE.ENTER).toEqual([0.23, 1, 0.32, 1]);
    expect(EASE.EXIT).toEqual([0.23, 1, 0.32, 1]);
    expect(EASE.DRAWER).toEqual([0.32, 0.72, 0, 1]);
    expect(EASE.MOVE).toEqual([0.4, 0.0, 0.2, 1.0]);
    expect(EASE.LINEAR).toBe("linear");
    expect(EASE.SPRING).toEqual({ type: "spring", stiffness: 400, damping: 30 });
    expect(EASE.SPRING_SOFT).toEqual({ type: "spring", stiffness: 300, damping: 25 });

    expect(TRANSITION.FAST).toEqual({ duration: 0.15, ease: EASE.ENTER });
    expect(TRANSITION.NORMAL).toEqual({ duration: 0.25, ease: EASE.ENTER });
    expect(TRANSITION.SLOW).toEqual({ duration: 0.4, ease: EASE.MOVE });
    expect(TRANSITION.EXIT_FAST).toEqual({ duration: 0.15, ease: EASE.EXIT });
    expect(TRANSITION.EXIT_NORMAL).toEqual({ duration: 0.25, ease: EASE.EXIT });
    expect(TRANSITION.COLLAPSE).toEqual({ duration: 0.2, ease: EASE.MOVE });
    expect(TRANSITION.SPRING).toEqual(EASE.SPRING);
    expect(TRANSITION.SPRING_SOFT).toEqual(EASE.SPRING_SOFT);
  });

  it("computes bounded staggerDelay and guards invalid indices (NP-5)", () => {
    expect(staggerDelay(0)).toBe(0);
    expect(staggerDelay(1)).toBeCloseTo(0.04);
    expect(staggerDelay(3)).toBeCloseTo(0.12);
    expect(staggerDelay(20)).toBe(0.3);
    expect(staggerDelay(999)).toBe(0.3);
    expect(staggerDelay(2, 0.08, 0.4)).toBeCloseTo(0.16);
    expect(staggerDelay(10, 0.08, 0.4)).toBe(0.4);

    // Negative / non-finite boundaries
    expect(staggerDelay(-5)).toBe(0);
    expect(staggerDelay(-3)).toBe(0);
    expect(staggerDelay(Number.NaN)).toBe(0);
    expect(staggerDelay(Number.POSITIVE_INFINITY)).toBe(0);
    expect(staggerDelay(Number.NEGATIVE_INFINITY)).toBe(0);
  });

  it("returns instant 0-duration transition when reduced motion is enabled (NP-5)", () => {
    expect(reducedMotionTransition(true, TRANSITION.SPRING)).toEqual({ duration: 0 });
    expect(reducedMotionTransition(false, TRANSITION.SPRING)).toBe(TRANSITION.SPRING);
    expect(reducedMotionTransition(null, TRANSITION.EXIT_FAST)).toBe(TRANSITION.EXIT_FAST);
  });

  it("exposes asymmetric sub-300ms disclosure presets (TC-01)", () => {
    expect(DURATION.MICRO).toBe(0.12);
    expect(EASE.OUT_STRONG).toEqual([0.23, 1, 0.32, 1]);
    expect(TRANSITION.DISCLOSURE_OPEN).toEqual({ duration: 0.25, ease: EASE.OUT_STRONG });
    expect(TRANSITION.DISCLOSURE_CLOSE).toEqual({ duration: 0.2, ease: EASE.OUT_STRONG });
    expect(TRANSITION.DISCLOSURE_CONTENT_IN).toEqual({ duration: 0.2, ease: EASE.OUT_STRONG });
    expect(TRANSITION.DISCLOSURE_CONTENT_OUT).toEqual({ duration: 0.12, ease: EASE.OUT_STRONG });
    expect(TRANSITION.DRAWER_OPEN).toEqual({ duration: 0.25, ease: EASE.DRAWER });
    expect(TRANSITION.DRAWER_CLOSE).toEqual({ duration: 0.15, ease: EASE.DRAWER });
    expect(TRANSITION.DRAWER_CLOSE.duration).toBeLessThan(TRANSITION.DRAWER_OPEN.duration);
    expect(TRANSITION.REDUCED_FADE).toEqual({ duration: 0.12, ease: EASE.ENTER });

    expect(TRANSITION.DISCLOSURE_CLOSE.duration).toBeLessThan(TRANSITION.DISCLOSURE_OPEN.duration);
    expect(TRANSITION.DISCLOSURE_CONTENT_OUT.duration).toBeLessThan(
      TRANSITION.DISCLOSURE_CLOSE.duration
    );
    expect(TRANSITION.DISCLOSURE_OPEN.duration).toBeLessThan(0.3);
  });

  it("returns GPU-composited transform strings for normal motion and opacity-only for reduced motion (TC-01, NP-1)", () => {
    for (const flag of [false, null] as const) {
      const cfg = getDisclosureMotionProps(flag);
      expect(cfg.container.initial).toEqual({ height: 0 });
      expect(cfg.container.animate).toEqual({
        height: "auto",
        transition: TRANSITION.DISCLOSURE_OPEN,
      });
      expect(cfg.container.exit).toEqual({
        height: 0,
        transition: TRANSITION.DISCLOSURE_CLOSE,
      });

      expect(cfg.content.initial).toEqual({ opacity: 0, transform: "translateY(-6px)" });
      expect(cfg.content.animate).toEqual({
        opacity: 1,
        transform: "translateY(0px)",
        transition: TRANSITION.DISCLOSURE_CONTENT_IN,
      });
      expect(cfg.content.exit).toEqual({
        opacity: 0,
        transform: "translateY(-4px)",
        transition: TRANSITION.DISCLOSURE_CONTENT_OUT,
      });

      for (const state of [cfg.content.initial, cfg.content.animate, cfg.content.exit]) {
        expect("y" in state).toBe(false);
        expect("x" in state).toBe(false);
        expect("scale" in state).toBe(false);
      }
    }

    const reducedCfg = getDisclosureMotionProps(true);
    expect(reducedCfg.container.initial).toEqual({ height: "auto" });
    expect(reducedCfg.container.animate).toEqual({
      height: "auto",
      transition: { duration: 0 },
    });
    expect(reducedCfg.container.exit).toEqual({
      height: "auto",
      transition: { duration: 0 },
    });
    expect(reducedCfg.content.initial).toEqual({ opacity: 0 });
    expect(reducedCfg.content.animate).toEqual({
      opacity: 1,
      transition: TRANSITION.REDUCED_FADE,
    });
    expect(reducedCfg.content.exit).toEqual({
      opacity: 0,
      transition: TRANSITION.REDUCED_FADE,
    });
    for (const state of [
      reducedCfg.content.initial,
      reducedCfg.content.animate,
      reducedCfg.content.exit,
    ]) {
      expect("transform" in state).toBe(false);
    }
  });
});
