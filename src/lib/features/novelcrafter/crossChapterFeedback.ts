// /lib/features/novelcrafter/crossChapterFeedback.ts
// Pure helpers for Cross-Chapter Arc Feedback selection (summary-only, cap 50, min 2) and fair XML formatting.

import { MAX_CROSS_CHAPTER_SUMMARIES, MIN_CROSS_CHAPTER_SUMMARIES } from "./storyConstants";
import { escapeXmlPromptText } from "./storyBibleSerializer";
import type { CrossChapterSummaryItem } from "./streamSchemas";
import type { NovelcrafterChapter } from "./types";

export type CrossChapterScopeMode = "range" | "all";

export interface CrossChapterMissingItem {
  chapterId: string;
  chapterIndex: number; // 1-based
  title: string;
}

export interface CrossChapterSelectionResult {
  totalInScope: number;
  capLimit: number;
  exceedsCap: boolean;
  summarizedItems: CrossChapterSummaryItem[];
  missingSummaryChapters: CrossChapterMissingItem[];
  canRun: boolean;
}

function clampChapterIndex(value: number, total: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(1, Math.min(total, Math.floor(value)));
}

export function buildCrossChapterSelection(params: {
  chapters: readonly Pick<NovelcrafterChapter, "id" | "title" | "actTitle" | "summary">[];
  scope: CrossChapterScopeMode;
  rangeStart: number;
  rangeEnd: number;
}): CrossChapterSelectionResult {
  const totalChapters = params.chapters.length;
  if (totalChapters === 0) {
    return {
      totalInScope: 0,
      capLimit: MAX_CROSS_CHAPTER_SUMMARIES,
      exceedsCap: false,
      summarizedItems: [],
      missingSummaryChapters: [],
      canRun: false,
    };
  }

  let startIdx = 0;
  let endIdx = totalChapters - 1;
  if (params.scope === "range") {
    const clampedA = clampChapterIndex(params.rangeStart, totalChapters);
    const clampedB = clampChapterIndex(params.rangeEnd, totalChapters);
    startIdx = Math.min(clampedA, clampedB) - 1;
    endIdx = Math.max(clampedA, clampedB) - 1;
  }

  const summarizedItems: CrossChapterSummaryItem[] = [];
  const missingSummaryChapters: CrossChapterMissingItem[] = [];

  for (let i = startIdx; i <= endIdx; i += 1) {
    const ch = params.chapters[i];
    const trimmedSummary = ch.summary?.trim() ?? "";
    const trimmedTitle = ch.title?.trim() || `Chapter ${i + 1}`;
    if (trimmedSummary.length > 0) {
      const trimmedAct = ch.actTitle?.trim();
      summarizedItems.push({
        chapterId: ch.id,
        chapterIndex: i + 1,
        title: trimmedTitle,
        ...(trimmedAct ? { actTitle: trimmedAct } : {}),
        summary: trimmedSummary,
      });
    } else {
      missingSummaryChapters.push({
        chapterId: ch.id,
        chapterIndex: i + 1,
        title: trimmedTitle,
      });
    }
  }

  const totalInScope = endIdx - startIdx + 1;
  const exceedsCap = totalInScope > MAX_CROSS_CHAPTER_SUMMARIES;
  const canRun = !exceedsCap && summarizedItems.length >= MIN_CROSS_CHAPTER_SUMMARIES;

  return {
    totalInScope,
    capLimit: MAX_CROSS_CHAPTER_SUMMARIES,
    exceedsCap,
    summarizedItems,
    missingSummaryChapters,
    canRun,
  };
}

/**
 * Allocates character budget fairly across all summarized chapters BEFORE XML escaping
 * so early chapters (foreshadowing/setup) are never dropped when analyzing long arcs.
 * Uses ONLY an integer `index` attribute on `<chapter index="N">`; all user-supplied
 * strings (`title`, `actTitle`, `summary`) live inside XML-escaped element bodies.
 */
export function formatCrossChapterSummariesXmlBlock(
  items: readonly CrossChapterSummaryItem[],
  maxChars: number
): string {
  if (items.length === 0 || maxChars <= 0) return "";

  const perChapterOverhead = 90;
  const usableBudget = Math.max(items.length * 80, maxChars - items.length * perChapterOverhead);

  // Fair water-filling allocation: short summaries keep 100%, surplus goes to longer ones.
  const lengths = items.map((item) => item.summary.trim().length);
  const allocations = new Array<number>(items.length).fill(0);
  const remaining = items.map((_, i) => i);
  let pool = usableBudget;

  while (remaining.length > 0 && pool > 0) {
    const share = Math.max(1, Math.floor(pool / remaining.length));
    let settledAny = false;
    for (let k = remaining.length - 1; k >= 0; k -= 1) {
      const idx = remaining[k];
      if (lengths[idx] <= share) {
        allocations[idx] = lengths[idx];
        pool -= lengths[idx];
        remaining.splice(k, 1);
        settledAny = true;
      }
    }
    if (!settledAny) {
      for (const idx of remaining) {
        allocations[idx] = share;
      }
      break;
    }
  }

  const chapterBlocks = items.map((item, i) => {
    const rawSummary = item.summary.trim();
    const limit = Math.max(60, allocations[i] || 60);
    const slicedSummary =
      rawSummary.length > limit ? `${rawSummary.slice(0, Math.max(1, limit - 1))}…` : rawSummary;

    const innerLines: string[] = [
      `    <chapter_title>${escapeXmlPromptText(item.title.trim())}</chapter_title>`,
    ];
    if (item.actTitle?.trim()) {
      innerLines.push(`    <act_title>${escapeXmlPromptText(item.actTitle.trim())}</act_title>`);
    }
    innerLines.push(escapeXmlPromptText(slicedSummary));

    return `  <chapter index="${Math.max(1, Math.floor(item.chapterIndex))}">\n${innerLines.join("\n")}\n  </chapter>`;
  });

  return `<cross_chapter_summaries>\n${chapterBlocks.join("\n")}\n</cross_chapter_summaries>`;
}
