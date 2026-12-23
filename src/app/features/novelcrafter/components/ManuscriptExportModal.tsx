// /app/features/novelcrafter/components/ManuscriptExportModal.tsx
"use client";

import React, { useEffect, useMemo, useState } from "react";
import { BookOpen, Download, FileCode2, FileJson2, FileText, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { countChapterWords } from "@/lib/features/novelcrafter/draftReconciler";
import type { NovelcrafterChapter } from "@/lib/features/novelcrafter/types";
import { cn } from "@/lib/utils/cn";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type { ManuscriptExportOptions } from "./NovelcrafterTopBarMenu";

interface ManuscriptExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  storyTitle: string;
  chapters: readonly NovelcrafterChapter[];
  onExport: (options: ManuscriptExportOptions) => Promise<void> | void;
}

const FORMAT_OPTIONS: ReadonlyArray<{
  id: ManuscriptExportOptions["format"];
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "pdf", label: "PDF / Print", Icon: Printer },
  { id: "docx", label: "Word (.docx)", Icon: FileText },
  { id: "epub", label: "EPUB (.epub)", Icon: BookOpen },
  { id: "md", label: "MD (.md)", Icon: FileCode2 },
  { id: "txt", label: "Text (.txt)", Icon: FileText },
  { id: "json", label: "Backup (.json)", Icon: FileJson2 },
];

