// /lib/features/novelcrafter/tiptapPosMap.ts
// SSOT for EditorSelectionRange and bidirectional mapping between plainText offsets and ProseMirror positions.

import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import { findQuoteRangeInText } from "./feedbackParser";
import { findMatchesInText, type SearchOptions } from "./findReplaceEngine";

export interface EditorSelectionRange {
  start: number;
  end: number;
  pmFrom: number;
  pmTo: number;
  text: string;
}

export interface TextPmSegment {
  textStart: number;
  textEnd: number;
  pmFrom: number;
  pmTo: number;
}

export interface ProseMirrorTextIndex {
  plainText: string;
  segments: TextPmSegment[];
}

export function buildProseMirrorTextIndex(doc: ProseMirrorNode): ProseMirrorTextIndex {
  let plainText = "";
  const segments: TextPmSegment[] = [];
  let blockCount = 0;

  doc.descendants((node, pos) => {
    if (node.type.name === "sceneBeat" || node.type.name === "horizontalRule") {
      return false;
    }
    if (node.isTextblock) {
      if (blockCount > 0) {
        plainText += "\n\n";
      }
      blockCount += 1;

      let childPos = pos + 1;
      node.forEach((child) => {
        if (child.isText && child.text) {
          const textStart = plainText.length;
          plainText += child.text;
          segments.push({
            textStart,
            textEnd: plainText.length,
            pmFrom: childPos,
            pmTo: childPos + child.nodeSize,
          });
        } else if (child.type.name === "hardBreak") {
          const textStart = plainText.length;
          plainText += "\n";
          segments.push({
            textStart,
            textEnd: plainText.length,
            pmFrom: childPos,
            pmTo: childPos + child.nodeSize,
          });
        }
        childPos += child.nodeSize;
      });
      return false;
    }
    return true;
  });

  return { plainText, segments };
}

export function mapTextRangeToPm(
  index: ProseMirrorTextIndex,
  start: number,
  end: number
): { from: number; to: number } | null {
  if (index.segments.length === 0) return null;
  const clampedStart = Math.max(0, Math.min(start, index.plainText.length));
  const clampedEnd = Math.max(clampedStart, Math.min(end, index.plainText.length));

  let from: number | null = null;
  let to: number | null = null;

  for (const seg of index.segments) {
    if (from === null) {
      if (clampedStart <= seg.textStart) {
        from = seg.pmFrom;
      } else if (clampedStart < seg.textEnd) {
        from = seg.pmFrom + (clampedStart - seg.textStart);
      } else if (clampedStart === seg.textEnd && clampedStart === clampedEnd) {
        from = seg.pmTo;
      }
    }
    if (clampedEnd > seg.textStart) {
      if (clampedEnd <= seg.textEnd) {
        to = seg.pmFrom + (clampedEnd - seg.textStart);
      } else {
        to = seg.pmTo;
      }
    }
  }

  if (from === null) {
    const last = index.segments[index.segments.length - 1];
    from = last.pmTo;
  }
  if (to === null || to < from) {
    to = from;
  }
  return { from, to };
}

export function mapPmRangeToText(
  index: ProseMirrorTextIndex,
  pmFrom: number,
  pmTo: number
): { start: number; end: number; text: string } {
  if (index.segments.length === 0) {
    return { start: 0, end: 0, text: "" };
  }
  const safeFrom = Math.min(pmFrom, pmTo);
  const safeTo = Math.max(pmFrom, pmTo);

  let start = 0;
  let end = 0;
  let foundStart = false;

  for (const seg of index.segments) {
    if (!foundStart) {
      if (safeFrom <= seg.pmFrom) {
        start = seg.textStart;
        foundStart = true;
      } else if (safeFrom <= seg.pmTo) {
        start = seg.textStart + (safeFrom - seg.pmFrom);
        foundStart = true;
      }
    }
    if (safeTo <= seg.pmFrom) {
      if (!foundStart) {
        start = seg.textStart;
        end = seg.textStart;
      }
      break;
    } else if (safeTo <= seg.pmTo) {
      end = seg.textStart + (safeTo - seg.pmFrom);
    } else {
      end = seg.textEnd;
    }
  }

  if (!foundStart) {
    start = index.plainText.length;
    end = index.plainText.length;
  }
  if (end < start) end = start;
  return {
    start,
    end,
    text: index.plainText.slice(start, end),
  };
}

export function replacePmSelectionText(
  view: EditorView,
  nextText: string,
  selRange?: EditorSelectionRange | null
): boolean {
  const { from, to } = selRange
    ? { from: selRange.pmFrom, to: selRange.pmTo }
    : view.state.selection;
  const maxPos = view.state.doc.content.size;
  const safeFrom = Math.max(0, Math.min(from, maxPos));
  const safeTo = Math.max(safeFrom, Math.min(to, maxPos));
  view.dispatch(view.state.tr.insertText(nextText, safeFrom, safeTo));
  return true;
}

export function replacePmQuoteText(view: EditorView, quote: string, suggestion: string): boolean {
  const idx = buildProseMirrorTextIndex(view.state.doc);
  const match = findQuoteRangeInText(idx.plainText, quote);
  if (!match) return false;
  const pm = mapTextRangeToPm(idx, match.start, match.end);
  if (!pm) return false;
  view.dispatch(view.state.tr.insertText(suggestion, pm.from, pm.to));
  return true;
}

export function replacePmSearchMatch(
  view: EditorView,
  query: string,
  replacement: string,
  matchIdx: number,
  searchOpts: SearchOptions
): boolean {
  const idx = buildProseMirrorTextIndex(view.state.doc);
  const m = findMatchesInText(idx.plainText, query, searchOpts)[matchIdx];
  if (!m) return false;
  const pm = mapTextRangeToPm(idx, m.start, m.end);
  if (!pm) return false;
  view.dispatch(view.state.tr.insertText(replacement, pm.from, pm.to));
  return true;
}

export function replaceAllPmMatches(
  view: EditorView,
  query: string,
  replacement: string,
  searchOpts: SearchOptions
): number {
  if (!query) return 0;
  const idx = buildProseMirrorTextIndex(view.state.doc);
  const matches = findMatchesInText(idx.plainText, query, searchOpts);
  if (matches.length === 0) return 0;
  const tr = view.state.tr;
  for (let i = matches.length - 1; i >= 0; i -= 1) {
    const pm = mapTextRangeToPm(idx, matches[i].start, matches[i].end);
    if (pm) tr.insertText(replacement, pm.from, pm.to);
  }
  view.dispatch(tr);
  return matches.length;
}
