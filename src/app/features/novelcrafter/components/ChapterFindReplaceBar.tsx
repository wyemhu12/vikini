// /app/features/novelcrafter/components/ChapterFindReplaceBar.tsx
"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Replace, Search, X } from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import {
  findMatchesAcrossChapters,
  findMatchesInText,
  replaceAllAcrossChapters,
  type SearchOptions,
} from "@/lib/features/novelcrafter/findReplaceEngine";
import type { SearchDecorationMatch } from "@/lib/features/novelcrafter/tiptapDecorationsPlugin";
import { confirm } from "@/lib/store/confirmStore";
import { toast } from "@/lib/store/toastStore";
import { cn } from "@/lib/utils/cn";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";

export interface ChapterFindReplaceBarProps {
  open: boolean;
  showReplace: boolean;
  onToggleReplace: () => void;
  onClose: () => void;
  activeChapterId: string;
  chapters: ReadonlyArray<{ id: string; title: string; content: string }>;
  getEditorPlainText: () => string;
  onHighlightMatches: (matches: SearchDecorationMatch[]) => void;
  onScrollToMatchIndex: (query: string, matchIndex: number, opts: SearchOptions) => void;
  onReplaceCurrentMatch: (
    query: string,
    replacement: string,
    matchIndex: number,
    opts: SearchOptions
  ) => boolean;
  onReplaceAllInCurrentChapter: (query: string, replacement: string, opts: SearchOptions) => number;
  onBatchUpdateChapters: (updates: Record<string, string>) => void;
  onBumpExternalSyncRevision: () => void;
  onJumpToChapterMatch: (
    chapterId: string,
    matchIndex: number,
    query: string,
    opts: SearchOptions
  ) => void;
}

