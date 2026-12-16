// /app/features/novelcrafter/components/ConflictResolutionModal.tsx
"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Archive,
  Columns2,
  Download,
  FileText,
  Loader2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ConflictDiffItem } from "@/lib/features/novelcrafter/conflictDiff";
import { cn } from "@/lib/utils/cn";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type { ConflictResolutionPromptState } from "../utils/storyConflictActions";

export interface ConflictResolutionModalProps {
  prompt: ConflictResolutionPromptState | null;
  isResolving?: boolean;
  onKeepLocal: () => void;
  onSnapshotThenLoadServer: () => void;
  onLoadServer: () => void;
}

type DiffViewMode = "inline" | "side_by_side";

export default function ConflictResolutionModal({
  prompt,
  isResolving = false,
  onKeepLocal,
  onSnapshotThenLoadServer,
  onLoadServer,
}: ConflictResolutionModalProps) {
  const { t } = useLanguage();
  const [viewMode, setViewMode] = useState<DiffViewMode>("inline");
  const [selectedItemId, setSelectedItemId] = useState<string>("");

  const items: ConflictDiffItem[] = useMemo(() => prompt?.diffItems ?? [], [prompt]);
  useEffect(() => {
    if (items.length > 0 && !items.some((item) => item.id === selectedItemId)) {
      setSelectedItemId(items[0].id);
    }
  }, [items, selectedItemId]);

  if (!prompt) return null;

  const activeItem = items.find((item) => item.id === selectedItemId) ?? items[0] ?? null;
  const subtitle =
    prompt.scope === "chapter"
      ? t("novelcrafterConflictModalChapterSubtitle").replace("{chapter}", prompt.chapterTitle)
      : t("novelcrafterConflictModalStorySubtitle");

  const getItemLabel = (item: ConflictDiffItem) =>
    item.kind === "story_bible" ? t("novelcrafterConflictBibleItemLabel") : item.label;

  return (
    <Dialog open={Boolean(prompt)}>
      <DialogContent
        hideCloseButton
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
        className="max-w-4xl border-(--warning)/50 bg-(--surface) text-(--text)"
      >
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-(--warning)">
              <AlertTriangle aria-hidden="true" className="h-5 w-5 shrink-0" />
              <DialogTitle className="text-left text-base font-semibold text-(--text)">
                {t("novelcrafterConflictModalTitle")}
              </DialogTitle>
            </div>

            <div className="inline-flex items-center gap-1 rounded-lg border border-(--line) bg-(--raised) p-1">
              <button
                type="button"
                aria-pressed={viewMode === "inline"}
                onClick={() => setViewMode("inline")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                  viewMode === "inline"
                    ? "bg-(--accent) text-(--on-accent)"
                    : "text-(--muted) hover:text-(--text)"
                )}
              >
                <FileText aria-hidden="true" className="h-3.5 w-3.5" />
                <span>{t("novelcrafterConflictViewInline")}</span>
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "side_by_side"}
                onClick={() => setViewMode("side_by_side")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                  viewMode === "side_by_side"
                    ? "bg-(--accent) text-(--on-accent)"
                    : "text-(--muted) hover:text-(--text)"
                )}
              >
                <Columns2 aria-hidden="true" className="h-3.5 w-3.5" />
                <span>{t("novelcrafterConflictViewSideBySide")}</span>
              </button>
            </div>
          </div>
          <DialogDescription className="pt-1 text-left text-xs md:text-sm leading-relaxed text-(--muted)">
            {subtitle}
          </DialogDescription>
        </DialogHeader>

        {items.length > 1 && (
          <div className="flex flex-wrap gap-1.5 border-b border-(--line) pb-2.5">
            {items.map((item) => {
              const selected = activeItem?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setSelectedItemId(item.id)}
                  className={cn(
                    "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                    selected
                      ? "border-(--accent) bg-(--soft) text-(--text)"
                      : "border-(--line) bg-(--raised) text-(--muted) hover:text-(--text)"
                  )}
                >
                  {getItemLabel(item)}
                </button>
              );
            })}
          </div>
        )}

        {activeItem && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-(--muted)">
              <span className="font-medium text-(--text)">{getItemLabel(activeItem)}</span>
              <div className="flex flex-wrap items-center gap-3">
                <span>
                  {t("novelcrafterConflictLocalColumnHeader")}:{" "}
                  {t("novelcrafterConflictWordsLabel").replace(
                    "{count}",
                    activeItem.localWords.toLocaleString()
                  )}
                </span>
                <span>
                  {t("novelcrafterConflictServerColumnHeader")}:{" "}
                  {t("novelcrafterConflictWordsLabel").replace(
                    "{count}",
                    activeItem.serverWords.toLocaleString()
                  )}
                </span>
              </div>
            </div>

            {viewMode === "inline" ? (
              <div className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-(--line) bg-(--bg) p-3.5 text-sm leading-relaxed">
                {activeItem.segments.length > 0 ? (
                  activeItem.segments.map((seg, idx) => (
                    <span
                      key={idx}
                      className={cn(
                        seg.type === "insert" &&
                          "rounded bg-(--success)/15 px-0.5 text-(--success)",
                        seg.type === "delete" &&
                          "rounded bg-(--danger)/15 px-0.5 text-(--danger) line-through"
                      )}
                    >
                      {seg.text}
                    </span>
                  ))
                ) : (
                  <span className="text-(--muted)">{t("novelcrafterConflictEmptySection")}</span>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="flex flex-col rounded-lg border border-(--line) bg-(--bg)">
                  <div className="flex items-center justify-between border-b border-(--line) bg-(--raised) px-3 py-2 text-xs font-medium text-(--text)">
                    <span>{t("novelcrafterConflictLocalColumnHeader")}</span>
                    <span className="text-(--muted)">
                      {t("novelcrafterConflictWordsLabel").replace(
                        "{count}",
                        activeItem.localWords.toLocaleString()
                      )}
                    </span>
                  </div>
                  <div className="max-h-64 overflow-y-auto whitespace-pre-wrap break-words p-3 text-sm leading-relaxed text-(--text)">
                    {activeItem.localText || (
                      <span className="text-(--muted)">
                        {t("novelcrafterConflictEmptySection")}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-col rounded-lg border border-(--line) bg-(--bg)">
                  <div className="flex items-center justify-between border-b border-(--line) bg-(--raised) px-3 py-2 text-xs font-medium text-(--text)">
                    <span>{t("novelcrafterConflictServerColumnHeader")}</span>
                    <span className="text-(--muted)">
                      {t("novelcrafterConflictWordsLabel").replace(
                        "{count}",
                        activeItem.serverWords.toLocaleString()
                      )}
                    </span>
                  </div>
                  <div className="max-h-64 overflow-y-auto whitespace-pre-wrap break-words p-3 text-sm leading-relaxed text-(--text)">
                    {activeItem.serverText || (
                      <span className="text-(--muted)">
                        {t("novelcrafterConflictEmptySection")}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        <DialogFooter className="flex-col-reverse gap-2 pt-2 sm:flex-row sm:flex-wrap sm:justify-end">
          <Button
            type="button"
            variant="destructive"
            disabled={isResolving}
            onClick={onLoadServer}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5"
          >
            {isResolving ? (
              <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download aria-hidden="true" className="h-3.5 w-3.5" />
            )}
            <span>
              {isResolving
                ? t("novelcrafterConflictResolvingLabel")
                : t("novelcrafterConflictLoadServerBtn")}
            </span>
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={isResolving}
            onClick={onKeepLocal}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5"
          >
            {isResolving ? (
              <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload aria-hidden="true" className="h-3.5 w-3.5" />
            )}
            <span>
              {isResolving
                ? t("novelcrafterConflictResolvingLabel")
                : t("novelcrafterConflictKeepLocalBtn")}
            </span>
          </Button>
          <Button
            type="button"
            variant="default"
            disabled={isResolving}
            onClick={onSnapshotThenLoadServer}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5"
          >
            {isResolving ? (
              <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Archive aria-hidden="true" className="h-3.5 w-3.5" />
            )}
            <span>
              {isResolving
                ? t("novelcrafterConflictResolvingLabel")
                : t("novelcrafterConflictSnapshotAndLoadServerBtn")}
            </span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
