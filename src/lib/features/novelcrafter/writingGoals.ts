// /lib/features/novelcrafter/writingGoals.ts
// Daily/chapter/story word goals, 30-day rolling log sanitizer, and sprint timer state machine.

export type SprintDurationMinutes = 15 | 25 | 45;

export interface WritingGoalsSettings {
  dailyGoalWords: number;
  dailyProgressByDate: Record<string, number>;
  chapterGoals: Record<string, number>;
  storyGoals: Record<string, number>;
}

export interface GoalProgressResult {
  current: number;
  target: number;
  ratio: number;
  reached: boolean;
}

export interface SprintSummary {
  wordsAdded: number;
  elapsedMinutes: number;
  wpm: number;
}

export const WRITING_GOALS_STORAGE_KEY = "vikini:nc-writing-goals:v1" as const;
export const MAX_DAILY_GOAL_HISTORY_DAYS = 30 as const;

export function createDefaultWritingGoalsSettings(): WritingGoalsSettings {
  return {
    dailyGoalWords: 0,
    dailyProgressByDate: {},
    chapterGoals: {},
    storyGoals: {},
  };
}

export function formatLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function clampGoalWords(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0) return 0;
  return Math.min(500_000, Math.floor(raw));
}

export function sanitizeWritingGoalsSettings(raw: unknown): WritingGoalsSettings {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return createDefaultWritingGoalsSettings();
  }
  const obj = raw as Record<string, unknown>;

  const rawDaily =
    obj.dailyProgressByDate && typeof obj.dailyProgressByDate === "object"
      ? (obj.dailyProgressByDate as Record<string, unknown>)
      : {};
  const validDates = Object.keys(rawDaily)
    .filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k))
    .sort()
    .slice(-MAX_DAILY_GOAL_HISTORY_DAYS);
  const dailyProgressByDate: Record<string, number> = {};
  for (const dayKey of validDates) {
    dailyProgressByDate[dayKey] = clampGoalWords(rawDaily[dayKey]);
  }

  const sanitizeMap = (src: unknown): Record<string, number> => {
    if (!src || typeof src !== "object" || Array.isArray(src)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(src as Record<string, unknown>)) {
      const n = clampGoalWords(v);
      if (k.trim() && n > 0) out[k] = n;
    }
    return out;
  };

  return {
    dailyGoalWords: clampGoalWords(obj.dailyGoalWords),
    dailyProgressByDate,
    chapterGoals: sanitizeMap(obj.chapterGoals),
    storyGoals: sanitizeMap(obj.storyGoals),
  };
}

export function recordDailyWordDelta(
  settings: WritingGoalsSettings,
  deltaWords: number,
  dateKey: string = formatLocalDateKey()
): WritingGoalsSettings {
  if (!Number.isFinite(deltaWords) || deltaWords === 0) return settings;
  const prev = settings.dailyProgressByDate[dateKey] ?? 0;
  const nextVal = Math.max(0, Math.min(500_000, prev + Math.trunc(deltaWords)));
  const merged = { ...settings.dailyProgressByDate, [dateKey]: nextVal };
  const sortedKeys = Object.keys(merged).sort().slice(-MAX_DAILY_GOAL_HISTORY_DAYS);
  const pruned: Record<string, number> = {};
  for (const key of sortedKeys) pruned[key] = merged[key];
  return { ...settings, dailyProgressByDate: pruned };
}

export function computeGoalProgress(current: number, target: number): GoalProgressResult {
  const safeCurrent = Math.max(0, Math.floor(current));
  const safeTarget = Math.max(0, Math.floor(target));
  if (safeTarget <= 0) {
    return { current: safeCurrent, target: 0, ratio: 0, reached: false };
  }
  const ratio = Math.min(1, Math.max(0, safeCurrent / safeTarget));
  return {
    current: safeCurrent,
    target: safeTarget,
    ratio,
    reached: safeCurrent >= safeTarget,
  };
}

export function computeSprintSummary(params: {
  startWords: number;
  currentWords: number;
  elapsedSeconds: number;
}): SprintSummary {
  const wordsAdded = Math.max(0, Math.floor(params.currentWords - params.startWords));
  const elapsedMinutes = Math.max(0.1, params.elapsedSeconds / 60);
  const wpm = Math.round(wordsAdded / elapsedMinutes);
  return {
    wordsAdded,
    elapsedMinutes: Math.round(elapsedMinutes * 10) / 10,
    wpm,
  };
}
