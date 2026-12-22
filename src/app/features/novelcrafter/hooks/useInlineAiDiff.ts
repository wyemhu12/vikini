// /app/features/novelcrafter/hooks/useInlineAiDiff.ts
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Fragment } from "@tiptap/pm/model";
import type { Editor } from "@tiptap/react";
import { countChapterWords } from "@/lib/features/novelcrafter/draftReconciler";
import {
  buildRetryStreamParams,
  createInlineAiDiffSession,
  type InlineAiDiffKind,
  type InlineAiDiffModifier,
  type InlineAiDiffState,
} from "@/lib/features/novelcrafter/inlineDiffState";
import type { StreamBodyTriggerParams } from "@/lib/features/novelcrafter/streamRequestBody";
import {
  markdownToTiptapDoc,
  tiptapDocToMarkdown,
  type TiptapJsonDoc,
} from "@/lib/features/novelcrafter/tiptapMarkdown";
import type { TriggerNovelcrafterStreamParams } from "../utils/novelcrafterStreamTypes";

export interface UseInlineAiDiffOptions {
  storyId: string;
  promotedDraftStoryId?: string | null;
  activeChapterId: string;
  isEditorMounted: boolean;
  getEditor: () => Editor | null;
  onMarkSyncedMarkdown?: (nextMarkdown: string) => void;
  onCommitMarkdown: (chapterId: string, nextMarkdown: string, wordsAdded: number) => void;
  onTriggerStream?: (params: TriggerNovelcrafterStreamParams) => Promise<void>;
  onStopStream?: () => void;
}

function hasLiveEditor(ed: Editor | null): ed is Editor {
  if (!ed || ed.isDestroyed) return false;
  try {
    return Boolean(ed.view && !ed.view.isDestroyed);
  } catch {
    // Tiptap throws when accessing `.view` before mount or after teardown.
    return false;
  }
}

function removePreviewFromEditor(ed: Editor | null, range: { from: number; to: number }): void {
  if (!hasLiveEditor(ed) || range.to <= range.from) return;
  const maxPos = ed.state.doc.content.size;
  const from = Math.max(0, Math.min(range.from, maxPos));
  const to = Math.max(from, Math.min(range.to, maxPos));
  if (to <= from) return;
  ed.view.dispatch(ed.state.tr.delete(from, to).setMeta("addToHistory", false));
}

