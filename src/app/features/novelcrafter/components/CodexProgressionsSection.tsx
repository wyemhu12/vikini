// /app/features/novelcrafter/components/CodexProgressionsSection.tsx
"use client";

import React, { useMemo, useState } from "react";
import { Plus, Trash2, TrendingUp } from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import {
  MAX_CODEX_PROGRESSIONS,
  MAX_CODEX_PROGRESSION_NOTE_CHARS,
  type CodexProgression,
} from "@/lib/features/novelcrafter/codexSchemas";
import type { NovelcrafterChapter } from "@/lib/features/novelcrafter/types";
import { toast } from "@/lib/store/toastStore";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";

interface CodexProgressionsSectionProps {
  progressions: readonly CodexProgression[];
  chapters: readonly NovelcrafterChapter[];
  onChangeProgressions: (next: CodexProgression[]) => void;
}

export default function CodexProgressionsSection({
  progressions,
  chapters,
  onChangeProgressions,
}: CodexProgressionsSectionProps) {
  const { t } = useLanguage();
  const [selectedChapterId, setSelectedChapterId] = useState<string>(chapters[0]?.id ?? "");
  const [noteDraft, setNoteDraft] = useState("");

  const chapterIndexMap = useMemo(
    () => new Map(chapters.map((ch, idx) => [ch.id, { idx, title: ch.title }])),
    [chapters]
  );

  const sortedProgressions = useMemo(() => {
    return progressions.toSorted((a, b) => {
      const ia = chapterIndexMap.get(a.chapterId)?.idx ?? Number.MAX_SAFE_INTEGER;
      const ib = chapterIndexMap.get(b.chapterId)?.idx ?? Number.MAX_SAFE_INTEGER;
      return ia - ib || a.createdAt - b.createdAt;
    });
  }, [chapterIndexMap, progressions]);

  const effectiveChapterId =
    selectedChapterId && chapterIndexMap.has(selectedChapterId)
      ? selectedChapterId
      : (chapters[0]?.id ?? "");

  const handleAdd = () => {
    const cleanNote = noteDraft.trim().slice(0, MAX_CODEX_PROGRESSION_NOTE_CHARS);
    if (!cleanNote || !effectiveChapterId) return;
    if (progressions.length >= MAX_CODEX_PROGRESSIONS) {
      toast.error(t("limitReached"));
      return;
    }
    const id = `prog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    onChangeProgressions([
      ...progressions,
      { id, chapterId: effectiveChapterId, note: cleanNote, createdAt: Date.now() },
    ]);
    setNoteDraft("");
  };

  return (
    <div className="space-y-2.5 pt-3 border-t border-(--line)">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-(--text)">
        <TrendingUp className="w-3.5 h-3.5 text-(--accent)" aria-hidden="true" />
        <span>{t("novelcrafterCodexProgressionsTitle")}</span>
        <span className="text-(--muted) tabular-nums">({progressions.length})</span>
        <NovelcrafterHelpButton topicId="codex_progressions" side="bottom" align="start" />
      </div>
      <p className="text-xs text-(--muted) leading-relaxed">
        {t("novelcrafterCodexProgressionsHint")}
      </p>

      {sortedProgressions.length === 0 ? (
        <p className="text-xs text-(--muted) italic">{t("novelcrafterCodexProgressionsEmpty")}</p>
      ) : (
        <ul className="space-y-2">
          {sortedProgressions.map((prog) => {
            const chInfo = chapterIndexMap.get(prog.chapterId);
            const chLabel = chInfo
              ? `${t("novelcrafterChapterShort").replace("{n}", String(chInfo.idx + 1))}: ${chInfo.title}`
              : prog.chapterId;
            return (
              <li
                key={prog.id}
                className="rounded-lg border border-(--line) bg-(--surface) p-2.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-(--accent)/12 text-(--accent) text-xs font-medium truncate">
                    {chLabel}
                  </span>
                  <NovelcrafterActionTooltip content={t("ncTipCodexProgressionDelete")} side="left">
                    <button
                      type="button"
                      aria-label={t("delete")}
                      onClick={() =>
                        onChangeProgressions(progressions.filter((item) => item.id !== prog.id))
                      }
                      className="p-1 rounded-md text-(--muted) hover:text-(--danger) hover:bg-(--raised) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </NovelcrafterActionTooltip>
                </div>
                <textarea
                  rows={2}
                  value={prog.note}
                  onChange={(e) =>
                    onChangeProgressions(
                      progressions.map((item) =>
                        item.id === prog.id
                          ? {
                              ...item,
                              note: e.target.value.slice(0, MAX_CODEX_PROGRESSION_NOTE_CHARS),
                            }
                          : item
                      )
                    )
                  }
                  aria-label={chLabel}
                  className="w-full rounded-lg border border-(--line) bg-(--bg) px-2.5 py-1.5 text-xs text-(--text) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none resize-y"
                />
              </li>
            );
          })}
        </ul>
      )}

      {chapters.length > 0 && (
        <div className="rounded-xl border border-(--line) bg-(--bg)/70 p-2.5 space-y-2">
          <div className="flex flex-col sm:flex-row gap-2">
            <select
              value={effectiveChapterId}
              onChange={(e) => setSelectedChapterId(e.target.value)}
              aria-label={t("novelcrafterCodexProgressionsTitle")}
              className="h-9 rounded-lg border border-(--line) bg-(--surface) px-2.5 text-xs text-(--text) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none sm:max-w-[180px]"
            >
              {chapters.map((ch, idx) => (
                <option key={ch.id} value={ch.id}>
                  {`${t("novelcrafterChapterShort").replace("{n}", String(idx + 1))} · ${ch.title}`}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAdd();
                }
              }}
              aria-label={t("novelcrafterCodexProgressionsPlaceholder")}
              placeholder={t("novelcrafterCodexProgressionsPlaceholder")}
              className="flex-1 h-9 rounded-lg border border-(--line) bg-(--surface) px-2.5 text-xs text-(--text) placeholder:text-(--faint) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
            />
            <NovelcrafterActionTooltip content={t("ncTipCodexProgressionAdd")} side="top">
              <button
                type="button"
                onClick={handleAdd}
                disabled={!noteDraft.trim()}
                className="inline-flex items-center justify-center gap-1 h-9 px-3 rounded-lg bg-(--soft) hover:bg-(--raised-hover) border border-(--line) text-xs font-medium text-(--accent) disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t("novelcrafterCodexProgressionsAddBtn")}</span>
              </button>
            </NovelcrafterActionTooltip>
          </div>
        </div>
      )}
    </div>
  );
}