export default function ChapterFindReplaceBar({
  open,
  showReplace,
  onToggleReplace,
  onClose,
  activeChapterId,
  chapters,
  getEditorPlainText,
  onHighlightMatches,
  onScrollToMatchIndex,
  onReplaceCurrentMatch,
  onReplaceAllInCurrentChapter,
  onBatchUpdateChapters,
  onBumpExternalSyncRevision,
  onJumpToChapterMatch,
}: ChapterFindReplaceBarProps) {
  const { t } = useLanguage();
  const [scope, setScope] = useState<"this_chapter" | "all_chapters">("this_chapter");
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [revision, setRevision] = useState(0);

  const searchOpts: SearchOptions = useMemo(
    () => ({ caseSensitive, wholeWord }),
    [caseSensitive, wholeWord]
  );

  const inChapterMatches = useMemo(() => {
    if (!open || !query) return [];
    void revision;
    return findMatchesInText(getEditorPlainText(), query, searchOpts);
  }, [getEditorPlainText, open, query, revision, searchOpts]);

  const crossChapterGroups = useMemo(() => {
    if (!open || !query || scope !== "all_chapters") return [];
    void revision;
    return findMatchesAcrossChapters(chapters, query, searchOpts);
  }, [chapters, open, query, revision, scope, searchOpts]);

  const clampedIdx =
    inChapterMatches.length === 0 ? 0 : Math.min(currentIdx, inChapterMatches.length - 1);

  const onHighlightMatchesRef = useRef(onHighlightMatches);
  onHighlightMatchesRef.current = onHighlightMatches;
  const lastHighlightSigRef = useRef<string>("");

  useEffect(() => {
    const nextList =
      open && query
        ? inChapterMatches.map((m, i) => ({
            start: m.start,
            end: m.end,
            isActive: i === clampedIdx,
          }))
        : [];
    const sig = nextList.map((m) => `${m.start}:${m.end}:${m.isActive ? 1 : 0}`).join("|");
    if (sig === lastHighlightSigRef.current) return;
    lastHighlightSigRef.current = sig;
    onHighlightMatchesRef.current(nextList);
  }, [clampedIdx, inChapterMatches, open, query]);

  if (!open) return null;

  const stepMatch = (delta: 1 | -1) => {
    if (inChapterMatches.length === 0) return;
    const next = (clampedIdx + delta + inChapterMatches.length) % inChapterMatches.length;
    setCurrentIdx(next);
    onScrollToMatchIndex(query, next, searchOpts);
  };

  const handleReplaceSingle = () => {
    if (!query || inChapterMatches.length === 0) return;
    const ok = onReplaceCurrentMatch(query, replacement, clampedIdx, searchOpts);
    if (ok) {
      setRevision((r) => r + 1);
    }
  };

  const handleReplaceAll = async () => {
    if (!query) return;
    if (scope === "this_chapter") {
      const count = onReplaceAllInCurrentChapter(query, replacement, searchOpts);
      if (count > 0) {
        setRevision((r) => r + 1);
        toast.success(t("novelcrafterFindReplacedCount").replace("{count}", String(count)));
      }
      return;
    }

    const totalMatches = crossChapterGroups.reduce((sum, g) => sum + g.matches.length, 0);
    if (totalMatches === 0) return;
    const confirmed = await confirm({
      title: t("novelcrafterFindReplaceAllConfirmTitle"),
      description: t("novelcrafterFindReplaceAllConfirmDesc")
        .replace("{count}", String(totalMatches))
        .replace("{chapters}", String(crossChapterGroups.length)),
      variant: "default",
    });
    if (!confirmed) return;

    const result = replaceAllAcrossChapters(chapters, query, replacement, searchOpts);
    if (result.totalReplacements > 0) {
      onBatchUpdateChapters(result.updates);
      onBumpExternalSyncRevision();
      setRevision((r) => r + 1);
      toast.success(
        t("novelcrafterFindReplacedCount").replace("{count}", String(result.totalReplacements))
      );
    }
  };

  return (
    <div
      role="search"
      aria-label={t("novelcrafterFindReplaceAria")}
      data-testid="chapter-find-replace-bar"
      className="mx-3 md:mx-auto md:max-w-3xl mt-2 rounded-xl border border-(--line) bg-(--surface)/95 p-2.5 shadow-sm space-y-2 shrink-0"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleReplace}
          aria-expanded={showReplace}
          aria-label={t("novelcrafterToggleReplaceBtn")}
          className="p-1.5 rounded-md border border-(--line) bg-(--raised) text-(--muted) hover:text-(--text)"
        >
          <Replace className="w-3.5 h-3.5" />
        </button>

        <div className="relative flex-1 min-w-44">
          <Search className="w-3.5 h-3.5 text-(--muted) absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCurrentIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === "Enter") {
                e.preventDefault();
                stepMatch(e.shiftKey ? -1 : 1);
              } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                onClose();
              }
            }}
            placeholder={t("novelcrafterFindPlaceholder")}
            aria-label={t("novelcrafterFindPlaceholder")}
            className="w-full h-8 rounded-lg border border-(--line) bg-(--raised) pl-8 pr-2 text-xs text-(--text) placeholder:text-(--muted) focus:outline-none focus:border-(--accent)"
          />
        </div>

        <button
          type="button"
          aria-pressed={caseSensitive}
          aria-label={t("novelcrafterFindCaseSensitive")}
          onClick={() => setCaseSensitive((p) => !p)}
          title={t("novelcrafterFindCaseSensitive")}
          className={cn(
            "px-2 h-8 rounded-lg border text-xs font-mono font-semibold",
            caseSensitive
              ? "border-(--accent) bg-(--accent)/15 text-(--accent)"
              : "border-(--line) bg-(--surface) text-(--muted)"
          )}
        >
          Aa
        </button>
        <button
          type="button"
          aria-pressed={wholeWord}
          aria-label={t("novelcrafterFindWholeWord")}
          onClick={() => setWholeWord((p) => !p)}
          title={t("novelcrafterFindWholeWord")}
          className={cn(
            "px-2 h-8 rounded-lg border text-xs font-mono font-semibold",
            wholeWord
              ? "border-(--accent) bg-(--accent)/15 text-(--accent)"
              : "border-(--line) bg-(--surface) text-(--muted)"
          )}
        >
          Ab|
        </button>

        <div className="inline-flex rounded-lg border border-(--line) bg-(--raised) p-0.5 text-xs">
          <button
            type="button"
            aria-pressed={scope === "this_chapter"}
            onClick={() => setScope("this_chapter")}
            className={cn(
              "px-2 py-1 rounded-md font-medium",
              scope === "this_chapter" ? "bg-(--surface) text-(--text) shadow-xs" : "text-(--muted)"
            )}
          >
            {t("novelcrafterFindScopeChapter")}
          </button>
          <button
            type="button"
            aria-pressed={scope === "all_chapters"}
            onClick={() => setScope("all_chapters")}
            className={cn(
              "px-2 py-1 rounded-md font-medium",
              scope === "all_chapters" ? "bg-(--surface) text-(--text) shadow-xs" : "text-(--muted)"
            )}
          >
            {t("novelcrafterFindScopeStory")}
          </button>
        </div>

        <span data-testid="find-match-counter" className="text-xs text-(--muted) tabular-nums px-1">
          {inChapterMatches.length > 0 ? `${clampedIdx + 1}/${inChapterMatches.length}` : "0/0"}
        </span>

        <button
          type="button"
          onClick={() => stepMatch(-1)}
          aria-label={t("novelcrafterFindPrev")}
          className="p-1.5 rounded-md border border-(--line) bg-(--surface) text-(--muted) hover:text-(--text)"
        >
          <ChevronUp className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => stepMatch(1)}
          aria-label={t("novelcrafterFindNext")}
          className="p-1.5 rounded-md border border-(--line) bg-(--surface) text-(--muted) hover:text-(--text)"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
        <NovelcrafterHelpButton topicId="find_replace" side="bottom" align="end" />
        <button
          type="button"
          onClick={onClose}
          aria-label={t("close")}
          className="p-1.5 rounded-md text-(--muted) hover:text-(--text)"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {showReplace && (
        <div className="flex flex-wrap items-center gap-1.5 sm:pl-8">
          <input
            type="text"
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
            placeholder={t("novelcrafterReplacePlaceholder")}
            aria-label={t("novelcrafterReplacePlaceholder")}
            className="flex-1 min-w-44 h-8 rounded-lg border border-(--line) bg-(--raised) px-2.5 text-xs text-(--text) placeholder:text-(--muted) focus:outline-none focus:border-(--accent)"
          />
          <button
            type="button"
            disabled={!query || inChapterMatches.length === 0 || scope !== "this_chapter"}
            onClick={handleReplaceSingle}
            className="px-2.5 h-8 rounded-lg border border-(--line) bg-(--raised) hover:bg-(--raised-hover) text-xs font-medium text-(--text) disabled:opacity-45"
          >
            {t("novelcrafterReplaceOneBtn")}
          </button>
          <button
            type="button"
            disabled={!query}
            onClick={() => void handleReplaceAll()}
            data-testid="find-replace-all-btn"
            className="px-2.5 h-8 rounded-lg bg-(--accent) text-(--on-accent) text-xs font-semibold hover:opacity-90 disabled:opacity-45"
          >
            {t("novelcrafterReplaceAllBtn")}
          </button>
        </div>
      )}

      {scope === "all_chapters" && query && (
        <div className="max-h-40 overflow-y-auto custom-scrollbar border-t border-(--line)/70 pt-2 space-y-1.5">
          {crossChapterGroups.length === 0 ? (
            <p className="text-xs text-(--muted) px-1">{t("novelcrafterFindNoCrossResults")}</p>
          ) : (
            crossChapterGroups.map((group) => (
              <div key={group.chapterId} className="space-y-1">
                <div className="text-xs font-semibold text-(--text) px-1 flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      "min-w-0 truncate",
                      group.chapterId === activeChapterId && "text-(--accent)"
                    )}
                  >
                    {group.chapterTitle}
                  </span>
                  <span className="text-(--muted) tabular-nums shrink-0">
                    {group.matches.length}
                  </span>
                </div>
                {group.matches.slice(0, 5).map((m) => (
                  <button
                    key={`${group.chapterId}-${m.matchIndex}`}
                    type="button"
                    onClick={() =>
                      onJumpToChapterMatch(group.chapterId, m.matchIndex, query, searchOpts)
                    }
                    className="w-full text-left px-2 py-1 rounded-md hover:bg-(--raised) text-xs text-(--muted) truncate"
                  >
                    <span>{m.prefix}</span>
                    <mark className="bg-(--warning)/25 text-(--text) rounded-xs px-0.5">
                      {m.text}
                    </mark>
                    <span>{m.suffix}</span>
                  </button>
                ))}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
