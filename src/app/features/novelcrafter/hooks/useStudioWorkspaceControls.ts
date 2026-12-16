// /app/features/novelcrafter/hooks/useStudioWorkspaceControls.ts
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SearchDecorationMatch } from "@/lib/features/novelcrafter/tiptapDecorationsPlugin";
import type { ManuscriptEditorHandle } from "../components/ChapterManuscriptEditor";
import type { ActiveManuscriptFormats } from "./useTiptapManuscriptEditor";

const DEFAULT_FORMATS: ActiveManuscriptFormats = {
  bold: false,
  italic: false,
  strike: false,
  h1: false,
  h2: false,
  blockquote: false,
  ul: false,
  ol: false,
};

export function useStudioWorkspaceControls(activeChapterId: string) {
  const [focusMode, setFocusMode] = useState(false);
  const [findReplaceOpen, setFindReplaceOpen] = useState(false);
  const [findReplaceShowReplace, setFindReplaceShowReplace] = useState(false);
  const [searchMatches, setSearchMatches] = useState<SearchDecorationMatch[]>([]);
  const [activeFormats, setActiveFormats] = useState<ActiveManuscriptFormats>(DEFAULT_FORMATS);
  const [externalSyncRevision, setExternalSyncRevision] = useState(0);
  const [liveWordCount, setLiveWordCount] = useState<number | null>(null);

  const editorHandleRef = useRef<ManuscriptEditorHandle | null>(null);
  const scrollTopByChapterRef = useRef<Record<string, number>>({});

  const bumpExternalSyncRevision = useCallback(() => {
    setExternalSyncRevision((prev) => prev + 1);
  }, []);

  const getFreshChapterProse = useCallback((): string | undefined => {
    return editorHandleRef.current?.flushPendingChanges();
  }, []);

  const openFindReplace = useCallback((withReplace = false) => {
    setFindReplaceOpen(true);
    if (withReplace) setFindReplaceShowReplace(true);
  }, []);

  const closeFindReplace = useCallback(() => {
    setFindReplaceOpen(false);
    setSearchMatches([]);
  }, []);

  const toggleFindReplace = useCallback(() => {
    setFindReplaceOpen((prev) => {
      if (prev) setSearchMatches([]);
      return !prev;
    });
  }, []);

  const saveChapterScrollTop = useCallback((chId: string, scrollTop: number) => {
    scrollTopByChapterRef.current[chId] = Math.max(0, scrollTop);
  }, []);

  const getSavedChapterScrollTop = useCallback((chId: string): number => {
    return scrollTopByChapterRef.current[chId] ?? 0;
  }, []);

  useEffect(() => {
    setLiveWordCount(null);
  }, [activeChapterId]);

  return {
    focusMode,
    setFocusMode,
    toggleFocusMode: useCallback(() => setFocusMode((p) => !p), []),
    findReplaceOpen,
    findReplaceShowReplace,
    toggleReplaceRow: useCallback(() => setFindReplaceShowReplace((p) => !p), []),
    openFindReplace,
    closeFindReplace,
    toggleFindReplace,
    searchMatches,
    setSearchMatches,
    activeFormats,
    setActiveFormats,
    externalSyncRevision,
    bumpExternalSyncRevision,
    liveWordCount,
    setLiveWordCount,
    editorHandleRef,
    getFreshChapterProse,
    saveChapterScrollTop,
    getSavedChapterScrollTop,
  };
}
