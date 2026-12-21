"use client";

import React from "react";
import { AnimatePresence, motion, useReducedMotion, type TargetAndTransition } from "framer-motion";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { DURATION, EASE, TRANSITION } from "@/lib/utils/motion";

export type IconSwapVariant = "pop" | "check" | "slide";

export interface IconSwapProps {
  stateKey: string;
  variant?: IconSwapVariant;
  className?: string;
  children: React.ReactNode;
}

interface SwapStates {
  initial: TargetAndTransition;
  animate: TargetAndTransition;
  exit: TargetAndTransition;
}

const SWAP_STATES: Record<IconSwapVariant, SwapStates> = {
  pop: {
    initial: { opacity: 0, transform: "scale(0.65)" },
    animate: { opacity: 1, transform: "scale(1)" },
    exit: { opacity: 0, transform: "scale(0.65)" },
  },
  check: {
    initial: { opacity: 0, transform: "scale(0.6) rotate(-12deg)" },
    animate: { opacity: 1, transform: "scale(1) rotate(0deg)" },
    exit: { opacity: 0, transform: "scale(0.6) rotate(12deg)" },
  },
  slide: {
    initial: { opacity: 0, transform: "scale(0.85) translateX(-3px)" },
    animate: { opacity: 1, transform: "scale(1) translateX(0px)" },
    exit: { opacity: 0, transform: "scale(0.85) translateX(3px)" },
  },
};

const REDUCED_SWAP_STATES: SwapStates = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
};

const SWAP_TRANSITION = { duration: DURATION.FAST, ease: EASE.OUT_STRONG };

/**
 * GPU-composited state-swap wrapper for Lucide icons.
 * Uses full `transform` strings (never shorthand `scale`/`x`/`rotate`) and respects reduced motion.
 */
export function IconSwap({ stateKey, variant = "pop", className, children }: IconSwapProps) {
  const reduced = useReducedMotion();
  const states = reduced ? REDUCED_SWAP_STATES : SWAP_STATES[variant];
  const transition = reduced ? TRANSITION.REDUCED_FADE : SWAP_TRANSITION;

  return (
    <span
      aria-hidden="true"
      className={cn("relative inline-flex items-center justify-center", className)}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={stateKey}
          initial={states.initial}
          animate={states.animate}
          exit={states.exit}
          transition={transition}
          className="inline-flex items-center justify-center"
        >
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

export interface CopyIconMorphProps {
  copied: boolean;
  className?: string;
  copyClassName?: string;
  checkClassName?: string;
}

/**
 * Morphs a Lucide `Copy` icon into a `Check` icon with semantic success color.
 */
export function CopyIconMorph({
  copied,
  className = "w-4 h-4",
  copyClassName,
  checkClassName = "text-(--success)",
}: CopyIconMorphProps) {
  return (
    <IconSwap stateKey={copied ? "copied" : "copy"} variant="check">
      {copied ? (
        <Check aria-hidden="true" className={cn(className, checkClassName)} />
      ) : (
        <Copy aria-hidden="true" className={cn(className, copyClassName)} />
      )}
    </IconSwap>
  );
}
