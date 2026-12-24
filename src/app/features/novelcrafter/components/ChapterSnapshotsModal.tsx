// /app/features/novelcrafter/components/ChapterSnapshotsModal.tsx
"use client";

import React, { useMemo, useState } from "react";
import { Clock, History, Plus, RotateCcw, Trash2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { confirm } from "@/lib/store/confirmStore";
import { cn } from "@/lib/utils/cn";
import { computeWordDiff } from "@/lib/features/novelcrafter/feedbackParser";
import { countChapterWords } from "@/lib/features/novelcrafter/draftReconciler";
import {
  MAX_CHAPTER_SNAPSHOTS,
  MAX_SNAPSHOT_LABEL_CHARS,
  type NovelcrafterChapterSnapshot,
} from "@/lib/features/novelcrafter/types";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";

interface ChapterSnapshotsModalProps {
  isOpen: boolean;
  onClose: () => void;
  chapterTitle: string;
  currentContent: string;
  snapshots: NovelcrafterChapterSnapshot[];
  onCreateSnapshot: (label?: string) => void;
  onRestoreSnapshot: (snapshotId: string) => void;
  onDeleteSnapshot: (snapshotId: string) => void;
}

const CURRENT_COMPARE_ID = "__current__" as const;

export default function ChapterSnapshotsModal({
  isOpen,
  onClose,
  chapterTitle,
  currentContent,
  snapshots,
  onCreateSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot,
}: ChapterSnapshotsModalProps) {
  const { t, language } = useLanguage();
  const locale = language === "vi" ? "vi-VN" : "en-US";
  const [labelDraft, setLabelDraft] = useState("");
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<string | null>(null);
  const [compareTargetId, setCompareTargetId] = useState<string>(CURRENT_COMPARE_ID);

  const handleDelete = async (snapshotId: string) => {
    const confirmed = await confirm({
      title: t("novelcrafterDeleteSnapshotConfirmTitle"),
      description: t("novelcrafterDeleteSnapshotConfirmDesc"),
      variant: "danger",
    });
    if (!confirmed) return;
    onDeleteSnapshot(snapshotId);
  };

  const activeSnapshot = useMemo(() => {
    if (snapshots.length === 0) return null;
    if (selectedSnapshotId) {
      const found = snapshots.find((s) => s.id === selectedSnapshotId);
      if (found) return found;
    }
    return snapshots[0];
  }, [snapshots, selectedSnapshotId]);

  const otherSnapshots = useMemo(
    () => (activeSnapshot ? snapshots.filter((s) => s.id !== activeSnapshot.id) : []),
    [snapshots, activeSnapshot]
  );

  const effectiveCompareSnapshot = useMemo(() => {
    if (compareTargetId === CURRENT_COMPARE_ID) return null;
    return otherSnapshots.find((s) => s.id === compareTargetId) ?? null;
  }, [compareTargetId, otherSnapshots]);

  const compareContent = effectiveCompareSnapshot
    ? effectiveCompareSnapshot.content
    : currentContent;
  const compareWordCount = useMemo(
    () =>
      effectiveCompareSnapshot
        ? effectiveCompareSnapshot.wordCount
        : countChapterWords(currentContent),
    [effectiveCompareSnapshot, currentContent]
  );
  const wordDelta = activeSnapshot ? compareWordCount - activeSnapshot.wordCount : 0;
  const formattedDelta = `${wordDelta > 0 ? "+" : ""}${wordDelta.toLocaleString(locale)}`;

  const wordDiffSegments = useMemo(() => {
    if (!activeSnapshot) return [];
    return computeWordDiff(activeSnapshot.content, compareContent);
  }, [activeSnapshot, compareContent]);

  const handleCreate = () => {
    const trimmed = labelDraft.trim();
    onCreateSnapshot(trimmed ? trimmed : undefined);
    setLabelDraft("");
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl max-h-[85dvh] flex flex-col overflow-hidden bg-(--surface) border-(--line) text-(--text)">
        <DialogHeader className="shrink-0">
          <div className="flex items-center gap-2 min-w-0 pr-8">
            <DialogTitle className="flex items-center gap-2 min-w-0 text-base font-semibold">
              <History className="w-4 h-4 text-(--accent) shrink-0" />
              <span className="truncate">
                {t("novelcrafterSnapshotsModalTitle")} — {chapterTitle} ({snapshots.length}/
                {MAX_CHAPTER_SNAPSHOTS})
              </span>
            </DialogTitle>
            <NovelcrafterHelpButton topicId="snapshots" side="bottom" align="start" />
          </div>
          <DialogDescription className="sr-only">
            {t("novelcrafterSnapshotsModalDesc")}
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-2 pt-1 pb-3 border-b border-(--line) shrink-0 flex-wrap">
          <input
            type="text"
            maxLength={MAX_SNAPSHOT_LABEL_CHARS}
            value={labelDraft}
            onChange={(e) => setLabelDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === "Enter") {
                e.preventDefault();
                handleCreate();
              }
              if (e.key === "Escape") {
                e.stopPropagation();
              }
            }}
            placeholder={t("novelcrafterSnapshotLabelPlaceholder")}
            aria-label={t("novelcrafterSnapshotLabelPlaceholder")}
            className="flex-1 min-w-[200px] h-9 rounded-xl border border-(--line) bg-(--surface) px-3 text-xs text-(--text) placeholder:text-(--muted) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
          />
          <button
            type="button"
            disabled={!currentContent.trim()}
            onClick={handleCreate}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-(--accent) text-(--on-accent) hover:brightness-110 text-xs font-semibold shadow-xs disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t("novelcrafterCreateSnapshotBtn")}</span>
          </button>
        </div>

        {snapshots.length === 0 ? (
          <div className="py-12 px-4 text-center text-xs text-(--muted)">
            {t("novelcrafterSnapshotEmptyState")}
          </div>
        ) : (
          <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 overflow-hidden">
            <div className="md:col-span-5 overflow-y-auto custom-scrollbar space-y-2 pr-1">
              {snapshots.map((snap) => {
                const isSelected = activeSnapshot?.id === snap.id;
                const formattedTime = new Date(snap.createdAt).toLocaleString(locale);
                return (
                  <div
                    key={snap.id}
                    className={cn(
                      "rounded-xl border p-2.5 space-y-2 transition-colors",
                      isSelected
                        ? "border-(--accent) bg-(--accent)/10"
                        : "border-(--line) bg-(--surface)/60 hover:bg-(--surface)"
                    )}
                  >
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedSnapshotId(snap.id)}
                      className="w-full text-left space-y-1 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none rounded-lg"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-(--text) truncate">
                          {snap.label || formattedTime}
                        </span>
                        <span className="text-xs text-(--muted) shrink-0">
                          {snap.wordCount.toLocaleString(locale)} {t("novelcrafterWordsUnit")}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-xs text-(--muted)">
                        <Clock className="w-3 h-3 shrink-0" />
                        <span className="truncate">{formattedTime}</span>
                      </div>
                    </button>

                    <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-(--line)/60">
                      <button
                        type="button"
                        onClick={() => {
                          onRestoreSnapshot(snap.id);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-(--raised) hover:bg-(--raised-hover) border border-(--line) text-xs font-medium text-(--accent) transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{t("novelcrafterRestoreSnapshotBtn")}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(snap.id)}
                        aria-label={t("novelcrafterDeleteSnapshotBtn")}
                        title={t("novelcrafterDeleteSnapshotBtn")}
                        className="p-1.5 rounded-lg text-(--muted) hover:text-(--danger) hover:bg-(--danger)/10 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="md:col-span-7 flex flex-col min-h-0 rounded-xl border border-(--line) bg-(--surface)/40 overflow-hidden">
              <div className="px-3 py-2 border-b border-(--line) bg-(--raised)/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-semibold text-(--muted) shrink-0">
                    {t("novelcrafterSnapshotCompareWithLabel")}
                  </span>
                  <select
                    aria-label={t("novelcrafterSnapshotCompareWithLabel")}
                    value={
                      effectiveCompareSnapshot ? effectiveCompareSnapshot.id : CURRENT_COMPARE_ID
                    }
                    onChange={(e) => setCompareTargetId(e.target.value)}
                    className="h-7 max-w-48 rounded-lg border border-(--line) bg-(--surface) px-2 text-xs text-(--text) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
                  >
                    <option value={CURRENT_COMPARE_ID}>
                      {t("novelcrafterSnapshotCompareCurrent")}
                    </option>
                    {otherSnapshots.map((other) => (
                      <option key={other.id} value={other.id}>
                        {other.label || new Date(other.createdAt).toLocaleString(locale)}
                      </option>
                    ))}
                  </select>
                </div>
                <span
                  className={cn(
                    "px-2 py-0.5 rounded-full border text-xs font-medium shrink-0",
                    wordDelta > 0
                      ? "border-(--success)/40 bg-(--success)/10 text-(--text)"
                      : wordDelta < 0
                        ? "border-(--danger)/40 bg-(--danger)/10 text-(--text)"
                        : "border-(--line) bg-(--surface) text-(--muted)"
                  )}
                >
                  {t("novelcrafterSnapshotCompareDelta").replace("{delta}", formattedDelta)}
                </span>
              </div>
              <div className="flex-1 min-h-0 p-3.5 overflow-y-auto custom-scrollbar text-xs leading-[1.7] whitespace-pre-wrap text-(--text)">
                {wordDiffSegments.map((seg, idx) => {
                  if (seg.type === "delete") {
                    return (
                      <span
                        key={idx}
                        className="bg-(--danger)/15 text-(--text) line-through decoration-(--danger) rounded-xs px-0.5"
                      >
                        {seg.text}
                      </span>
                    );
                  }
                  if (seg.type === "insert") {
                    return (
                      <span
                        key={idx}
                        className="bg-(--success)/15 text-(--text) underline decoration-(--success) underline-offset-2 font-medium rounded-xs px-0.5"
                      >
                        {seg.text}
                      </span>
                    );
                  }
                  return <span key={idx}>{seg.text}</span>;
                })}
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
