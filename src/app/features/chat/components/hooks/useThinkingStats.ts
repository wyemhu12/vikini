"use client";

import { useCallback, useEffect, useRef } from "react";
import {
  computeThinkingStats,
  type ThinkingStatsSnapshot,
} from "@/lib/features/chat/thinkingStats";

export interface UseThinkingStatsOptions {
  onStatsChange?: (stats: ThinkingStatsSnapshot | null) => void;
}

export interface UseThinkingStatsResult {
  getStats: () => ThinkingStatsSnapshot | null;
  markThinking: (chunk: string) => void;
  markAnswer: () => void;
  reset: () => void;
}

/**
 * Tracks thinking duration and estimated tokens using refs + interval only (zero React state),
 * preventing 1s ticks and thinking chunks from re-rendering the ChatApp shell (D4-F01).
 */
export function useThinkingStats(options?: UseThinkingStatsOptions): UseThinkingStatsResult {
  const startedAtRef = useRef<number | null>(null);
  const endedAtRef = useRef<number | null>(null);
  const textRef = useRef<string>("");
  const statsRef = useRef<ThinkingStatsSnapshot | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const onStatsChangeRef = useRef(options?.onStatsChange);
  useEffect(() => {
    onStatsChangeRef.current = options?.onStatsChange;
  }, [options?.onStatsChange]);

  const stopInterval = useCallback(() => {
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const publishStats = useCallback((next: ThinkingStatsSnapshot | null) => {
    statsRef.current = next;
    onStatsChangeRef.current?.(next);
  }, []);

  const markThinking = useCallback(
    (chunk: string) => {
      if (!chunk) return;
      const now = Date.now();
      if (startedAtRef.current === null) {
        startedAtRef.current = now;
      }
      // Reset endedAtRef so post-tool interleaved thinking resumes live timing
      endedAtRef.current = null;
      textRef.current += chunk;
      publishStats(
        computeThinkingStats({
          startedAt: startedAtRef.current,
          now,
          text: textRef.current,
          live: true,
        })
      );
      if (intervalRef.current === null) {
        intervalRef.current = setInterval(() => {
          if (startedAtRef.current === null) return;
          publishStats(
            computeThinkingStats({
              startedAt: startedAtRef.current,
              now: Date.now(),
              text: textRef.current,
              live: true,
            })
          );
        }, 1000);
      }
    },
    [publishStats]
  );

  const markAnswer = useCallback(() => {
    stopInterval();
    if (startedAtRef.current === null) return;
    const now = Date.now();
    if (endedAtRef.current === null) {
      endedAtRef.current = now;
    }
    publishStats(
      computeThinkingStats({
        startedAt: startedAtRef.current,
        now: endedAtRef.current,
        text: textRef.current,
        live: false,
      })
    );
  }, [publishStats, stopInterval]);

  const reset = useCallback(() => {
    stopInterval();
    startedAtRef.current = null;
    endedAtRef.current = null;
    textRef.current = "";
    publishStats(null);
  }, [publishStats, stopInterval]);

  const getStats = useCallback(() => statsRef.current, []);

  useEffect(() => () => stopInterval(), [stopInterval]);

  return {
    getStats,
    markThinking,
    markAnswer,
    reset,
  };
}
