// /lib/features/novelcrafter/plotMatrix.ts
// Plot Matrix calculation engine: chapter/scene mention counting, streaks, and POV imbalance (Phase 4 Wave 6).

import { parseSceneBeats } from "./chapterOutline";
import { findCodexMentionRanges } from "./codexMatcher";
import { getEffectiveCodexEntries } from "./codexMigration";
import type { CodexEntry, PlotMatrixCell, PlotMatrixData } from "./codexSchemas";
import type { NovelcrafterChapter, StoryBible } from "./types";

export type { PlotMatrixCell, PlotMatrixData };

export type PlotMatrixColumnMode = "characters" | "pov" | "subplots";
export type PlotMatrixRowMode = "chapters" | "scenes";

export interface PlotMatrixRow {
  rowId: string;
  chapterId: string;
  chapterIndex: number;
  chapterTitle: string;
  sceneIndex?: number;
  label: string;
  textForMentions: string;
}

export interface PlotMatrixColumnStats {
  entityId: string;
  chaptersAppeared: number;
  totalMentions: number;
  longestAbsenceStreak: number;
  trailingAbsenceStreak: number;
  hasAbsenceWarning: boolean; // >= 3 consecutive chapters absent (when chapters >= 4)
  povShareRatio?: number;
  hasPovImbalanceWarning?: boolean; // > 0.65 when >= 4 chapters have POV
}

export interface PlotMatrixCellComputed {
  autoMentions: number;
  cell?: PlotMatrixCell;
  active: boolean;
}

export interface PlotMatrixSnapshot {
  columns: CodexEntry[];
  rows: PlotMatrixRow[];
  cellsByRowEntity: Record<string, PlotMatrixCellComputed>;
  statsByEntity: Record<string, PlotMatrixColumnStats>;
}

export function buildPlotMatrixKey(chapterId: string, entityId: string): string {
  return `${chapterId}::${entityId}`;
}

export function selectPlotMatrixColumns(
  entries: readonly CodexEntry[],
  mode: PlotMatrixColumnMode
): CodexEntry[] {
  if (mode === "subplots") {
    return entries.filter((e) => e.category === "subplot");
  }
  const characters = entries.filter((e) => e.category === "character");
  if (mode === "pov") {
    const flagged = characters.filter((e) => e.isPovCharacter === true);
    return flagged.length > 0 ? flagged : characters;
  }
  return characters;
}

export function buildPlotMatrixRows(
  chapters: readonly NovelcrafterChapter[],
  rowMode: PlotMatrixRowMode
): PlotMatrixRow[] {
  if (rowMode === "chapters") {
    return chapters.map((ch, idx) => ({
      rowId: ch.id,
      chapterId: ch.id,
      chapterIndex: idx,
      chapterTitle: ch.title,
      label: `${idx + 1}. ${ch.title}`,
      textForMentions: [ch.title, ch.summary ?? "", ch.scenes, ch.content]
        .filter(Boolean)
        .join("\n"),
    }));
  }

  const rows: PlotMatrixRow[] = [];
  chapters.forEach((ch, chIdx) => {
    const beats = parseSceneBeats(ch.scenes);
    if (beats.length === 0) {
      rows.push({
        rowId: ch.id,
        chapterId: ch.id,
        chapterIndex: chIdx,
        chapterTitle: ch.title,
        label: `${chIdx + 1}. ${ch.title}`,
        textForMentions: [ch.title, ch.summary ?? "", ch.content].filter(Boolean).join("\n"),
      });
      return;
    }
    beats.forEach((beat, sceneIdx) => {
      rows.push({
        rowId: `${ch.id}::scene::${sceneIdx}`,
        chapterId: ch.id,
        chapterIndex: chIdx,
        chapterTitle: ch.title,
        sceneIndex: sceneIdx,
        label: `Ch.${chIdx + 1}.${sceneIdx + 1}: ${beat}`,
        textForMentions: beat,
      });
    });
  });
  return rows;
}

function countMentionsByEntity(storyBible: StoryBible, text: string): Record<string, number> {
  const counts: Record<string, number> = {};
  if (!text.trim()) return counts;
  const ranges = findCodexMentionRanges(storyBible, text, 4000);
  for (const r of ranges) {
    counts[r.entityId] = (counts[r.entityId] ?? 0) + 1;
  }
  return counts;
}