export function useInlineAiDiff({
  storyId,
  promotedDraftStoryId = null,
  activeChapterId,
  isEditorMounted,
  getEditor,
  onMarkSyncedMarkdown,
  onCommitMarkdown,
  onTriggerStream,
  onStopStream,
}: UseInlineAiDiffOptions) {
  const [diffState, setDiffState] = useState<InlineAiDiffState | null>(null);
  const diffRef = useRef<InlineAiDiffState | null>(null);
  diffRef.current = diffState;
  const prevStoryIdRef = useRef(storyId);

  const setDiff = useCallback((next: InlineAiDiffState | null) => {
    diffRef.current = next;
    setDiffState(next);
  }, []);

  const discard = useCallback(() => {
    const cur = diffRef.current;
    if (!cur) return false;
    if (cur.status === "streaming") onStopStream?.();
    removePreviewFromEditor(getEditor(), cur.generatedRange);
    setDiff(null);
    return true;
  }, [getEditor, onStopStream, setDiff]);

  useEffect(() => {
    const prevStoryId = prevStoryIdRef.current;
    const storyChanged = prevStoryId !== storyId;
    prevStoryIdRef.current = storyId;
    const cur = diffRef.current;
    if (!cur) return;
    const isDraftPromotion =
      storyChanged &&
      prevStoryId === "draft" &&
      storyId !== "draft" &&
      promotedDraftStoryId === storyId;
    if (
      (storyChanged && !isDraftPromotion) ||
      !isEditorMounted ||
      cur.chapterId !== activeChapterId
    ) {
      if (cur.status === "streaming") onStopStream?.();
      removePreviewFromEditor(getEditor(), cur.generatedRange);
      setDiff(null);
    }
  }, [
    activeChapterId,
    getEditor,
    isEditorMounted,
    onStopStream,
    promotedDraftStoryId,
    setDiff,
    storyId,
  ]);

  const startDiffSession = useCallback(
    (params: {
      chapterId: string;
      kind: InlineAiDiffKind;
      originalRange: { from: number; to: number; text: string } | null;
      insertAt?: number;
      retryParams: StreamBodyTriggerParams;
      beatId?: string;
    }) => {
      const prev = diffRef.current;
      if (prev) removePreviewFromEditor(getEditor(), prev.generatedRange);

      const ed = getEditor();
      let resolvedInsertAt = params.insertAt ?? 1;
      if (typeof params.insertAt !== "number" && hasLiveEditor(ed)) {
        if (params.originalRange) {
          resolvedInsertAt = params.originalRange.to;
        } else {
          const selTo = ed.state.selection.to;
          resolvedInsertAt = Math.max(1, Math.min(selTo, ed.state.doc.content.size));
        }
      }
      if (hasLiveEditor(ed)) {
        resolvedInsertAt = Math.max(0, Math.min(resolvedInsertAt, ed.state.doc.content.size));
      }

      const id = `diff-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const next = createInlineAiDiffSession({
        id,
        chapterId: params.chapterId,
        kind: params.kind,
        originalRange: params.originalRange,
        insertAt: resolvedInsertAt,
        retryParams: params.retryParams,
        beatId: params.beatId,
      });
      setDiff(next);
      return next;
    },
    [getEditor, setDiff]
  );

  const appendStreamFullContent = useCallback(
    (chapterId: string, fullContent: string) => {
      const cur = diffRef.current;
      if (!cur || cur.chapterId !== chapterId || cur.status !== "streaming") return;
      const ed = getEditor();
      if (!hasLiveEditor(ed)) return;

      const text = fullContent.replace(/^\n+/, "");
      const maxPos = ed.state.doc.content.size;
      const from = Math.max(0, Math.min(cur.generatedRange.from, maxPos));
      const to = Math.max(from, Math.min(cur.generatedRange.to, maxPos));

      const tr = ed.state.tr;
      if (to > from) tr.delete(from, to);
      if (text) tr.insertText(text, from, from);
      tr.setMeta("addToHistory", false);
      const nextTo = text ? tr.mapping.map(to, 1) : from;
      ed.view.dispatch(tr);

      setDiff({
        ...cur,
        generatedRange: { from, to: nextTo },
        generatedMarkdown: text,
      });
    },
    [getEditor, setDiff]
  );

  const finishStreamSession = useCallback(
    (chapterId: string, reason: string, finalContent: string) => {
      const cur = diffRef.current;
      if (!cur || cur.chapterId !== chapterId) return;
      const clean = finalContent.trim();
      if (!clean || (reason === "error" && !cur.generatedMarkdown.trim())) {
        removePreviewFromEditor(getEditor(), cur.generatedRange);
        setDiff(null);
        return;
      }
      if (clean !== cur.generatedMarkdown) {
        appendStreamFullContent(chapterId, clean);
      }
      const latest = diffRef.current;
      if (latest) {
        setDiff({
          ...latest,
          status: "pending_review",
          generatedMarkdown: clean,
        });
      }
    },
    [appendStreamFullContent, getEditor, setDiff]
  );

  const accept = useCallback(() => {
    const cur = diffRef.current;
    if (!cur || cur.status !== "pending_review") return false;
    const ed = getEditor();
    if (!hasLiveEditor(ed)) {
      setDiff(null);
      return false;
    }

    // Step 1: Strip temporary streaming preview without dirtying Undo history.
    removePreviewFromEditor(ed, cur.generatedRange);

    const maxPos = ed.state.doc.content.size;
    const targetFrom = cur.originalRange
      ? Math.max(0, Math.min(cur.originalRange.from, maxPos))
      : Math.max(0, Math.min(cur.generatedRange.from, maxPos));
    const targetTo = cur.originalRange
      ? Math.max(targetFrom, Math.min(cur.originalRange.to, maxPos))
      : targetFrom;

    // Step 2: Commit generated markdown as ONE history-tracked transaction.
    const parsedDoc = markdownToTiptapDoc(cur.generatedMarkdown);
    const docNode = ed.schema.nodeFromJSON(parsedDoc);
    const isSingleInlinePara =
      cur.kind === "rewrite" &&
      parsedDoc.content.length === 1 &&
      parsedDoc.content[0].type === "paragraph" &&
      !cur.generatedMarkdown.includes("\n\n");

    const replacementContent: Fragment = isSingleInlinePara
      ? (docNode.firstChild?.content ?? Fragment.empty)
      : docNode.content;

    const commitTr = ed.state.tr.replaceWith(targetFrom, targetTo, replacementContent);
    ed.view.dispatch(commitTr);

    const nextMd = tiptapDocToMarkdown(ed.getJSON() as TiptapJsonDoc);
    const originalWords = cur.originalRange ? countChapterWords(cur.originalRange.text) : 0;
    const addedWords = Math.max(0, countChapterWords(cur.generatedMarkdown) - originalWords);

    setDiff(null);
    onMarkSyncedMarkdown?.(nextMd);
    onCommitMarkdown(cur.chapterId, nextMd, addedWords);
    return true;
  }, [getEditor, onCommitMarkdown, onMarkSyncedMarkdown, setDiff]);

  const startStaticInsertSession = useCallback(
    (params: {
      chapterId: string;
      markdown: string;
      insertAt?: number;
    }): InlineAiDiffState | null => {
      const clean = params.markdown.trim();
      if (!clean) return null;
      const prev = diffRef.current;
      if (prev) removePreviewFromEditor(getEditor(), prev.generatedRange);

      const ed = getEditor();
      if (!hasLiveEditor(ed)) return null;
      const maxPos = ed.state.doc.content.size;
      const resolvedInsertAt =
        typeof params.insertAt === "number"
          ? Math.max(0, Math.min(params.insertAt, maxPos))
          : Math.max(1, Math.min(ed.state.selection.to, maxPos));

      const tr = ed.state.tr
        .insertText(clean, resolvedInsertAt, resolvedInsertAt)
        .setMeta("addToHistory", false);
      const nextTo = tr.mapping.map(resolvedInsertAt, 1);
      ed.view.dispatch(tr);

      const id = `diff-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const next: InlineAiDiffState = {
        ...createInlineAiDiffSession({
          id,
          chapterId: params.chapterId,
          kind: "write",
          originalRange: null,
          insertAt: resolvedInsertAt,
          retryParams: { feature: "write", writeMode: "guided" },
          allowRetry: false,
        }),
        status: "pending_review",
        generatedRange: { from: resolvedInsertAt, to: nextTo },
        generatedMarkdown: clean,
      };
      setDiff(next);
      return next;
    },
    [getEditor, setDiff]
  );

  const retry = useCallback(
    async (modifier: InlineAiDiffModifier) => {
      const cur = diffRef.current;
      if (!cur || cur.allowRetry === false || !onTriggerStream) return;
      const nextBase = buildRetryStreamParams(cur.retryParams, modifier);
      const originalRange = cur.originalRange;
      const generatedFrom = cur.generatedRange.from;
      const kind = cur.kind;
      const beatId = cur.beatId;

      removePreviewFromEditor(getEditor(), cur.generatedRange);
      setDiff(null);

      await onTriggerStream({
        ...nextBase,
        inlineTarget: {
          kind,
          ...(beatId ? { beatId } : {}),
          ...(originalRange ? { selectionRange: originalRange } : { insertAtPos: generatedFrom }),
        },
      });
    },
    [getEditor, onTriggerStream, setDiff]
  );

  useEffect(() => {
    if (!isEditorMounted || !diffState || diffState.status !== "pending_review") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!hasLiveEditor(getEditor())) return;
      const active = document.activeElement;
      if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) return;
      e.preventDefault();
      accept();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [accept, diffState, getEditor, isEditorMounted]);

  const inlineDiffDecorationSpec = useMemo(
    () =>
      diffState
        ? {
            originalRange: diffState.originalRange
              ? { from: diffState.originalRange.from, to: diffState.originalRange.to }
              : null,
            generatedRange: diffState.generatedRange,
          }
        : null,
    [diffState]
  );

  return {
    diffState,
    isInlineStreaming: diffState?.status === "streaming",
    isInlineReviewPending: diffState !== null,
    inlineDiffDecorationSpec,
    startDiffSession,
    appendStreamFullContent,
    finishStreamSession,
    startStaticInsertSession,
    accept,
    discard,
    retry,
  };
}
