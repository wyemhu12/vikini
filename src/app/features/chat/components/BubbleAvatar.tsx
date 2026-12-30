// /app/features/chat/components/BubbleAvatar.tsx
"use client";

import React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Sparkles } from "lucide-react";
import { useLanguage } from "../hooks/useLanguage";
import { ModelAvatar } from "./ModelAvatar";
import { EASE, DURATION, TRANSITION, reducedMotionTransition } from "@/lib/utils/motion";

export const BREATHING_CYCLE_DURATION = DURATION.AMBIENT_SLOW;

export interface BubbleAvatarProps {
  isBot: boolean;
  isLoading?: boolean;
  isStreaming?: boolean;
  isStreamThinking?: boolean;
  modelName?: string;
  /** Human-readable model name (legacy/retired ids resolved) for the tooltip. */
  modelLabel?: string;
  /** "sm" (24px) sits inline with the model name above an assistant message. */
  size?: "sm" | "md";
}

export const BubbleAvatar = React.memo(function BubbleAvatar({
  isBot,
  isLoading = false,
  isStreaming = false,
  isStreamThinking = false,
  modelName,
  modelLabel,
  size = "md",
}: BubbleAvatarProps) {
  const title = modelLabel || modelName || "AI";
  const { t } = useLanguage();
  const shouldReduce = useReducedMotion();

  const isActivelyThinking = Boolean(isStreaming && isStreamThinking);

  // 4-state Precedence: isLoading > (isStreaming && isStreamThinking) > isStreaming > idle
  const state: "loading" | "thinking" | "streaming" | "idle" = isLoading
    ? "loading"
    : isActivelyThinking
      ? "thinking"
      : isStreaming
        ? "streaming"
        : "idle";

  return (
    <div
      data-state={isBot ? state : undefined}
      className={`relative flex ${size === "sm" ? "h-6 w-6 rounded-md" : "h-8 w-8 rounded-lg"} shrink-0 select-none items-center justify-center border text-xs font-black tracking-tighter shadow-sm overflow-hidden transition-[border-color,background-color,box-shadow] duration-200 ${
        isBot
          ? isLoading
            ? "border-(--accent)/30 bg-(--accent)/10 shadow-[0_0_15px_color-mix(in_oklab,var(--accent)_15%,transparent)]"
            : isActivelyThinking
              ? "border-(--accent)/40 bg-(--surface) text-(--text) shadow-[0_0_15px_color-mix(in_oklab,var(--accent)_25%,transparent)]"
              : isStreaming
                ? "border-(--accent)/30 bg-(--surface) text-(--text)"
                : "border-(--line) bg-(--surface) text-(--text)"
          : "border-(--accent)/20 bg-(--accent) text-(--on-accent)"
      }`}
    >
      {isBot ? (
        state === "loading" ? (
          <motion.div
            className="relative flex items-center justify-center w-full h-full"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={TRANSITION.FAST}
          >
            <motion.div
              className="absolute inset-0 bg-(--accent)/10"
              animate={
                shouldReduce
                  ? { opacity: 0.65 }
                  : {
                      transform: ["scale(1)", "scale(1.2)", "scale(1)"],
                      opacity: [0.5, 0.8, 0.5],
                    }
              }
              transition={reducedMotionTransition(shouldReduce, {
                duration: DURATION.AMBIENT_SLOW,
                repeat: Infinity,
                ease: EASE.MOVE,
              })}
            />
            <Sparkles className="w-4 h-4 text-(--accent) z-10" />
            <motion.div
              className="absolute inset-0"
              animate={
                shouldReduce
                  ? { transform: "rotate(0deg)" }
                  : { transform: ["rotate(0deg)", "rotate(360deg)"] }
              }
              transition={reducedMotionTransition(shouldReduce, {
                duration: DURATION.AMBIENT_SPIN,
                repeat: Infinity,
                ease: EASE.LINEAR,
              })}
            >
              <div className="w-full h-full rounded-lg border-2 border-transparent border-t-(--accent)/30 border-r-(--accent)/30" />
            </motion.div>
          </motion.div>
        ) : state === "thinking" ? (
          <motion.div
            className="relative flex items-center justify-center w-full h-full"
            animate={
              shouldReduce
                ? { opacity: 0.95 }
                : {
                    transform: ["scale(1)", "scale(1.05)", "scale(1)"],
                    opacity: [0.85, 1, 0.85],
                  }
            }
            transition={reducedMotionTransition(shouldReduce, {
              duration: BREATHING_CYCLE_DURATION,
              repeat: Infinity,
              ease: EASE.MOVE,
            })}
            title={title}
          >
            <motion.div
              className="absolute inset-0 rounded-lg bg-(--accent)/15"
              animate={
                shouldReduce
                  ? { opacity: 0.5 }
                  : {
                      opacity: [0.3, 0.7, 0.3],
                      transform: ["scale(0.95)", "scale(1.05)", "scale(0.95)"],
                    }
              }
              transition={reducedMotionTransition(shouldReduce, {
                duration: BREATHING_CYCLE_DURATION,
                repeat: Infinity,
                ease: EASE.MOVE,
              })}
            />
            <div className="relative z-10 flex items-center justify-center scale-95">
              <ModelAvatar modelName={modelName} />
            </div>
          </motion.div>
        ) : state === "streaming" ? (
          <div className="relative flex items-center justify-center w-full h-full" title={title}>
            <motion.div
              className="absolute inset-0 rounded-lg border border-(--accent)/40"
              animate={
                shouldReduce
                  ? { opacity: 0.6 }
                  : {
                      opacity: [0.3, 0.8, 0.3],
                    }
              }
              transition={reducedMotionTransition(shouldReduce, {
                duration: DURATION.AMBIENT_PULSE,
                repeat: Infinity,
                ease: EASE.MOVE,
              })}
            />
            <div className="relative z-10 flex items-center justify-center scale-95">
              <ModelAvatar modelName={modelName} />
            </div>
          </div>
        ) : (
          <div
            className="flex items-center justify-center w-full h-full transition-[scale] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] pointer-fine:hover:scale-[1.08] motion-reduce:transition-colors motion-reduce:pointer-fine:hover:scale-100"
            title={title}
          >
            <ModelAvatar modelName={modelName} />
          </div>
        )
      ) : (
        t("me") || "ME"
      )}
    </div>
  );
});

export default BubbleAvatar;
