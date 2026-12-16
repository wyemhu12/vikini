// /lib/features/novelcrafter/tiptapDecorationsPlugin.ts
// Unified ProseMirror DecorationSet plugin for Codex highlights, Feedback quotes, Search hits, Inline AI Diff, and Active Paragraph Focus.

import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { CodexMentionEntityKind, CodexMentionRange } from "./codexMatcher";
import { findQuoteRangeInText } from "./feedbackParser";
import type { NovelcrafterFeedbackItem } from "./types";
import { buildProseMirrorTextIndex, mapTextRangeToPm } from "./tiptapPosMap";

export const NC_DECORATIONS_PLUGIN_KEY = new PluginKey("ncDecorations");
const SAFE_DECORATION_ID_RE = /^[a-zA-Z0-9_-]{1,100}$/;

export function isSafeDecorationId(id: unknown): id is string {
  return typeof id === "string" && SAFE_DECORATION_ID_RE.test(id);
}

export interface CodexDecorationMatch {
  entityId: string;
  entityType: CodexMentionEntityKind;
  label?: string;
  start: number;
  end: number;
}

export interface FeedbackDecorationMatch {
  feedbackId: string;
  start: number;
  end: number;
  isActive?: boolean;
}

export interface SearchDecorationMatch {
  start: number;
  end: number;
  isActive?: boolean;
}

export interface InlineDiffDecorationSpec {
  originalRange: { from: number; to: number } | null;
  generatedRange: { from: number; to: number };
}

export interface TiptapDecorationsInput {
  codexMatches?: CodexDecorationMatch[];
  feedbackMatches?: FeedbackDecorationMatch[];
  searchMatches?: SearchDecorationMatch[];
  inlineDiff?: InlineDiffDecorationSpec | null;
  activeParagraphFocus?: boolean;
}

export function buildNovelcrafterDecorations(
  doc: ProseMirrorNode,
  selection: { from: number; to: number },
  input: TiptapDecorationsInput
): DecorationSet {
  const decs: Decoration[] = [];
  const needsTextIndex =
    (input.codexMatches?.length ?? 0) > 0 ||
    (input.feedbackMatches?.length ?? 0) > 0 ||
    (input.searchMatches?.length ?? 0) > 0;
  const textIndex = needsTextIndex ? buildProseMirrorTextIndex(doc) : null;

  if (textIndex && input.codexMatches) {
    for (const m of input.codexMatches) {
      if (!isSafeDecorationId(m.entityId)) continue;
      const pm = mapTextRangeToPm(textIndex, m.start, m.end);
      if (!pm || pm.from >= pm.to) continue;
      decs.push(
        Decoration.inline(pm.from, pm.to, {
          class: `nc-codex nc-codex-${m.entityType}`,
          "data-codex-id": m.entityId,
          "data-codex-type": m.entityType,
        })
      );
    }
  }

  if (textIndex && input.feedbackMatches) {
    for (const m of input.feedbackMatches) {
      if (!isSafeDecorationId(m.feedbackId)) continue;
      const pm = mapTextRangeToPm(textIndex, m.start, m.end);
      if (!pm || pm.from >= pm.to) continue;
      decs.push(
        Decoration.inline(pm.from, pm.to, {
          class: m.isActive ? "nc-feedback nc-feedback-active" : "nc-feedback",
          "data-feedback-id": m.feedbackId,
        })
      );
    }
  }

  if (textIndex && input.searchMatches) {
    for (const m of input.searchMatches) {
      const pm = mapTextRangeToPm(textIndex, m.start, m.end);
      if (!pm || pm.from >= pm.to) continue;
      decs.push(
        Decoration.inline(pm.from, pm.to, {
          class: m.isActive ? "nc-search-hit nc-search-hit-active" : "nc-search-hit",
        })
      );
    }
  }

  if (input.inlineDiff) {
    const maxPos = doc.content.size;
    const { originalRange, generatedRange } = input.inlineDiff;
    if (originalRange) {
      const from = Math.max(0, Math.min(originalRange.from, maxPos));
      const to = Math.max(from, Math.min(originalRange.to, maxPos));
      if (from < to) {
        decs.push(Decoration.inline(from, to, { class: "nc-ai-diff-delete" }));
      }
    }
    const gFrom = Math.max(0, Math.min(generatedRange.from, maxPos));
    const gTo = Math.max(gFrom, Math.min(generatedRange.to, maxPos));
    if (gFrom < gTo) {
      decs.push(Decoration.inline(gFrom, gTo, { class: "nc-ai-diff-insert" }));
    }
  }

  if (input.activeParagraphFocus) {
    const selFrom = Math.min(selection.from, selection.to);
    const selTo = Math.max(selection.from, selection.to);
    doc.forEach((node, pos) => {
      if (!node.isTextblock) return;
      const nodeEnd = pos + node.nodeSize;
      const intersects = selFrom <= nodeEnd && selTo >= pos;
      if (!intersects) {
        decs.push(Decoration.node(pos, nodeEnd, { class: "nc-paragraph-dimmed" }));
      }
    });
  }

  return decs.length > 0 ? DecorationSet.create(doc, decs) : DecorationSet.empty;
}

export function buildTiptapDecorationsInput(params: {
  plainText: string;
  codexRanges: readonly CodexMentionRange[];
  feedbackItems: readonly NovelcrafterFeedbackItem[];
  activeFeedbackId: string | null;
  searchMatches?: readonly SearchDecorationMatch[];
  inlineDiff?: InlineDiffDecorationSpec | null;
  activeParagraphFocus?: boolean;
}): TiptapDecorationsInput {
  const feedbackMatches: FeedbackDecorationMatch[] = [];
  for (const f of params.feedbackItems) {
    if (f.status !== "open" || !f.quote) continue;
    const range = findQuoteRangeInText(params.plainText, f.quote);
    if (range) {
      feedbackMatches.push({
        feedbackId: f.id,
        start: range.start,
        end: range.end,
        isActive: f.id === params.activeFeedbackId,
      });
    }
  }
  return {
    codexMatches: params.codexRanges.map((c) => ({
      entityId: c.entityId,
      entityType: c.entityKind,
      start: c.start,
      end: c.end,
    })),
    feedbackMatches,
    searchMatches: params.searchMatches ? [...params.searchMatches] : undefined,
    inlineDiff: params.inlineDiff ?? null,
    activeParagraphFocus: params.activeParagraphFocus,
  };
}

export function createNovelcrafterDecorationsPlugin(
  getInput: () => TiptapDecorationsInput
): Plugin<DecorationSet> {
  return new Plugin<DecorationSet>({
    key: NC_DECORATIONS_PLUGIN_KEY,
    state: {
      init(_config, state) {
        return buildNovelcrafterDecorations(state.doc, state.selection, getInput());
      },
      apply(tr, prevSet, _oldState, newState) {
        if (!tr.docChanged && !tr.selectionSet && !tr.getMeta(NC_DECORATIONS_PLUGIN_KEY)) {
          return prevSet;
        }
        return buildNovelcrafterDecorations(newState.doc, newState.selection, getInput());
      },
    },
    props: {
      decorations(state) {
        return NC_DECORATIONS_PLUGIN_KEY.getState(state) ?? DecorationSet.empty;
      },
    },
  });
}
