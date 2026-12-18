// /app/features/novelcrafter/utils/tiptapHandleMethods.ts
import type { Editor } from "@tiptap/react";
import { findQuoteRangeInText } from "@/lib/features/novelcrafter/feedbackParser";
import {
  findMatchesInText,
  type SearchOptions,
} from "@/lib/features/novelcrafter/findReplaceEngine";
import { markdownToPlainText } from "@/lib/features/novelcrafter/tiptapMarkdown";
import {
  buildProseMirrorTextIndex,
  replaceAllPmMatches,
  replacePmQuoteText,
  replacePmSearchMatch,
  replacePmSelectionText,
  type EditorSelectionRange,
} from "@/lib/features/novelcrafter/tiptapPosMap";
import type { NovelcrafterFeedbackItem } from "@/lib/features/novelcrafter/types";
import { hasLiveView } from "./tiptapEditorHelpers";

export interface ManuscriptHandleMethodDeps {
  getEditor: () => Editor | null;
  isReadOnly: () => boolean;
  getContent: () => string;
  getFeedbackItems: () => readonly NovelcrafterFeedbackItem[];
  flushPendingChanges: () => string;
  focusRange: (start: number, end: number) => void;
}

export function createManuscriptEditorHandleMethods(deps: ManuscriptHandleMethodDeps) {
  return {
    replaceSelectionInEditor: (nextText: string, sel?: EditorSelectionRange | null) => {
      const ed = deps.getEditor();
      if (
        !hasLiveView(ed) ||
        deps.isReadOnly() ||
        !replacePmSelectionText(ed.view, nextText, sel)
      ) {
        return false;
      }
      deps.flushPendingChanges();
      return true;
    },

    replaceQuoteInEditor: (quote: string, suggestion: string) => {
      const ed = deps.getEditor();
      if (
        !hasLiveView(ed) ||
        deps.isReadOnly() ||
        !replacePmQuoteText(ed.view, quote, suggestion)
      ) {
        return false;
      }
      deps.flushPendingChanges();
      return true;
    },

    getPlainTextForSearch: () => {
      const ed = deps.getEditor();
      return hasLiveView(ed)
        ? buildProseMirrorTextIndex(ed.state.doc).plainText
        : markdownToPlainText(deps.getContent());
    },

    scrollToSearchMatchIndex: (query: string, matchIdx: number, searchOpts: SearchOptions) => {
      const ed = deps.getEditor();
      if (!hasLiveView(ed)) {
        return false;
      }
      const m = findMatchesInText(
        buildProseMirrorTextIndex(ed.state.doc).plainText,
        query,
        searchOpts
      )[matchIdx];
      if (!m) {
        return false;
      }
      deps.focusRange(m.start, m.end);
      return true;
    },

    replaceSearchMatchInEditor: (
      query: string,
      replacement: string,
      matchIdx: number,
      searchOpts: SearchOptions
    ) => {
      const ed = deps.getEditor();
      if (
        !hasLiveView(ed) ||
        deps.isReadOnly() ||
        !replacePmSearchMatch(ed.view, query, replacement, matchIdx, searchOpts)
      ) {
        return false;
      }
      deps.flushPendingChanges();
      return true;
    },

    replaceAllInEditor: (query: string, replacement: string, searchOpts: SearchOptions) => {
      const ed = deps.getEditor();
      if (!hasLiveView(ed) || deps.isReadOnly()) {
        return 0;
      }
      const n = replaceAllPmMatches(ed.view, query, replacement, searchOpts);
      if (n > 0) {
        deps.flushPendingChanges();
      }
      return n;
    },

    scrollToFeedback: (feedbackId: string) => {
      const ed = deps.getEditor();
      if (!hasLiveView(ed)) {
        return false;
      }
      const item = deps.getFeedbackItems().find((f) => f.id === feedbackId);
      const plain = buildProseMirrorTextIndex(ed.state.doc).plainText;
      const range = item
        ? findQuoteRangeInText(plain, item.quote) ||
          (item.suggestion ? findQuoteRangeInText(plain, item.suggestion) : null)
        : null;
      if (!range) {
        return false;
      }
      deps.focusRange(range.start, range.end);
      return true;
    },

    beginDictationAnchor: (): { from: number; to: number } | null => {
      const ed = deps.getEditor();
      if (!hasLiveView(ed) || deps.isReadOnly()) {
        return null;
      }
      const { from, to } = ed.view.state.selection;
      return { from, to };
    },

    applyDictationText: (
      anchor: { from: number; to: number },
      prevLen: number,
      nextText: string,
      commit: boolean
    ): number => {
      const ed = deps.getEditor();
      if (!hasLiveView(ed) || deps.isReadOnly()) {
        return prevLen;
      }
      const maxPos = ed.view.state.doc.content.size;
      const safeFrom = Math.max(0, Math.min(anchor.from, maxPos));
      const replaceEnd = prevLen > 0 ? anchor.from + prevLen : anchor.to;
      const safeTo = Math.max(safeFrom, Math.min(replaceEnd, maxPos));
      ed.view.dispatch(ed.view.state.tr.insertText(nextText, safeFrom, safeTo));
      if (commit) {
        deps.flushPendingChanges();
      }
      return nextText.length;
    },
  };
}

export type ManuscriptEditorHandleMethods = ReturnType<typeof createManuscriptEditorHandleMethods>;