export default function ManuscriptExportModal({
  isOpen,
  onClose,
  storyTitle,
  chapters,
  onExport,
}: ManuscriptExportModalProps) {
  const { t, language } = useLanguage();
  const locale = language === "vi" ? "vi-VN" : "en-US";
  const [format, setFormat] = useState<ManuscriptExportOptions["format"]>("pdf");
  const [authorName, setAuthorName] = useState("");
  const [dedication, setDedication] = useState("");
  const [includeStoryBible, setIncludeStoryBible] = useState(true);
  const [includeChapterSummaries, setIncludeChapterSummaries] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(chapters.map((c) => c.id))
  );
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setSelectedIds(new Set(chapters.map((c) => c.id)));
    }
  }, [isOpen, chapters]);

  const chapterMeta = useMemo(
    () =>
      chapters.map((ch) => ({
        id: ch.id,
        title: ch.title,
        wordCount: countChapterWords(ch.content),
      })),
    [chapters]
  );

  const selectedCount = chapterMeta.filter((c) => selectedIds.has(c.id)).length;
  const selectedWords = chapterMeta.reduce(
    (sum, c) => (selectedIds.has(c.id) ? sum + c.wordCount : sum),
    0
  );
  const allSelected = chapterMeta.length > 0 && selectedCount === chapterMeta.length;

  const toggleChapter = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (allSelected) setSelectedIds(new Set());
    else setSelectedIds(new Set(chapters.map((c) => c.id)));
  };

  const handleSubmit = async () => {
    if (format !== "json" && selectedCount === 0) return;
    setIsExporting(true);
    try {
      await onExport({
        format,
        includeStoryBible,
        includeChapterSummaries,
        authorName: authorName.trim() || undefined,
        dedication: dedication.trim() || undefined,
        selectedChapterIds:
          format === "json"
            ? undefined
            : chapterMeta.filter((c) => selectedIds.has(c.id)).map((c) => c.id),
      });
      onClose();
    } finally {
      setIsExporting(false);
    }
  };

  const canExport = format === "json" || selectedCount > 0;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[88dvh] flex flex-col gap-0 p-0 overflow-hidden bg-(--surface) border-(--line) text-(--text)">
        <DialogHeader className="shrink-0 px-5 pt-5 pb-3 border-b border-(--line) pr-12 text-left">
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            <Download aria-hidden="true" className="w-4 h-4 text-(--accent) shrink-0" />
            <span className="truncate">
              {t("novelcrafterExportModalTitle")} — {storyTitle}
            </span>
          </DialogTitle>
          <DialogDescription className="text-xs text-(--muted)">
            {t("novelcrafterExportModalDesc")}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-5 py-4 space-y-4">
          {/* Format grid */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-(--muted)">
              {t("novelcrafterExportFormatLabel")}
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {FORMAT_OPTIONS.map(({ id, label, Icon }) => {
                const active = format === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFormat(id)}
                    className={cn(
                      "flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                      active
                        ? "border-(--accent) bg-(--soft) text-(--text)"
                        : "border-(--line) bg-(--raised)/40 text-(--muted) hover:text-(--text) hover:bg-(--raised)"
                    )}
                  >
                    <Icon
                      aria-hidden="true"
                      className={cn(
                        "w-4 h-4 shrink-0",
                        active ? "text-(--accent)" : "text-(--muted)"
                      )}
                    />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {format !== "json" && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1.5 block">
                  <span className="text-xs font-medium text-(--muted)">
                    {t("novelcrafterExportAuthorLabel")}
                  </span>
                  <Input
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                    placeholder={t("novelcrafterExportAuthorPlaceholder")}
                    maxLength={120}
                    className="h-9 text-xs"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-xs font-medium text-(--muted)">
                    {t("novelcrafterExportDedicationLabel")}
                  </span>
                  <Input
                    value={dedication}
                    onChange={(e) => setDedication(e.target.value)}
                    placeholder={t("novelcrafterExportDedicationPlaceholder")}
                    maxLength={300}
                    className="h-9 text-xs"
                  />
                </label>
              </div>

              <div className="flex flex-wrap gap-4 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer text-(--text)">
                  <input
                    type="checkbox"
                    checked={includeStoryBible}
                    onChange={(e) => setIncludeStoryBible(e.target.checked)}
                    className="accent-(--accent) h-4 w-4 rounded"
                  />
                  <span>{t("novelcrafterExportIncludeBible")}</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer text-(--text)">
                  <input
                    type="checkbox"
                    checked={includeChapterSummaries}
                    onChange={(e) => setIncludeChapterSummaries(e.target.checked)}
                    className="accent-(--accent) h-4 w-4 rounded"
                  />
                  <span>{t("novelcrafterExportIncludeSummaries")}</span>
                </label>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-(--muted)">
                    {t("novelcrafterExportChaptersLabel")
                      .replace("{selected}", String(selectedCount))
                      .replace("{total}", String(chapterMeta.length))}
                  </span>
                  <button
                    type="button"
                    onClick={toggleAll}
                    className="text-(--accent) hover:underline font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) rounded"
                  >
                    {t("novelcrafterExportSelectAll")}
                  </button>
                </div>
                <div className="max-h-48 overflow-y-auto custom-scrollbar rounded-xl border border-(--line) bg-(--bg) divide-y divide-(--line)/70">
                  {chapterMeta.map((ch) => {
                    const checked = selectedIds.has(ch.id);
                    return (
                      <label
                        key={ch.id}
                        className="flex items-center justify-between gap-3 px-3 py-2 text-xs cursor-pointer hover:bg-(--raised)/50"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleChapter(ch.id)}
                            className="accent-(--accent) h-4 w-4 rounded shrink-0"
                          />
                          <span className="truncate text-(--text)">{ch.title}</span>
                        </span>
                        <span className="text-(--muted) shrink-0">
                          {ch.wordCount.toLocaleString(locale)} {t("novelcrafterWordsUnit")}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        <DialogFooter className="shrink-0 px-5 py-3 border-t border-(--line) flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-xs text-(--muted)">
            {format === "json"
              ? t("novelcrafterExportFormatJson")
              : t("novelcrafterExportSelectedSummary")
                  .replace("{chapters}", String(selectedCount))
                  .replace("{words}", selectedWords.toLocaleString(locale))}
          </span>
          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" onClick={onClose} disabled={isExporting}>
              {t("cancel")}
            </Button>
            <Button onClick={() => void handleSubmit()} disabled={!canExport} loading={isExporting}>
              {t("novelcrafterExportSubmitBtn")}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
