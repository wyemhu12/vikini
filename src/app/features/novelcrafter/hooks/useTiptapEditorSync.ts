// /app/features/novelcrafter/hooks/useTiptapEditorSync.ts
"use client";

import { useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  findCodexMentionRanges,
  type CodexMentionRange,
} from "@/lib/features/novelcrafter/codexMatcher";
import {
  buildTiptapDecorationsInput,
  NC_DECORATIONS_PLUGIN_KEY,
  type InlineDiffDecorationSpec,
  type SearchDecorationMatch,
  type TiptapDecorationsInput,
} from "@/lib/features/novelcrafter/tiptapDecorationsPlugin";
import {
  markdownToPlainText,
  markdownToTiptapDoc,
} from "@/lib/features/novelcrafter/tiptapMarkdown";
import { buildProseMirrorTextIndex } from "@/lib/features/novelcrafter/tiptapPosMap";
import type { NovelcrafterFeedbackItem, StoryBible } from "@/lib/features/novelcrafter/types";
import {
  EMPTY_FORMAT_KEY,
  hasLiveView,
  parseActiveFormats,
  readActiveFormatKey,
  type ActiveManuscriptFormats,
} from "../utils/tiptapEditorHelpers";

export interface UseTiptapEditorSyncParams {
  editor: Editor | null;
  editorRef: MutableRefObject<Editor | null>;
  decoInputRef: MutableRefObject<TiptapDecorationsInput>;
  chapterId: string;
  content: string;
  externalSyncRevision: number;
  readOnly: boolean;
  ariaLabel?: string;
  feedbackItems: readonly NovelcrafterFeedbackItem[];
  activeFeedbackId: string | null;
  storyBible: StoryBible;
  activeParagraphFocus: boolean;
  searchMatches?: readonly SearchDecorationMatch[];
  inlineDiff?: InlineDiffDecorationSpec | null;
  isComposingRef: MutableRefObject<boolean>;
  suppressEmitRef: MutableRefObject<boolean>;
  lastEmittedRef: MutableRefObject<string>;
  lastChapterIdRef: MutableRefObject<string>;
  lastSyncRevRef: MutableRefObject<number>;
  cancelDebounce: () => void;
  onActiveFormatsChange?: (formats: ActiveManuscriptFormats) => void;
}

export function useTiptapEditorSync(params: UseTiptapEditorSyncParams) {
  const {
    editor,
    editorRef,
    decoInputRef,
    chapterId,
    content,
    externalSyncRevision,
    readOnly,
    ariaLabel,
    feedbackItems,
    activeFeedbackId,
    storyBible,
    activeParagraphFocus,
    searchMatches,
    inlineDiff,
    isComposingRef,
    suppressEmitRef,
    lastEmittedRef,
    lastChapterIdRef,
    lastSyncRevRef,
    cancelDebounce,
    onActiveFormatsChange,
  } = params;

  const [codexRanges, setCodexRanges] = useState<CodexMentionRange[]>(() =>
    findCodexMentionRanges(storyBible, markdownToPlainText(content))
  );
  useEffect(() => {
    const timer = setTimeout(() => {
      const ed = editorRef.current;
      const plain = hasLiveView(ed)
        ? buildProseMirrorTextIndex(ed.state.doc).plainText
        : markdownToPlainText(content);
      setCodexRanges(findCodexMentionRanges(storyBible, plain));
    }, 250);
    return () => clearTimeout(timer);
  }, [storyBible, content, editorRef]);

  decoInputRef.current = useMemo(() => {
    const ed = editorRef.current;
    const plainText = hasLiveView(ed)
      ? buildProseMirrorTextIndex(ed.state.doc).plainText
      : markdownToPlainText(content);
    return buildTiptapDecorationsInput({
      plainText,
      codexRanges,
      feedbackItems,
      activeFeedbackId,
      searchMatches,
      inlineDiff,
      activeParagraphFocus,
    });
  }, [
    activeFeedbackId,
    activeParagraphFocus,
    codexRanges,
    content,
    editorRef,
    feedbackItems,
    inlineDiff,
    searchMatches,
  ]);

  useEffect(() => {
    if (readOnly) {
      cancelDebounce();
    }
    if (hasLiveView(editor) && editor.isEditable !== !readOnly) {
      editor.setEditable(!readOnly, false);
    }
  }, [cancelDebounce, editor, readOnly]);

  useEffect(() => {
    if (!hasLiveView(editor)) return;
    if (ariaLabel) {
      editor.view.dom.setAttribute("aria-label", ariaLabel);
    } else {
      editor.view.dom.removeAttribute("aria-label");
    }
  }, [ariaLabel, editor]);

  useEffect(() => {
    if (!hasLiveView(editor) || isComposingRef.current) {
      if (lastChapterIdRef.current !== chapterId) {
        isComposingRef.current = false;
        lastChapterIdRef.current = chapterId;
        lastSyncRevRef.current = externalSyncRevision;
        lastEmittedRef.current = content;
        cancelDebounce();
      }
      return;
    }
    if (lastChapterIdRef.current !== chapterId) {
      isComposingRef.current = false;
      lastChapterIdRef.current = chapterId;
      lastSyncRevRef.current = externalSyncRevision;
      lastEmittedRef.current = content;
      cancelDebounce();
      return;
    }
    const revChanged = lastSyncRevRef.current !== externalSyncRevision;
    lastSyncRevRef.current = externalSyncRevision;
    if (revChanged || content !== lastEmittedRef.current) {
      cancelDebounce();
      suppressEmitRef.current = true;
      editor.commands.setContent(markdownToTiptapDoc(content), { emitUpdate: false });
      lastEmittedRef.current = content;
      suppressEmitRef.current = false;
    }
  }, [
    cancelDebounce,
    chapterId,
    content,
    editor,
    externalSyncRevision,
    isComposingRef,
    lastChapterIdRef,
    lastEmittedRef,
    lastSyncRevRef,
    suppressEmitRef,
  ]);

  useEffect(() => {
    if (hasLiveView(editor)) {
      editor.view.dispatch(editor.state.tr.setMeta(NC_DECORATIONS_PLUGIN_KEY, true));
    }
  }, [
    activeFeedbackId,
    activeParagraphFocus,
    codexRanges,
    editor,
    feedbackItems,
    inlineDiff,
    searchMatches,
  ]);

  const formatKey =
    useEditorState({
      editor,
      selector: ({ editor: ed }): string => readActiveFormatKey(ed),
    }) ?? EMPTY_FORMAT_KEY;

  const activeFormats = useMemo<ActiveManuscriptFormats>(
    () => parseActiveFormats(formatKey),
    [formatKey]
  );

  const onActiveFormatsChangeRef = useRef(onActiveFormatsChange);
  onActiveFormatsChangeRef.current = onActiveFormatsChange;
  const lastEmittedFormatKeyRef = useRef(EMPTY_FORMAT_KEY);
  useEffect(() => {
    if (lastEmittedFormatKeyRef.current === formatKey) {
      return;
    }
    lastEmittedFormatKeyRef.current = formatKey;
    onActiveFormatsChangeRef.current?.(activeFormats);
  }, [activeFormats, formatKey]);

  return { activeFormats };
}
