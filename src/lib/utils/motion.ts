import type { TargetAndTransition, Transition } from "framer-motion";

// Duration constants (seconds)
export const DURATION = {
  MICRO: 0.12,
  FAST: 0.15,
  SNAPPY: 0.2,
  NORMAL: 0.25,
  SLOW: 0.4,
  SLOWER: 0.6,
  AMBIENT_CURSOR: 0.8,
  AMBIENT_PULSE: 1.25,
  AMBIENT_SLOW: 2.0,
  AMBIENT_FLOAT: 3.0,
  AMBIENT_SPIN: 4.0,
} as const;

// Easing presets
export const EASE = {
  ENTER: [0.23, 1, 0.32, 1] as const, // strong easeOut - for elements entering
  EXIT: [0.23, 1, 0.32, 1] as const, // strong easeOut - for elements leaving (fast start)
  OUT_STRONG: [0.23, 1, 0.32, 1] as const, // strong easeOut - responsive disclosure curve
  DRAWER: [0.32, 0.72, 0, 1] as const, // iOS-like drawer curve
  MOVE: [0.4, 0.0, 0.2, 1.0] as const, // easeInOut - for moving elements
  LINEAR: "linear" as const,
  SPRING: { type: "spring" as const, stiffness: 400, damping: 30 },
  SPRING_SOFT: { type: "spring" as const, stiffness: 300, damping: 25 },
} as const;

// Transition presets
export const TRANSITION = {
  FAST: { duration: DURATION.FAST, ease: EASE.ENTER },
  NORMAL: { duration: DURATION.NORMAL, ease: EASE.ENTER },
  SLOW: { duration: DURATION.SLOW, ease: EASE.MOVE },
  EXIT_FAST: { duration: DURATION.FAST, ease: EASE.EXIT },
  EXIT_NORMAL: { duration: DURATION.NORMAL, ease: EASE.EXIT },
  COLLAPSE: { duration: DURATION.SNAPPY, ease: EASE.MOVE },
  DISCLOSURE_OPEN: { duration: DURATION.NORMAL, ease: EASE.OUT_STRONG },
  DISCLOSURE_CLOSE: { duration: DURATION.SNAPPY, ease: EASE.OUT_STRONG },
  DISCLOSURE_CONTENT_IN: { duration: DURATION.SNAPPY, ease: EASE.OUT_STRONG },
  DISCLOSURE_CONTENT_OUT: { duration: DURATION.MICRO, ease: EASE.OUT_STRONG },
  DRAWER_OPEN: { duration: DURATION.NORMAL, ease: EASE.DRAWER },
  DRAWER_CLOSE: { duration: DURATION.FAST, ease: EASE.DRAWER },
  REDUCED_FADE: { duration: DURATION.MICRO, ease: EASE.ENTER },
  SPRING: EASE.SPRING,
  SPRING_SOFT: EASE.SPRING_SOFT,
} as const satisfies Record<string, Transition>;

export function staggerDelay(index: number, step = 0.04, maxDelay = 0.3): number {
  if (!Number.isFinite(index) || index <= 0) return 0;
  return Math.min(index * step, maxDelay);
}

export function reducedMotionTransition(
  reduced: boolean | null,
  transition: Transition
): Transition {
  return reduced ? { duration: 0 } : transition;
}

export interface DisclosureMotionConfig {
  container: {
    initial: TargetAndTransition;
    animate: TargetAndTransition;
    exit: TargetAndTransition;
  };
  content: {
    initial: TargetAndTransition;
    animate: TargetAndTransition;
    exit: TargetAndTransition;
  };
}

/**
 * Asymmetric GPU-composited motion presets for collapsible disclosures.
 * Uses full `transform` strings to stay on compositor and removes movement under reduced motion.
 */
export function getDisclosureMotionProps(reduced: boolean | null): DisclosureMotionConfig {
  if (reduced) {
    return {
      container: {
        initial: { height: "auto" },
        animate: {
          height: "auto",
          transition: reducedMotionTransition(true, TRANSITION.DISCLOSURE_OPEN),
        },
        exit: {
          height: "auto",
          transition: reducedMotionTransition(true, TRANSITION.DISCLOSURE_CLOSE),
        },
      },
      content: {
        initial: { opacity: 0 },
        animate: { opacity: 1, transition: TRANSITION.REDUCED_FADE },
        exit: { opacity: 0, transition: TRANSITION.REDUCED_FADE },
      },
    };
  }

  return {
    container: {
      initial: { height: 0 },
      animate: { height: "auto", transition: TRANSITION.DISCLOSURE_OPEN },
      exit: { height: 0, transition: TRANSITION.DISCLOSURE_CLOSE },
    },
    content: {
      initial: { opacity: 0, transform: "translateY(-6px)" },
      animate: {
        opacity: 1,
        transform: "translateY(0px)",
        transition: TRANSITION.DISCLOSURE_CONTENT_IN,
      },
      exit: {
        opacity: 0,
        transform: "translateY(-4px)",
        transition: TRANSITION.DISCLOSURE_CONTENT_OUT,
      },
    },
  };
}
