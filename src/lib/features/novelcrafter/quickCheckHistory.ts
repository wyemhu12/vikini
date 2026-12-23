// /lib/features/novelcrafter/quickCheckHistory.ts
// Safe localStorage persistence for the latest 10 Quick Check results per story.

import { logger } from "@/lib/utils/logger";
import { NOUL_PASS_THRESHOLD, type ChapterQuickCheckResult } from "./quickCheckTypes";

const qcHistoryLogger = logger.withContext("quickCheckHistory");

export const MAX_QUICK_CHECK_HISTORY = 10 as const;

export interface QuickCheckHistoryRecord {
  id: string;
  chapterId: string;
  chapterTitle: string;
  timestamp: number;
  modelLabel: string;
  passCount: number;
  totalNoul: number;
  avgScore: number | null;
  result: ChapterQuickCheckResult;
}

function storageKey(storyId: string): string {
  return `vikini:novelcrafter:qc-history:${storyId}`;
}

export function buildQuickCheckHistoryRecord(params: {
  chapterId: string;
  chapterTitle: string;
  modelLabel: string;
  result: ChapterQuickCheckResult;
  nowMs?: number;
}): QuickCheckHistoryRecord {
  const { chapterId, chapterTitle, modelLabel, result, nowMs = Date.now() } = params;
  const noulItems = [
    result.checks.codexConsistency,
    result.checks.povConsistency,
    result.checks.settingContinuity,
  ].filter((item) => !item.skipped);
  const passCount = noulItems.filter((item) => item.probability >= NOUL_PASS_THRESHOLD).length;
  const scoreItems = [
    result.checks.pacingTension,
    result.checks.dialogueClarity,
    result.checks.editReadiness,
  ];
  const avgScore =
    scoreItems.length > 0
      ? Number(
          (scoreItems.reduce((sum, item) => sum + item.score, 0) / scoreItems.length).toFixed(1)
        )
      : null;

  return {
    id: `${chapterId}-${nowMs}`,
    chapterId,
    chapterTitle,
    timestamp: nowMs,
    modelLabel,
    passCount,
    totalNoul: noulItems.length,
    avgScore,
    result,
  };
}

export function loadQuickCheckHistory(storyId: string): QuickCheckHistoryRecord[] {
  if (!storyId || typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey(storyId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is QuickCheckHistoryRecord =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof (item as QuickCheckHistoryRecord).chapterId === "string" &&
          Boolean((item as QuickCheckHistoryRecord).result?.checks)
      )
      .slice(0, MAX_QUICK_CHECK_HISTORY);
  } catch (err: unknown) {
    qcHistoryLogger.debug("Failed to read Quick Check history:", err);
    return [];
  }
}

export function saveQuickCheckHistoryEntry(
  storyId: string,
  entry: QuickCheckHistoryRecord
): QuickCheckHistoryRecord[] {
  const existing = loadQuickCheckHistory(storyId).filter((item) => item.id !== entry.id);
  const next = [entry, ...existing].slice(0, MAX_QUICK_CHECK_HISTORY);
  if (storyId && typeof window !== "undefined") {
    try {
      window.localStorage.setItem(storageKey(storyId), JSON.stringify(next));
    } catch (err: unknown) {
      qcHistoryLogger.debug("Failed to persist Quick Check history:", err);
    }
  }
  return next;
}

export function getLatestQuickCheckForChapter(
  storyId: string,
  chapterId: string
): QuickCheckHistoryRecord | null {
  if (!storyId || !chapterId) return null;
  return loadQuickCheckHistory(storyId).find((item) => item.chapterId === chapterId) ?? null;
}
