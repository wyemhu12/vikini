// /lib/features/novelcrafter/findReplaceEngine.ts
// Unicode-aware in-chapter and cross-chapter Find & Replace preserving Markdown marks and Beat blocks.

import {
  markdownToPlainText,
  markdownToTiptapDoc,
  tiptapDocToMarkdown,
  type TiptapJsonNode,
} from "./tiptapMarkdown";

export interface SearchOptions {
  caseSensitive: boolean;
  wholeWord: boolean;
}

export interface TextSearchMatch {
  start: number;
  end: number;
  text: string;
}

export interface ChapterSearchGroup {
  chapterId: string;
  chapterTitle: string;
  matches: Array<TextSearchMatch & { matchIndex: number; prefix: string; suffix: string }>;
}

export const MAX_SEARCH_MATCHES = 5_000 as const;

function escapeRegExp(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isWordChar(ch: string | undefined): boolean {
  return Boolean(ch && /[\p{L}\p{N}_]/u.test(ch));
}

export function findMatchesInText(
  text: string,
  query: string,
  options: SearchOptions
): TextSearchMatch[] {
  if (!text || !query) return [];
  const flags = options.caseSensitive ? "gu" : "giu";
  const regex = new RegExp(escapeRegExp(query), flags);
  const matches: TextSearchMatch[] = [];
  let m: RegExpExecArray | null;

  while ((m = regex.exec(text)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    if (options.wholeWord) {
      if (isWordChar(text[start - 1]) || isWordChar(text[end])) {
        if (m[0].length === 0) regex.lastIndex += 1;
        continue;
      }
    }
    matches.push({ start, end, text: m[0] });
    if (matches.length >= MAX_SEARCH_MATCHES) break;
    if (m[0].length === 0) regex.lastIndex += 1;
  }
  return matches;
}

export function findMatchesAcrossChapters(
  chapters: ReadonlyArray<{ id: string; title: string; content: string }>,
  query: string,
  options: SearchOptions
): ChapterSearchGroup[] {
  if (!query) return [];
  const groups: ChapterSearchGroup[] = [];
  let total = 0;

  for (const ch of chapters) {
    if (total >= MAX_SEARCH_MATCHES) break;
    const plain = markdownToPlainText(ch.content);
    const rawMatches = findMatchesInText(plain, query, options).slice(
      0,
      MAX_SEARCH_MATCHES - total
    );
    if (rawMatches.length === 0) continue;

    groups.push({
      chapterId: ch.id,
      chapterTitle: ch.title,
      matches: rawMatches.map((m, idx) => ({
        ...m,
        matchIndex: idx,
        prefix: plain.slice(Math.max(0, m.start - 24), m.start),
        suffix: plain.slice(m.end, Math.min(plain.length, m.end + 24)),
      })),
    });
    total += rawMatches.length;
  }
  return groups;
}

interface TextNodeSpan {
  node: TiptapJsonNode;
  start: number;
  end: number;
}

function collectAstPlainSpans(docContent: TiptapJsonNode[]): {
  plainText: string;
  spans: TextNodeSpan[];
} {
  let plainText = "";
  const spans: TextNodeSpan[] = [];
  let blockCount = 0;

  const walkInline = (nodes?: TiptapJsonNode[]) => {
    if (!nodes) return;
    for (const node of nodes) {
      if (node.type === "hardBreak") {
        plainText += "\n";
        continue;
      }
      if (node.type === "text" && typeof node.text === "string" && node.text.length > 0) {
        const start = plainText.length;
        plainText += node.text;
        spans.push({ node, start, end: plainText.length });
        continue;
      }
      if (node.content) walkInline(node.content);
    }
  };

  for (const block of docContent) {
    if (block.type === "sceneBeat" || block.type === "horizontalRule") continue;
    if (
      block.type === "bulletList" ||
      block.type === "orderedList" ||
      block.type === "blockquote"
    ) {
      for (const child of block.content ?? []) {
        if (blockCount > 0) plainText += "\n\n";
        walkInline(child.content);
        blockCount += 1;
      }
      continue;
    }
    if (blockCount > 0) plainText += "\n\n";
    walkInline(block.content);
    blockCount += 1;
  }

  return { plainText, spans };
}

export function replaceMatchesInTiptapMarkdown(
  markdown: string,
  query: string,
  replacement: string,
  options: SearchOptions & { targetMatchIndex?: number }
): { markdown: string; replacements: number } {
  if (!query) return { markdown, replacements: 0 };
  const doc = markdownToTiptapDoc(markdown);
  const { plainText, spans } = collectAstPlainSpans(doc.content);
  const allMatches = findMatchesInText(plainText, query, options);
  if (allMatches.length === 0) return { markdown, replacements: 0 };

  const targetMatches =
    typeof options.targetMatchIndex === "number"
      ? allMatches[options.targetMatchIndex]
        ? [allMatches[options.targetMatchIndex]]
        : []
      : allMatches;

  if (targetMatches.length === 0) return { markdown, replacements: 0 };

  // Apply replacements from end to start so earlier span indices stay accurate
  for (let mi = targetMatches.length - 1; mi >= 0; mi -= 1) {
    const m = targetMatches[mi];
    let insertedReplacement = false;
    for (const span of spans) {
      const overlapStart = Math.max(m.start, span.start);
      const overlapEnd = Math.min(m.end, span.end);
      if (overlapStart >= overlapEnd) continue;

      const localStart = overlapStart - span.start;
      const localEnd = overlapEnd - span.start;
      const curText = span.node.text ?? "";
      const insertText = insertedReplacement ? "" : replacement;
      insertedReplacement = true;
      span.node.text = curText.slice(0, localStart) + insertText + curText.slice(localEnd);
      const delta = insertText.length - (localEnd - localStart);
      span.end += delta;
    }
  }

  return {
    markdown: tiptapDocToMarkdown(doc),
    replacements: targetMatches.length,
  };
}

export function replaceAllAcrossChapters(
  chapters: ReadonlyArray<{ id: string; content: string }>,
  query: string,
  replacement: string,
  options: SearchOptions
): { updates: Record<string, string>; changedChapterIds: string[]; totalReplacements: number } {
  if (!query) return { updates: {}, changedChapterIds: [], totalReplacements: 0 };
  const updates: Record<string, string> = {};
  const changedChapterIds: string[] = [];
  let totalReplacements = 0;

  for (const ch of chapters) {
    const res = replaceMatchesInTiptapMarkdown(ch.content, query, replacement, options);
    if (res.replacements > 0) {
      updates[ch.id] = res.markdown;
      changedChapterIds.push(ch.id);
      totalReplacements += res.replacements;
    }
  }

  return { updates, changedChapterIds, totalReplacements };
}
