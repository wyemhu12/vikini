// /app/features/novelcrafter/components/ManuscriptImportModal.tsx
"use client";

import React, { useRef, useState } from "react";
import { AlertTriangle, FileUp, Upload } from "lucide-react";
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
import {
  parseManuscriptFile,
  type ImportedManuscriptChapter,
} from "@/lib/features/novelcrafter/manuscriptImporter";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import { cn } from "@/lib/utils/cn";
import { useLanguage } from "../../chat/hooks/useLanguage";

export type ManuscriptImportMode = "append" | "replace" | "new_story";

interface ManuscriptImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirmImport: (payload: {
    mode: ManuscriptImportMode;
    storyTitle: string;
    chapters: ImportedManuscriptChapter[];
  }) => Promise<void> | void;
}

export default function ManuscriptImportModal({
  isOpen,
  onClose,
  onConfirmImport,
}: ManuscriptImportModalProps) {
  const { t, language } = useLanguage();
  const locale = language === "vi" ? "vi-VN" : "en-US";
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isParsing, setIsParsing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [storyTitle, setStoryTitle] = useState("");
  const [chapters, setChapters] = useState<ImportedManuscriptChapter[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [truncatedNotice, setTruncatedNotice] = useState(false);
  const [mode, setMode] = useState<ManuscriptImportMode>("append");
  const [isDragging, setIsDragging] = useState(false);

  const resetState = () => {
    setStoryTitle("");
    setChapters([]);
    setSelectedIds(new Set());
    setTruncatedNotice(false);
    setMode("append");
    setIsParsing(false);
    setIsImporting(false);
    setIsDragging(false);
  };

  const handleClose = () => {
    resetState();
    onClose();
  };

  const handleFile = async (file: File) => {
    setIsParsing(true);
    try {
      const result = await parseManuscriptFile(file);
      if (!result.ok) {
        const key =
          result.code === "UNSUPPORTED_FORMAT"
            ? "novelcrafterImportManuscriptErrorUnsupported"
            : result.code === "FILE_TOO_LARGE"
              ? "novelcrafterImportManuscriptErrorTooLarge"
              : result.code === "EMPTY_CONTENT"
                ? "novelcrafterImportManuscriptErrorEmpty"
                : "novelcrafterImportManuscriptErrorFailed";
        toast.error(t(key));
        return;
      }
      setStoryTitle(result.storyTitle);
      setChapters(result.chapters);
      setSelectedIds(new Set(result.chapters.map((c) => c.id)));
      setTruncatedNotice(result.truncatedChapters);
    } catch (err: unknown) {
      logger.withContext("ManuscriptImportModal").error("Failed to parse manuscript file:", err);
      toast.error(t("novelcrafterImportManuscriptErrorFailed"));
    } finally {
      setIsParsing(false);
    }
  };

  const selectedChapters = chapters.filter((c) => selectedIds.has(c.id));
  const allSelected = chapters.length > 0 && selectedChapters.length === chapters.length;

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
    if (selectedChapters.length === 0) return;
    setIsImporting(true);
    try {
      await onConfirmImport({
        mode,
        storyTitle: storyTitle.trim() || t("novelcrafterDefaultStoryTitle"),
        chapters: selectedChapters,
      });
      toast.success(
        t("novelcrafterImportManuscriptSuccess").replace("{count}", String(selectedChapters.length))
      );
      handleClose();
    } catch (err: unknown) {
      logger.withContext("ManuscriptImportModal").error("Failed to import manuscript:", err);
      toast.error(t("novelcrafterImportManuscriptErrorFailed"));
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className="max-w-2xl max-h-[88dvh] flex flex-col gap-0 p-0 overflow-hidden bg-(--surface) border-(--line) text-(--text)">
        <DialogHeader className="shrink-0 px-5 pt-5 pb-3 border-b border-(--line) pr-12 text-left">
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            <FileUp aria-hidden="true" className="w-4 h-4 text-(--accent) shrink-0" />
            <span>{t("novelcrafterImportManuscriptTitle")}</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-(--muted)">
            {t("novelcrafterImportManuscriptDesc")}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-5 py-4 space-y-4">
          <input
            ref={fileInputRef}
            type="file"
            accept=".docx,.md,.markdown,.txt"
            className="sr-only"
            aria-label={t("novelcrafterImportManuscriptDropzone")}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFile(file);
              e.target.value = "";
            }}
          />

          <button
            type="button"
            disabled={isParsing || isImporting}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void handleFile(file);
            }}
            className={cn(
              "w-full rounded-xl border border-dashed px-4 py-6 flex flex-col items-center justify-center gap-1.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
              isDragging
                ? "border-(--accent) bg-(--soft)"
                : "border-(--line) bg-(--bg) hover:border-(--accent)/60 hover:bg-(--raised)/40"
            )}
          >
            <Upload aria-hidden="true" className="w-5 h-5 text-(--accent)" />
            <span className="text-xs font-semibold text-(--text)">
              {t("novelcrafterImportManuscriptDropzone")}
            </span>
            <span className="text-xs text-(--muted)">
              {t("novelcrafterImportManuscriptSupportedFormats")}
            </span>
          </button>

          {chapters.length > 0 && (
            <>
              <label className="space-y-1.5 block">
                <span className="text-xs font-medium text-(--muted)">
                  {t("novelcrafterImportManuscriptTitleLabel")}
                </span>
                <Input
                  value={storyTitle}
                  onChange={(e) => setStoryTitle(e.target.value)}
                  maxLength={160}
                  className="h-9 text-xs"
                />
              </label>

              <div className="space-y-2">
                <span className="text-xs font-semibold text-(--muted)">
                  {t("novelcrafterImportManuscriptModeLabel")}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      ["append", "novelcrafterImportManuscriptModeAppend"],
                      ["replace", "novelcrafterImportManuscriptModeReplace"],
                      ["new_story", "novelcrafterImportManuscriptModeNewStory"],
                    ] as const
                  ).map(([id, labelKey]) => {
                    const active = mode === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setMode(id)}
                        className={cn(
                          "rounded-xl border px-3 py-2 text-xs font-medium text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                          active
                            ? id === "replace"
                              ? "border-(--warning) bg-(--warning)/10 text-(--text)"
                              : "border-(--accent) bg-(--soft) text-(--text)"
                            : "border-(--line) bg-(--raised)/40 text-(--muted) hover:text-(--text)"
                        )}
                      >
                        {t(labelKey)}
                      </button>
                    );
                  })}
                </div>
                {mode === "replace" && (
                  <p
                    role="alert"
                    className="flex items-center gap-1.5 text-xs text-(--warning) bg-(--warning)/10 border border-(--warning)/30 rounded-lg px-3 py-2"
                  >
                    <AlertTriangle aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                    <span>{t("novelcrafterImportManuscriptReplaceWarning")}</span>
                  </p>
                )}
              </div>

              {truncatedNotice && (
                <p className="text-xs text-(--warning) bg-(--warning)/10 border border-(--warning)/30 rounded-lg px-3 py-2">
                  {t("novelcrafterImportManuscriptTruncatedNotice")}
                </p>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-(--muted)">
                    {t("novelcrafterImportManuscriptChaptersPreview")
                      .replace("{selected}", String(selectedChapters.length))
                      .replace("{total}", String(chapters.length))}
                  </span>
                  <button
                    type="button"
                    onClick={toggleAll}
                    className="text-(--accent) hover:underline font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) rounded"
                  >
                    {t("novelcrafterImportManuscriptSelectAll")}
                  </button>
                </div>
                <div className="max-h-48 overflow-y-auto custom-scrollbar rounded-xl border border-(--line) bg-(--bg) divide-y divide-(--line)/70">
                  {chapters.map((ch) => (
                    <label
                      key={ch.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-xs cursor-pointer hover:bg-(--raised)/50"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(ch.id)}
                          onChange={() => toggleChapter(ch.id)}
                          className="accent-(--accent) h-4 w-4 rounded shrink-0"
                        />
                        <span className="truncate text-(--text)">{ch.title}</span>
                      </span>
                      <span className="text-(--muted) shrink-0">
                        {ch.wordCount.toLocaleString(locale)} {t("novelcrafterWordsUnit")}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        <DialogFooter className="shrink-0 px-5 py-3 border-t border-(--line) flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={handleClose} disabled={isImporting}>
            {t("cancel")}
          </Button>
          <Button
            onClick={() => void handleSubmit()}
            disabled={selectedChapters.length === 0 || isParsing}
            loading={isImporting}
            variant={mode === "replace" ? "destructive" : "default"}
          >
            {t("novelcrafterImportManuscriptSubmitBtn").replace(
              "{count}",
              String(selectedChapters.length)
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
