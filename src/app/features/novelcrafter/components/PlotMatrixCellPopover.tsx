// /app/features/novelcrafter/components/PlotMatrixCellPopover.tsx
"use client";

import React, { useEffect, useState } from "react";
import { ExternalLink, X } from "lucide-react";
import {
  MAX_PLOT_MATRIX_NOTE_CHARS,
  type PlotMatrixCell,
} from "@/lib/features/novelcrafter/codexSchemas";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";

export interface PlotMatrixCellPopoverProps {
  chapterTitle: string;
  entityName: string;
  autoMentions: number;
  cell?: PlotMatrixCell;
  showPovToggle: boolean;
  onUpdateCell: (patch: Partial<PlotMatrixCell>) => void;
  onOpenChapter: () => void;
  onClose: () => void;
}

export default function PlotMatrixCellPopover({
  chapterTitle,
  entityName,
  autoMentions,
  cell,
  showPovToggle,
  onUpdateCell,
  onOpenChapter,
  onClose,
}: PlotMatrixCellPopoverProps) {
  const { t } = useLanguage();
  const [noteDraft, setNoteDraft] = useState(cell?.note ?? "");

  useEffect(() => {
    setNoteDraft(cell?.note ?? "");
  }, [cell?.note]);

  const commitNote = () => {
    const clean = noteDraft.trim();
    if (clean !== (cell?.note ?? "")) {
      onUpdateCell({ note: clean });
    }
  };

  return (
    <div
      role="dialog"
      aria-label={`${chapterTitle} — ${entityName}`}
      data-testid="plot-matrix-cell-editor"
      className="rounded-xl border border-(--accent)/40 bg-(--surface) p-3.5 shadow-md space-y-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs font-semibold text-(--text) truncate">
              {entityName} · {chapterTitle}
            </span>
            <NovelcrafterHelpButton topicId="plot_matrix_cell" side="bottom" align="start" />
          </div>
          <div className="text-xs text-(--muted)">
            {t("novelcrafterMatrixCellAutoMentions").replace("{count}", String(autoMentions))}
          </div>
        </div>
        <NovelcrafterActionTooltip content={t("ncTipCloseBar")} side="left">
          <button
            type="button"
            onClick={onClose}
            aria-label={t("close")}
            className="p-1 rounded-md text-(--muted) hover:text-(--text) hover:bg-(--raised)"
          >
            <X className="w-4 h-4" />
          </button>
        </NovelcrafterActionTooltip>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <label className="inline-flex items-center gap-2 text-xs text-(--text) cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(cell?.tagged)}
            onChange={(e) => onUpdateCell({ tagged: e.target.checked })}
            data-testid="matrix-cell-tagged-checkbox"
            className="rounded border-(--line)"
          />
          <span>{t("novelcrafterMatrixCellTagged")}</span>
        </label>

        {showPovToggle && (
          <label className="inline-flex items-center gap-2 text-xs text-(--text) cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(cell?.isPov)}
              onChange={(e) => onUpdateCell({ isPov: e.target.checked })}
              data-testid="matrix-cell-pov-checkbox"
              className="rounded border-(--line)"
            />
            <span>{t("novelcrafterMatrixCellPov")}</span>
          </label>
        )}
      </div>

      <div className="flex items-center gap-2">
        <input
          type="text"
          value={noteDraft}
          maxLength={MAX_PLOT_MATRIX_NOTE_CHARS}
          onChange={(e) => setNoteDraft(e.target.value)}
          onBlur={commitNote}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (e.key === "Enter") {
              e.preventDefault();
              commitNote();
            }
          }}
          placeholder={t("novelcrafterMatrixCellNotePlaceholder")}
          data-testid="matrix-cell-note-input"
          className="flex-1 min-w-0 rounded-lg border border-(--line) bg-(--raised) px-2.5 py-1.5 text-xs text-(--text) placeholder:text-(--muted) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
        />
        <NovelcrafterActionTooltip content={t("ncTipMatrixJumpChapter")} side="top">
          <button
            type="button"
            onClick={onOpenChapter}
            data-testid="matrix-cell-open-chapter"
            className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-(--line) bg-(--raised) px-2.5 py-1.5 text-xs font-medium text-(--text) hover:bg-(--raised-hover)"
          >
            <ExternalLink className="w-3.5 h-3.5 text-(--accent)" />
            <span>{t("novelcrafterMatrixJumpChapter")}</span>
          </button>
        </NovelcrafterActionTooltip>
      </div>
    </div>
  );
}
