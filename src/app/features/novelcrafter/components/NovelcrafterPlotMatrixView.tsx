// /app/features/novelcrafter/components/NovelcrafterPlotMatrixView.tsx
"use client";

import React, { useMemo, useState } from "react";
import { AlertTriangle, Check, Crown, Grid2x2 } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import type {
  CodexEntry,
  PlotMatrixCell,
  PlotMatrixData,
} from "@/lib/features/novelcrafter/codexSchemas";
import {
  computePlotMatrixSnapshot,
  type PlotMatrixColumnMode,
  type PlotMatrixRow,
  type PlotMatrixRowMode,
} from "@/lib/features/novelcrafter/plotMatrix";
import type { NovelcrafterChapter, StoryBible } from "@/lib/features/novelcrafter/types";
import { useLanguage } from "../../chat/hooks/useLanguage";
import PlotMatrixCellPopover from "./PlotMatrixCellPopover";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";

export interface NovelcrafterPlotMatrixViewProps {
  chapters: readonly NovelcrafterChapter[];
  storyBible: StoryBible;
  plotMatrix?: PlotMatrixData;
  onUpsertCell: (chapterId: string, codexId: string, patch: Partial<PlotMatrixCell>) => void;
  onOpenChapter: (chapterId: string) => void;
}

export default function NovelcrafterPlotMatrixView({
  chapters,
  storyBible,
  plotMatrix,
  onUpsertCell,
  onOpenChapter,
}: NovelcrafterPlotMatrixViewProps) {
  const { t } = useLanguage();
  const [columnMode, setColumnMode] = useState<PlotMatrixColumnMode>("characters");
  const [rowMode, setRowMode] = useState<PlotMatrixRowMode>("chapters");
  const [selectedCell, setSelectedCell] = useState<{
    chapterId: string;
    chapterTitle: string;
    entity: CodexEntry;
    autoMentions: number;
  } | null>(null);

  const snapshot = useMemo(
    () =>
      computePlotMatrixSnapshot({
        chapters,
        storyBible,
        plotMatrix,
        columnMode,
        rowMode,
      }),
    [chapters, storyBible, plotMatrix, columnMode, rowMode]
  );

  const modeLabels: Record<PlotMatrixColumnMode, string> = {
    characters: t("novelcrafterMatrixModeCharacters"),
    pov: t("novelcrafterMatrixModePov"),
    subplots: t("novelcrafterMatrixModeSubplots"),
  };
  const modeTips: Record<PlotMatrixColumnMode, string> = {
    characters: t("ncTipMatrixModeCharacters"),
    pov: t("ncTipMatrixModePov"),
    subplots: t("ncTipMatrixModeSubplots"),
  };

  const activeCellState = selectedCell
    ? (snapshot.cellsByRowEntity[`${selectedCell.chapterId}::${selectedCell.entity.id}`]?.cell ??
      plotMatrix?.cells[`${selectedCell.chapterId}::${selectedCell.entity.id}`])
    : undefined;

  const handleSelectCell = (row: PlotMatrixRow, col: CodexEntry, autoMentions: number) => {
    setSelectedCell({
      chapterId: row.chapterId,
      chapterTitle: row.chapterTitle,
      entity: col,
      autoMentions,
    });
  };

  return (
    <div
      className="flex-1 min-h-0 flex flex-col bg-(--bg) overflow-hidden"
      data-testid="plot-matrix-view"
    >
      {/* Header & Controls */}
      <div className="shrink-0 px-4 md:px-6 py-4 border-b border-(--line) bg-(--surface) flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-(--text) flex items-center gap-2">
            <Grid2x2 className="w-4 h-4 text-(--accent)" />
            <span>{t("novelcrafterMatrixTitle")}</span>
            <NovelcrafterHelpButton topicId="plot_matrix" side="bottom" align="start" />
          </h2>
          <p className="text-xs text-(--muted) mt-0.5">{t("novelcrafterMatrixSubtitle")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-(--raised) p-0.5 border border-(--line)">
            {(["characters", "pov", "subplots"] as const).map((mode) => (
              <NovelcrafterActionTooltip key={mode} content={modeTips[mode]} side="bottom">
                <button
                  type="button"
                  aria-pressed={columnMode === mode}
                  onClick={() => {
                    setColumnMode(mode);
                    setSelectedCell(null);
                  }}
                  data-testid={`matrix-col-mode-${mode}`}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                    columnMode === mode
                      ? "bg-(--surface) text-(--text) shadow-xs"
                      : "text-(--muted) hover:text-(--text)"
                  )}
                >
                  {modeLabels[mode]}
                </button>
              </NovelcrafterActionTooltip>
            ))}
          </div>

          <div className="inline-flex rounded-lg bg-(--raised) p-0.5 border border-(--line)">
            {(
              [
                ["chapters", "novelcrafterMatrixRowChapters", "ncTipMatrixRowChapters"],
                ["scenes", "novelcrafterMatrixRowScenes", "ncTipMatrixRowScenes"],
              ] as const
            ).map(([rMode, labelKey, tipKey]) => (
              <NovelcrafterActionTooltip key={rMode} content={t(tipKey)} side="bottom">
                <button
                  type="button"
                  aria-pressed={rowMode === rMode}
                  onClick={() => setRowMode(rMode)}
                  data-testid={`matrix-row-mode-${rMode}`}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                    rowMode === rMode
                      ? "bg-(--surface) text-(--text) shadow-xs"
                      : "text-(--muted) hover:text-(--text)"
                  )}
                >
                  {t(labelKey)}
                </button>
              </NovelcrafterActionTooltip>
            ))}
          </div>
        </div>
      </div>

      {/* Selected cell editor bar */}
      {selectedCell && (
        <div className="shrink-0 px-4 md:px-6 pt-3">
          <PlotMatrixCellPopover
            chapterTitle={selectedCell.chapterTitle}
            entityName={selectedCell.entity.name}
            autoMentions={selectedCell.autoMentions}
            cell={activeCellState}
            showPovToggle={columnMode !== "subplots"}
            onUpdateCell={(patch) =>
              onUpsertCell(selectedCell.chapterId, selectedCell.entity.id, patch)
            }
            onOpenChapter={() => onOpenChapter(selectedCell.chapterId)}
            onClose={() => setSelectedCell(null)}
          />
        </div>
      )}

      {/* Matrix grid or Empty */}
      <div className="flex-1 min-h-0 overflow-auto p-4 md:p-6 custom-scrollbar">
        {snapshot.columns.length === 0 ? (
          <div className="mx-auto max-w-lg rounded-2xl border border-dashed border-(--line) bg-(--surface) p-8 text-center text-sm text-(--muted)">
            {t("novelcrafterMatrixEmptyColumns").replace("{mode}", modeLabels[columnMode])}
          </div>
        ) : (
          <div className="inline-block min-w-full rounded-xl border border-(--line) bg-(--surface) overflow-x-clip">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-(--line) bg-(--raised)">
                  <th className="sticky left-0 z-10 bg-(--raised) px-3 py-2.5 font-semibold text-(--text) min-w-[180px] border-r border-(--line)">
                    {rowMode === "chapters"
                      ? t("novelcrafterMatrixRowChapters")
                      : t("novelcrafterMatrixRowScenes")}
                  </th>
                  {snapshot.columns.map((col) => {
                    const stats = snapshot.statsByEntity[col.id];
                    const povPct =
                      stats?.povShareRatio !== undefined
                        ? Math.round(stats.povShareRatio * 100)
                        : null;
                    return (
                      <th
                        key={col.id}
                        className="px-3 py-2.5 font-semibold text-(--text) min-w-[120px] border-r border-(--line) last:border-r-0 align-top"
                      >
                        <div className="truncate">{col.name}</div>
                        <div className="mt-1 flex flex-wrap items-center gap-1 font-normal text-(--muted)">
                          <span>
                            {stats?.chaptersAppeared ?? 0}/{chapters.length}
                          </span>
                          {stats?.hasAbsenceWarning && (
                            <span
                              title={t("novelcrafterMatrixAbsenceWarning").replace(
                                "{count}",
                                String(stats.longestAbsenceStreak)
                              )}
                              data-testid={`matrix-absence-warn-${col.id}`}
                              className="inline-flex items-center gap-0.5 rounded bg-(--warning)/15 px-1 py-0.5 text-xs text-(--warning)"
                            >
                              <AlertTriangle className="w-3 h-3" />
                              <span>{stats.longestAbsenceStreak}</span>
                            </span>
                          )}
                          {stats?.hasPovImbalanceWarning && povPct !== null && (
                            <span
                              title={t("novelcrafterMatrixPovSkewWarning").replace(
                                "{percent}",
                                String(povPct)
                              )}
                              data-testid={`matrix-pov-warn-${col.id}`}
                              className="inline-flex items-center gap-0.5 rounded bg-(--warning)/15 px-1 py-0.5 text-xs text-(--warning)"
                            >
                              <Crown className="w-3 h-3" />
                              <span>{povPct}%</span>
                            </span>
                          )}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {snapshot.rows.map((row) => (
                  <tr
                    key={row.rowId}
                    className="border-b border-(--line) last:border-b-0 hover:bg-(--raised)/40"
                  >
                    <th className="sticky left-0 z-10 bg-(--surface) px-3 py-2 font-medium text-(--text) border-r border-(--line) max-w-[240px]">
                      <button
                        type="button"
                        onClick={() => onOpenChapter(row.chapterId)}
                        className="w-full text-left truncate hover:text-(--accent)"
                      >
                        {row.label}
                      </button>
                    </th>
                    {snapshot.columns.map((col) => {
                      const cellData = snapshot.cellsByRowEntity[`${row.rowId}::${col.id}`];
                      const isSel =
                        selectedCell?.chapterId === row.chapterId &&
                        selectedCell?.entity.id === col.id;
                      const manual = cellData?.cell;
                      return (
                        <td
                          key={col.id}
                          className="p-1.5 border-r border-(--line) last:border-r-0 align-middle"
                        >
                          <button
                            type="button"
                            onClick={() => handleSelectCell(row, col, cellData?.autoMentions ?? 0)}
                            data-testid={`matrix-cell-${row.rowId}-${col.id}`}
                            className={cn(
                              "w-full min-h-8 rounded-lg px-2 py-1 flex items-center justify-center gap-1 transition-colors border",
                              isSel
                                ? "border-(--accent) bg-(--accent)/15 text-(--text)"
                                : cellData?.active
                                  ? "border-(--accent)/30 bg-(--soft) text-(--text) hover:border-(--accent)"
                                  : "border-transparent hover:border-(--line) text-(--faint)"
                            )}
                          >
                            {manual?.isPov && (
                              <Crown className="w-3 h-3 text-(--accent) shrink-0" />
                            )}
                            {manual?.tagged && (
                              <Check className="w-3 h-3 text-(--success) shrink-0" />
                            )}
                            {(cellData?.autoMentions ?? 0) > 0 && (
                              <span className="font-mono text-xs">{cellData.autoMentions}</span>
                            )}
                            {manual?.note && (
                              <span className="max-w-[72px] truncate text-xs text-(--muted)">
                                {manual.note}
                              </span>
                            )}
                            {!cellData?.active && <span>·</span>}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