export function computePlotMatrixSnapshot(input: {
  chapters: readonly NovelcrafterChapter[];
  storyBible: StoryBible;
  plotMatrix?: PlotMatrixData;
  columnMode: PlotMatrixColumnMode;
  rowMode: PlotMatrixRowMode;
}): PlotMatrixSnapshot {
  const { chapters, storyBible, plotMatrix, columnMode, rowMode } = input;
  const effectiveEntries = getEffectiveCodexEntries(storyBible);
  const matcherBible: StoryBible = {
    ...storyBible,
    codexEntries: effectiveEntries,
  };
  const columns = selectPlotMatrixColumns(effectiveEntries, columnMode);
  const rows = buildPlotMatrixRows(chapters, rowMode);
  const savedCells = plotMatrix?.cells ?? {};

  // Always compute chapter-level presence and POV metrics across ALL chapters.
  const chapterMentions: Record<string, number>[] = chapters.map((ch) =>
    countMentionsByEntity(
      matcherBible,
      [ch.title, ch.summary ?? "", ch.scenes, ch.content].filter(Boolean).join("\n")
    )
  );

  let totalChaptersWithPov = 0;
  const povCountByEntity: Record<string, number> = {};
  chapters.forEach((ch) => {
    const chPovEntities = Object.entries(savedCells)
      .filter(([key, cell]) => key.startsWith(`${ch.id}::`) && cell.isPov)
      .map(([key]) => key.slice(ch.id.length + 2));
    if (chPovEntities.length > 0) {
      totalChaptersWithPov += 1;
      for (const eId of chPovEntities) {
        povCountByEntity[eId] = (povCountByEntity[eId] ?? 0) + 1;
      }
    }
  });

  const statsByEntity: Record<string, PlotMatrixColumnStats> = {};
  for (const col of columns) {
    let chaptersAppeared = 0;
    let totalMentions = 0;
    let currentAbsence = 0;
    let longestAbsenceStreak = 0;

    chapters.forEach((ch, idx) => {
      const mentions = chapterMentions[idx][col.id] ?? 0;
      const cell = savedCells[buildPlotMatrixKey(ch.id, col.id)];
      const present = mentions > 0 || Boolean(cell?.tagged || cell?.isPov || cell?.note?.trim());
      totalMentions += mentions;
      if (present) {
        chaptersAppeared += 1;
        currentAbsence = 0;
      } else {
        currentAbsence += 1;
        if (currentAbsence > longestAbsenceStreak) {
          longestAbsenceStreak = currentAbsence;
        }
      }
    });

    const entityPovCount = povCountByEntity[col.id] ?? 0;
    const povShareRatio =
      totalChaptersWithPov > 0 ? entityPovCount / totalChaptersWithPov : undefined;

    statsByEntity[col.id] = {
      entityId: col.id,
      chaptersAppeared,
      totalMentions,
      longestAbsenceStreak,
      trailingAbsenceStreak: currentAbsence,
      hasAbsenceWarning: chapters.length >= 4 && longestAbsenceStreak >= 3,
      ...(columnMode === "pov" && povShareRatio !== undefined ? { povShareRatio } : {}),
      ...(columnMode === "pov"
        ? {
            hasPovImbalanceWarning: totalChaptersWithPov >= 4 && (povShareRatio ?? 0) > 0.65,
          }
        : {}),
    };
  }

  const cellsByRowEntity: Record<string, PlotMatrixCellComputed> = {};
  for (const row of rows) {
    const rowMentionMap =
      rowMode === "chapters"
        ? chapterMentions[row.chapterIndex]
        : countMentionsByEntity(matcherBible, row.textForMentions);
    for (const col of columns) {
      const autoMentions = rowMentionMap[col.id] ?? 0;
      const cell = savedCells[buildPlotMatrixKey(row.chapterId, col.id)];
      const active = autoMentions > 0 || Boolean(cell?.tagged || cell?.isPov || cell?.note?.trim());
      cellsByRowEntity[`${row.rowId}::${col.id}`] = {
        autoMentions,
        cell,
        active,
      };
    }
  }

  return {
    columns,
    rows,
    cellsByRowEntity,
    statsByEntity,
  };
}
