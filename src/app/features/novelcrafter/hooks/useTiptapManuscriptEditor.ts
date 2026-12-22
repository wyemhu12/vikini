// /app/features/novelcrafter/hooks/useTiptapManuscriptEditor.ts
"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import Placeholder from "@tiptap/extension-placeholder";
import { useEditor, ReactNodeViewRenderer, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { countChapterWords } from "@/lib/features/novelcrafter/draftReconciler";
import type {
  InlineDiffDecorationSpec,
  SearchDecorationMatch,
  TiptapDecorationsInput,
} from "@/lib/features/novelcrafter/tiptapDecorationsPlugin";
import {
  markdownToTiptapDoc,
  tiptapDocToMarkdown,
  type ManuscriptFormat,
  type TiptapJsonDoc,
} from "@/lib/features/novelcrafter/tiptapMarkdown";
import {
  buildProseMirrorTextIndex,
  mapTextRangeToPm,
  type EditorSelectionRange,
} from "@/lib/features/novelcrafter/tiptapPosMap";
import { createSceneBeatNodeExtension } from "@/lib/features/novelcrafter/tiptapSceneBeatNode";
import type { SlashCommandId, SlashMenuState } from "@/lib/features/novelcrafter/tiptapSlashPlugin";
import type { NovelcrafterFeedbackItem, StoryBible } from "@/lib/features/novelcrafter/types";
import SceneBeatNodeView from "../components/SceneBeatNodeView";
import {
  applyManuscriptFormat,
  createManuscriptEditorProps,
  createNcPluginExtension,
  handleEditorSelectionUpdate,
  hasLiveView,
  insertSceneBeatBlock,
  runSlashMenuCommand,
  scrollEditorPosIntoContainer,
  type ActiveManuscriptFormats,
} from "../utils/tiptapEditorHelpers";
import { createManuscriptEditorHandleMethods } from "../utils/tiptapHandleMethods";
import { useTiptapEditorSync } from "./useTiptapEditorSync";

export type { ActiveManuscriptFormats };

export interface UseTiptapManuscriptEditorOptions {
  chapterId: string;
  content: string;
  externalSyncRevision?: number;
  readOnly: boolean;
  placeholder?: string;
  ariaLabel?: string;
  feedbackItems: readonly NovelcrafterFeedbackItem[];
  activeFeedbackId: string | null;
  storyBible: StoryBible;
  typewriterScroll?: boolean;
  activeParagraphFocus?: boolean;
  searchMatches?: readonly SearchDecorationMatch[];
  inlineDiff?: InlineDiffDecorationSpec | null;
  scrollContainerRef?: RefObject<HTMLDivElement | null>;
  onChangeContent: (nextContent: string) => void;
  onLocalWordCountChange?: (words: number) => void;
  onSelectionChange: (selection: EditorSelectionRange | null) => void;
  onToggleQuickEdit?: () => void;
  onActiveFormatsChange?: (formats: ActiveManuscriptFormats) => void;
}

export function useTiptapManuscriptEditor(options: UseTiptapManuscriptEditorOptions) {
  const {
    chapterId,
    content,
    externalSyncRevision = 0,
    readOnly,
    placeholder = "",
    feedbackItems,
    activeFeedbackId,
    storyBible,
    activeParagraphFocus = false,
    searchMatches,
    inlineDiff,
    scrollContainerRef,
  } = options;

  const isComposingRef = useRef(false);
  const suppressEmitRef = useRef(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastEmittedRef = useRef(content);
  const lastChapterIdRef = useRef(chapterId);
  const lastSyncRevRef = useRef(externalSyncRevision);
  const editorRef = useRef<Editor | null>(null);
  const decoInputRef = useRef<TiptapDecorationsInput>({});
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const pendingEmitCallbackRef = useRef<((nextContent: string) => void) | null>(null);

  const [slashState, setSlashState] = useState<SlashMenuState>({
    active: false,
    query: "",
    range: null,
  });
  const [slashSelectedIndex, setSlashSelectedIndex] = useState(0);
  const [slashCoords, setSlashCoords] = useState<{ top: number; left: number } | null>(null);
  const slashStateRef = useRef(slashState);
  slashStateRef.current = slashState;
  const slashIdxRef = useRef(slashSelectedIndex);
  slashIdxRef.current = slashSelectedIndex;

  const cancelDebounce = useCallback(() => {
    if (debounceRef.current !== null) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
  }, []);

  const scheduleDocEmit = useCallback(
    (ed: Editor, delayMs = 300) => {
      if (optionsRef.current.readOnly) {
        return;
      }
      const plain = buildProseMirrorTextIndex(ed.state.doc).plainText;
      optionsRef.current.onLocalWordCountChange?.(countChapterWords(plain));
      pendingEmitCallbackRef.current = optionsRef.current.onChangeContent;
      cancelDebounce();
      debounceRef.current = setTimeout(() => {
        debounceRef.current = null;
        const emit = pendingEmitCallbackRef.current ?? optionsRef.current.onChangeContent;
        pendingEmitCallbackRef.current = null;
        const cur = editorRef.current;
        if (
          !hasLiveView(cur) ||
          isComposingRef.current ||
          suppressEmitRef.current ||
          optionsRef.current.readOnly
        ) {
          return;
        }
        const md = tiptapDocToMarkdown(cur.getJSON() as TiptapJsonDoc);
        lastEmittedRef.current = md;
        emit(md);
      }, delayMs);
    },
    [cancelDebounce]
  );

  const flushPendingChanges = useCallback((): string => {
    const hadPending = debounceRef.current !== null;
    const pendingEmit = pendingEmitCallbackRef.current;
    cancelDebounce();
    pendingEmitCallbackRef.current = null;
    if (optionsRef.current.readOnly) {
      return optionsRef.current.content;
    }
    const ed = editorRef.current;
    const chapterMismatch = lastChapterIdRef.current !== optionsRef.current.chapterId;
    if (chapterMismatch || !hasLiveView(ed)) {
      if (hadPending && pendingEmit && hasLiveView(ed)) {
        const oldMd = tiptapDocToMarkdown(ed.getJSON() as TiptapJsonDoc);
        if (oldMd !== lastEmittedRef.current) {
          lastEmittedRef.current = oldMd;
          pendingEmit(oldMd);
        }
      }
      return chapterMismatch ? optionsRef.current.content : lastEmittedRef.current;
    }
    const md = tiptapDocToMarkdown(ed.getJSON() as TiptapJsonDoc);
    if ((hadPending || md !== lastEmittedRef.current) && md !== lastEmittedRef.current) {
      lastEmittedRef.current = md;
      (pendingEmit ?? optionsRef.current.onChangeContent)(md);
    }
    return md;
  }, [cancelDebounce]);

  const markSyncedMarkdown = useCallback(
    (markdown: string) => {
      cancelDebounce();
      pendingEmitCallbackRef.current = null;
      lastEmittedRef.current = markdown;
    },
    [cancelDebounce]
  );

  const discardPendingChanges = useCallback(() => {
    cancelDebounce();
    pendingEmitCallbackRef.current = null;
  }, [cancelDebounce]);

  const scrollPosIntoContainer = useCallback(
    (ed: Editor, pos: number, targetRatio = 0.5) =>
      scrollEditorPosIntoContainer(ed, scrollContainerRef, pos, targetRatio),
    [scrollContainerRef]
  );

  const insertBeatBlock = useCallback(
    (atPos?: number, initialPrompt = "") =>
      insertSceneBeatBlock(editorRef.current, optionsRef.current.readOnly, atPos, initialPrompt),
    []
  );

  const executeSlashCommand = useCallback(
    (cmdId: SlashCommandId) =>
      runSlashMenuCommand(
        editorRef.current,
        slashStateRef.current,
        cmdId,
        () => {
          setSlashState({ active: false, query: "", range: null });
          setSlashSelectedIndex(0);
        },
        insertBeatBlock,
        optionsRef.current.readOnly
      ),
    [insertBeatBlock]
  );

  const ncPluginExt = useMemo(
    () =>
      createNcPluginExtension({
        getDecoInput: () => decoInputRef.current,
        getEditor: () => editorRef.current,
        onToggleQuickEdit: () => optionsRef.current.onToggleQuickEdit?.(),
        setSlashState,
        setSlashSelectedIndex,
        setSlashCoords,
      }),
    []
  );

  const sceneBeatExt = useMemo(
    () => createSceneBeatNodeExtension(() => ReactNodeViewRenderer(SceneBeatNodeView)),
    []
  );

  const editor = useEditor(
    {
      immediatelyRender: false,
      shouldRerenderOnTransaction: false,
      editable: !readOnly,
      extensions: [
        StarterKit.configure({
          codeBlock: false,
          code: false,
          link: false,
          underline: false,
          heading: { levels: [1, 2, 3] },
        }),
        Placeholder.configure({ placeholder }),
        sceneBeatExt,
        ncPluginExt,
      ],
      content: markdownToTiptapDoc(content),
      editorProps: createManuscriptEditorProps({
        isComposingRef,
        suppressEmitRef,
        editorRef,
        slashStateRef,
        slashIdxRef,
        ariaLabel: options.ariaLabel,
        scheduleDocEmit,
        setSlashSelectedIndex,
        setSlashState,
        setSlashCoords,
        executeSlashCommand,
      }),
      onUpdate: ({ editor: ed }) => {
        if (!isComposingRef.current && !suppressEmitRef.current && ed.isEditable) {
          scheduleDocEmit(ed, 300);
        }
      },
      onSelectionUpdate: ({ editor: ed }) =>
        handleEditorSelectionUpdate({
          editor: ed,
          isComposing: isComposingRef.current,
          typewriterScroll: optionsRef.current.typewriterScroll,
          onSelectionChange: optionsRef.current.onSelectionChange,
          scrollPosIntoContainer,
        }),
    },
    [chapterId]
  );

  editorRef.current = editor;
  useLayoutEffect(() => {
    return () => {
      if (debounceRef.current !== null) {
        flushPendingChanges();
      }
    };
  }, [chapterId, flushPendingChanges]);
  useEffect(() => () => cancelDebounce(), [cancelDebounce]);

  const { activeFormats } = useTiptapEditorSync({
    editor,
    editorRef,
    decoInputRef,
    chapterId,
    content,
    externalSyncRevision,
    readOnly,
    ariaLabel: options.ariaLabel,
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
    onActiveFormatsChange: options.onActiveFormatsChange,
  });

  const applyFormat = useCallback(
    (fmt: ManuscriptFormat) =>
      applyManuscriptFormat(editorRef.current, fmt, optionsRef.current.readOnly),
    []
  );

  const focusRange = useCallback(
    (start: number, end: number) => {
      const ed = editorRef.current;
      if (!hasLiveView(ed)) return;
      const pm = mapTextRangeToPm(buildProseMirrorTextIndex(ed.state.doc), start, end);
      if (!pm) return;
      ed.chain().focus().setTextSelection(pm).run();
      scrollPosIntoContainer(ed, pm.from, 0.5);
    },
    [scrollPosIntoContainer]
  );

  const handleMethods = useMemo(
    () =>
      createManuscriptEditorHandleMethods({
        getEditor: () => editorRef.current,
        isReadOnly: () => optionsRef.current.readOnly,
        getContent: () => optionsRef.current.content,
        getFeedbackItems: () => optionsRef.current.feedbackItems,
        flushPendingChanges,
        focusRange,
      }),
    [flushPendingChanges, focusRange]
  );

  return {
    editor,
    activeFormats,
    slashState,
    slashSelectedIndex,
    slashCoords,
    setSlashSelectedIndex,
    executeSlashCommand,
    dismissSlashMenu: () => setSlashState({ active: false, query: "", range: null }),
    applyFormat,
    insertBeatBlock,
    focusRange,
    flushPendingChanges,
    markSyncedMarkdown,
    discardPendingChanges,
    scrollToSearchMatch: focusRange,
    ...handleMethods,
  };
}
