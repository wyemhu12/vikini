// /app/features/novelcrafter/components/NovelcrafterTrashModal.tsx
"use client";

import React, { useMemo, useState } from "react";
import { AlertCircle, FileText, Globe, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import type { TrashItemSummary } from "@/lib/features/novelcrafter/trashSchemas";
import { cn } from "@/lib/utils/cn";
import { useLanguage } from "../../chat/hooks/useLanguage";

type TrashFilter = "all" | "chapter" | "codex";

interface NovelcrafterTrashModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: readonly TrashItemSummary[];
  loading: boolean;
  error: string | null;
  busyItemId: string | null;
  isEmptying: boolean;
  onRetry: () => void;
  onRestore: (trashItemId: string) => void;
  onPermanentDelete: (trashItemId: string) => void;
  onEmptyTrash: () => void;
}

export default function NovelcrafterTrashModal({
  open,
  onOpenChange,
  items,
  loading,
  error,
  busyItemId,
  isEmptying,
  onRetry,
  onRestore,
  onPermanentDelete,
  onEmptyTrash,
}: NovelcrafterTrashModalProps) {
  const { t } = useLanguage();
  const [filter, setFilter] = useState<TrashFilter>("all");

  const filteredItems = useMemo(() => {
    if (filter === "all") return items;
    return items.filter((item) => item.itemType === filter);
  }, [items, filter]);

  const counts = useMemo(() => {
    let chapter = 0;
    let codex = 0;
    for (const item of items) {
      if (item.itemType === "chapter") chapter += 1;
      else codex += 1;
    }
    return { all: items.length, chapter, codex };
  }, [items]);

  const filterOptions: ReadonlyArray<{ id: TrashFilter; label: string; count: number }> = [
    { id: "all", label: t("novelcrafterTrashFilterAll"), count: counts.all },
    { id: "chapter", label: t("novelcrafterTrashFilterChapters"), count: counts.chapter },
    { id: "codex", label: t("novelcrafterTrashFilterCodex"), count: counts.codex },
  ];

  const isBusyGlobal = busyItemId !== null || isEmptying;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-2xl max-h-[85dvh] flex flex-col gap-4 bg-(--surface) border-(--line) text-(--text)">
        <DialogHeader className="text-left">
          <DialogTitle className="flex items-center gap-2 text-base font-semibold text-(--text)">
            <Trash2 className="h-4 w-4 text-(--accent) shrink-0" aria-hidden="true" />
            <span>{t("novelcrafterTrashModalTitle")}</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-(--muted)">
            {t("novelcrafterTrashModalDesc")}
          </DialogDescription>
        </DialogHeader>

        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label={t("novelcrafterTrashModalTitle")}
        >
          {filterOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              aria-pressed={filter === opt.id}
              onClick={() => setFilter(opt.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                filter === opt.id
                  ? "border-(--accent)/40 bg-(--soft) text-(--accent)"
                  : "border-(--line) bg-(--raised) text-(--muted) hover:text-(--text)"
              )}
            >
              <span>{opt.label}</span>
              <span className="tabular-nums text-(--faint)">{opt.count}</span>
            </button>
          ))}
        </div>

        <div className="flex-1 min-h-40 overflow-y-auto custom-scrollbar space-y-2 pr-1">
          {loading ? (
            <div className="space-y-2" data-testid="nc-trash-loading">
              <Skeleton className="h-16 w-full rounded-xl" />
              <Skeleton className="h-16 w-full rounded-xl" />
              <Skeleton className="h-16 w-full rounded-xl" />
            </div>
          ) : error ? (
            <div
              role="alert"
              className="rounded-xl border border-(--danger)/30 bg-(--danger)/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <span className="inline-flex items-center gap-2 text-xs text-(--danger) font-medium">
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </span>
              <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                {t("novelcrafterRetryLoad")}
              </Button>
            </div>
          ) : filteredItems.length === 0 ? (
            <div
              data-testid="nc-trash-empty"
              className="rounded-xl border border-dashed border-(--line) bg-(--raised)/40 py-10 px-4 text-center space-y-2"
            >
              <Trash2 className="h-7 w-7 mx-auto text-(--muted)" aria-hidden="true" />
              <p className="text-sm font-medium text-(--text)">
                {t("novelcrafterTrashEmptyTitle")}
              </p>
              <p className="text-xs text-(--muted) max-w-sm mx-auto">
                {t("novelcrafterTrashEmptyDesc")}
              </p>
            </div>
          ) : (
            filteredItems.map((item) => {
              const isItemBusy = busyItemId === item.id;
              const isChapter = item.itemType === "chapter";
              return (
                <div
                  key={item.id}
                  data-testid={`nc-trash-item-${item.id}`}
                  className="rounded-xl border border-(--line) bg-(--raised)/60 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {isChapter ? (
                        <FileText
                          className="h-3.5 w-3.5 text-(--accent) shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <Globe
                          className="h-3.5 w-3.5 text-(--accent) shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <span className="text-sm font-semibold text-(--text) truncate">
                        {item.title}
                      </span>
                      <span className="inline-flex items-center rounded-full border border-(--line) bg-(--surface) px-2 py-0.5 text-xs text-(--muted)">
                        {isChapter
                          ? t("novelcrafterTrashBadgeChapter")
                          : item.itemSubtype || t("novelcrafterTrashBadgeCodex")}
                      </span>
                    </div>
                    {item.preview && (
                      <p className="text-xs text-(--muted) line-clamp-2">{item.preview}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 text-xs text-(--faint)">
                      {isChapter && (
                        <span>
                          {t("novelcrafterTrashWords").replace("{count}", String(item.wordCount))}
                        </span>
                      )}
                      <span>
                        {t("novelcrafterTrashDaysLeft").replace(
                          "{days}",
                          String(item.remainingDays)
                        )}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isBusyGlobal}
                      onClick={() => onRestore(item.id)}
                      className="gap-1.5"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {isItemBusy
                          ? t("novelcrafterTrashRestoring")
                          : t("novelcrafterTrashRestoreBtn")}
                      </span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={isBusyGlobal}
                      aria-label={`${t("novelcrafterTrashDeleteBtn")}: ${item.title}`}
                      onClick={() => onPermanentDelete(item.id)}
                      className="text-(--danger) hover:bg-(--danger)/10 hover:text-(--danger)"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <DialogFooter className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 pt-2 border-t border-(--line)">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={items.length === 0 || isBusyGlobal}
            onClick={onEmptyTrash}
            className="text-(--danger) hover:bg-(--danger)/10 hover:text-(--danger) justify-start sm:justify-center"
          >
            {t("novelcrafterTrashEmptyBtn")}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            {t("close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
