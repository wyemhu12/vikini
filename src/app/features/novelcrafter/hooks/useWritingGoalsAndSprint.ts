// /app/features/novelcrafter/hooks/useWritingGoalsAndSprint.ts
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  clampGoalWords,
  computeGoalProgress,
  computeSprintSummary,
  createDefaultWritingGoalsSettings,
  formatLocalDateKey,
  recordDailyWordDelta,
  sanitizeWritingGoalsSettings,
  WRITING_GOALS_STORAGE_KEY,
  type SprintDurationMinutes,
  type WritingGoalsSettings,
} from "@/lib/features/novelcrafter/writingGoals";
import { logger } from "@/lib/utils/logger";

export type SprintStatus = "idle" | "running" | "paused" | "completed";

export interface UseWritingGoalsAndSprintOptions {
  storyId: string;
  chapterId: string;
  chapterWordCount: number;
  storyWordCount: number;
}

function loadInitialSettings(): WritingGoalsSettings {
  if (typeof window === "undefined") return createDefaultWritingGoalsSettings();
  try {
    const raw = window.localStorage.getItem(WRITING_GOALS_STORAGE_KEY);
    return raw
      ? sanitizeWritingGoalsSettings(JSON.parse(raw))
      : createDefaultWritingGoalsSettings();
  } catch (error: unknown) {
    logger.warn("Failed to load writing goals from localStorage", error);
    return createDefaultWritingGoalsSettings();
  }
}

function saveSettings(next: WritingGoalsSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(WRITING_GOALS_STORAGE_KEY, JSON.stringify(next));
  } catch (error: unknown) {
    logger.warn("Failed to persist writing goals to localStorage", error);
  }
}

export function useWritingGoalsAndSprint({
  storyId,
  chapterId,
  chapterWordCount,
  storyWordCount,
}: UseWritingGoalsAndSprintOptions) {
  const [settings, setSettings] = useState<WritingGoalsSettings>(loadInitialSettings);
  const [sprintStatus, setSprintStatus] = useState<SprintStatus>("idle");
  const [sprintDurationMinutes, setSprintDurationMinutes] = useState<SprintDurationMinutes>(15);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(15 * 60);
  const [sprintStartWords, setSprintStartWords] = useState<number>(storyWordCount);

  const storyWordsRef = useRef(storyWordCount);
  storyWordsRef.current = storyWordCount;

  const updateSettings = useCallback(
    (updater: (prev: WritingGoalsSettings) => WritingGoalsSettings) => {
      setSettings((prev) => {
        const next = sanitizeWritingGoalsSettings(updater(prev));
        saveSettings(next);
        return next;
      });
    },
    []
  );

  const recordWordsDelta = useCallback(
    (deltaWords: number) => {
      if (!Number.isFinite(deltaWords) || deltaWords === 0) return;
      const dateKey = formatLocalDateKey();
      updateSettings((prev) => recordDailyWordDelta(prev, deltaWords, dateKey));
    },
    [updateSettings]
  );

  const setDailyGoal = useCallback(
    (words: number) => updateSettings((p) => ({ ...p, dailyGoalWords: clampGoalWords(words) })),
    [updateSettings]
  );

  const setChapterGoal = useCallback(
    (chId: string, words: number) => {
      const clamped = clampGoalWords(words);
      updateSettings((p) => {
        const nextMap = { ...p.chapterGoals };
        if (clamped <= 0) delete nextMap[chId];
        else nextMap[chId] = clamped;
        return { ...p, chapterGoals: nextMap };
      });
    },
    [updateSettings]
  );

  const setStoryGoal = useCallback(
    (sId: string, words: number) => {
      const clamped = clampGoalWords(words);
      updateSettings((p) => {
        const nextMap = { ...p.storyGoals };
        if (clamped <= 0) delete nextMap[sId];
        else nextMap[sId] = clamped;
        return { ...p, storyGoals: nextMap };
      });
    },
    [updateSettings]
  );

  useEffect(() => {
    if (sprintStatus !== "running") return;
    const timer = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          setSprintStatus("completed");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [sprintStatus]);

  const startSprint = useCallback(
    (duration?: SprintDurationMinutes) => {
      const mins = duration ?? sprintDurationMinutes;
      setSprintDurationMinutes(mins);
      setSprintStartWords(storyWordsRef.current);
      setRemainingSeconds(mins * 60);
      setSprintStatus("running");
    },
    [sprintDurationMinutes]
  );

  const pauseSprint = useCallback(() => {
    setSprintStatus((prev) => (prev === "running" ? "paused" : prev));
  }, []);

  const resumeSprint = useCallback(() => {
    setSprintStatus((prev) => (prev === "paused" && remainingSeconds > 0 ? "running" : prev));
  }, [remainingSeconds]);

  const resetSprint = useCallback(
    (duration?: SprintDurationMinutes) => {
      const mins = duration ?? sprintDurationMinutes;
      setSprintDurationMinutes(mins);
      setRemainingSeconds(mins * 60);
      setSprintStatus("idle");
    },
    [sprintDurationMinutes]
  );

  const todayKey = formatLocalDateKey();
  const todayWords = settings.dailyProgressByDate[todayKey] ?? 0;

  const dailyProgress = useMemo(
    () => computeGoalProgress(todayWords, settings.dailyGoalWords),
    [todayWords, settings.dailyGoalWords]
  );
  const chapterProgress = useMemo(
    () => computeGoalProgress(chapterWordCount, settings.chapterGoals[chapterId] ?? 0),
    [chapterWordCount, chapterId, settings.chapterGoals]
  );
  const storyProgress = useMemo(
    () => computeGoalProgress(storyWordCount, settings.storyGoals[storyId] ?? 0),
    [storyWordCount, storyId, settings.storyGoals]
  );

  const totalSprintSeconds = sprintDurationMinutes * 60;
  const elapsedSeconds = Math.max(0, totalSprintSeconds - remainingSeconds);
  const sprintSummary = useMemo(
    () =>
      computeSprintSummary({
        startWords: sprintStartWords,
        currentWords: storyWordCount,
        elapsedSeconds,
      }),
    [elapsedSeconds, sprintStartWords, storyWordCount]
  );

  const primaryGoalProgress =
    dailyProgress.target > 0
      ? dailyProgress
      : chapterProgress.target > 0
        ? chapterProgress
        : storyProgress;

  return {
    settings,
    dailyProgress,
    chapterProgress,
    storyProgress,
    primaryGoalProgress,
    sprintStatus,
    sprintDurationMinutes,
    remainingSeconds,
    sprintSummary,
    recordWordsDelta,
    setDailyGoal,
    setChapterGoal,
    setStoryGoal,
    startSprint,
    pauseSprint,
    resumeSprint,
    resetSprint,
  };
}
