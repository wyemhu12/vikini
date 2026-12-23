// /lib/features/novelcrafter/writtenChaptersContext.ts
// Pure helpers for Story Bible Synopsis/Outline grounding against written manuscript chapters.

import {
  MAX_WRITTEN_CHAPTER_CONTEXT_ITEMS,
  MAX_WRITTEN_CHAPTER_EXCERPT_CHARS,
} from "./storyConstants";
import { escapeXmlPromptText } from "./storyBibleSerializer";
import { stripInlineBeatBlocks } from "./tiptapMarkdown";
import type { WrittenChapterContextItem } from "./streamSchemas";
import type { NovelcrafterChapter } from "./types";

type ChapterContextSource = Pick<
  NovelcrafterChapter,
  "id" | "title" | "actTitle" | "summary" | "content"
>;

const MIDDLE_OMISSION_MARKER = "\n...[chapter middle omitted for context budget]...\n";
const PER_CHAPTER_XML_OVERHEAD = 110;
const MIN_EXCERPT_CHARS = 60;

function allocateFairBudgets(lengths: readonly number[], usableBudget: number): number[] {
  const allocations = new Array<number>(lengths.length).fill(0);
  const remaining = lengths.map((_, i) => i);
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

  return allocations;
}

function sliceHeadAndTail(text: string, limit: number): string {
  if (text.length <= limit) return text;
  if (limit <= MIDDLE_OMISSION_MARKER.length + 2) {
    return `${text.slice(0, Math.max(1, limit - 1))}…`;
  }
  const available = limit - MIDDLE_OMISSION_MARKER.length;
  const headChars = Math.max(1, Math.floor(available * 0.6));
  const tailChars = Math.max(1, available - headChars);
  return `${text.slice(0, headChars)}${MIDDLE_OMISSION_MARKER}${text.slice(-tailChars)}`;
}

/** Count chapters that have non-empty stripped prose or non-empty summary. */
export function countWrittenChapters(
  chapters: readonly Pick<NovelcrafterChapter, "content" | "summary">[]
): number {
  let count = 0;
  for (const ch of chapters) {
    const prose = stripInlineBeatBlocks(ch.content ?? "").trim();
    const summary = ch.summary?.trim() ?? "";
    if (prose.length > 0 || summary.length > 0) {
      count += 1;
    }
  }
  return count;
}

/**
 * Build a fair-budgeted list of written chapter excerpts for Story Bible Synopsis/Outline
 * generation and rewrite. Uses 60/40 head+tail slicing before XML escaping so both the
 * opening and ending of each chapter stay intact.
 */
export function buildWrittenChaptersContext(
  chapters: readonly ChapterContextSource[],
  maxTotalChars: number
): WrittenChapterContextItem[] {
  if (chapters.length === 0 || maxTotalChars <= 0) return [];

  const nonEmpty: Array<{
    chapterId: string;
    chapterIndex: number;
    title: string;
    actTitle?: string;
    source: "summary" | "prose";
    rawText: string;
  }> = [];

  for (
    let i = 0;
    i < chapters.length && nonEmpty.length < MAX_WRITTEN_CHAPTER_CONTEXT_ITEMS;
    i += 1
  ) {
    const ch = chapters[i];
    const cleanProse = stripInlineBeatBlocks(ch.content ?? "").trim();
    const cleanSummary = ch.summary?.trim() ?? "";
    if (!cleanProse && !cleanSummary) continue;

    const source: "summary" | "prose" = cleanProse ? "prose" : "summary";
    const rawText =
      cleanProse && cleanSummary
        ? `Summary:\n${cleanSummary}\n\nManuscript:\n${cleanProse}`
        : cleanProse || cleanSummary;
    const trimmedAct = ch.actTitle?.trim();

    nonEmpty.push({
      chapterId: ch.id,
      chapterIndex: i + 1,
      title: ch.title?.trim() || `Chapter ${i + 1}`,
      ...(trimmedAct ? { actTitle: trimmedAct } : {}),
      source,
      rawText,
    });
  }

  if (nonEmpty.length === 0) return [];

  const usableBudget = Math.max(nonEmpty.length * 80, maxTotalChars);
  const allocations = allocateFairBudgets(
    nonEmpty.map((item) => item.rawText.length),
    usableBudget
  );

  return nonEmpty.map((item, i) => {
    const limit = Math.min(
      MAX_WRITTEN_CHAPTER_EXCERPT_CHARS,
      Math.max(MIN_EXCERPT_CHARS, allocations[i] || MIN_EXCERPT_CHARS)
    );
    return {
      chapterId: item.chapterId,
      chapterIndex: item.chapterIndex,
      title: item.title,
      ...(item.actTitle ? { actTitle: item.actTitle } : {}),
      source: item.source,
      text: sliceHeadAndTail(item.rawText, limit),
    };
  });
}

/**
 * Format written chapter items as `<written_chapters>` XML with fair budget capping applied
 * BEFORE XML escaping so no tags are ever cut mid-entity.
 */
export function formatWrittenChaptersXmlBlock(
  items: readonly WrittenChapterContextItem[],
  maxChars: number
): string {
  if (items.length === 0 || maxChars <= 0) return "";

  const usableBudget = Math.max(
    items.length * 80,
    maxChars - items.length * PER_CHAPTER_XML_OVERHEAD
  );
  const allocations = allocateFairBudgets(
    items.map((item) => item.text.trim().length),
    usableBudget
  );

  const blocks = items.map((item, i) => {
    const rawText = item.text.trim();
    const limit = Math.max(MIN_EXCERPT_CHARS, allocations[i] || MIN_EXCERPT_CHARS);
    const slicedText = sliceHeadAndTail(rawText, limit);

    const innerLines: string[] = [
      `    <chapter_title>${escapeXmlPromptText(item.title.trim())}</chapter_title>`,
    ];
    if (item.actTitle?.trim()) {
      innerLines.push(`    <act_title>${escapeXmlPromptText(item.actTitle.trim())}</act_title>`);
    }
    innerLines.push(escapeXmlPromptText(slicedText));

    const safeIndex = Math.max(1, Math.floor(item.chapterIndex));
    return `  <chapter index="${safeIndex}" source="${item.source}">\n${innerLines.join("\n")}\n  </chapter>`;
  });

  return `<written_chapters>\n${blocks.join("\n")}\n</written_chapters>`;
}
