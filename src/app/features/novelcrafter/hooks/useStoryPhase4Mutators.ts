// /app/features/novelcrafter/hooks/useStoryPhase4Mutators.ts
"use client";

import { useCallback } from "react";
import { confirm } from "@/lib/store/confirmStore";
import { toast } from "@/lib/store/toastStore";
import {
  MAX_CODEX_ENTRIES,
  MAX_PLOT_MATRIX_CELLS,
  MAX_PLOT_MATRIX_NOTE_CHARS,
  MAX_WORKSHOP_MESSAGES,
  createEmptyPlotMatrixData,
  type CodexEntry,
  type PlotMatrixCell,
  type WorkshopChatMessage,
} from "@/lib/features/novelcrafter/codexSchemas";
import { getEffectiveCodexEntries } from "@/lib/features/novelcrafter/codexMigration";
import type { NovelcrafterStoryState } from "@/lib/features/novelcrafter/types";
import type { TranslationKey } from "@/lib/utils/translations";

type CommitStateChange = (
  updater: (prev: NovelcrafterStoryState) => NovelcrafterStoryState,
  options?: { immediate?: boolean; skipSave?: boolean; dirtyChapterId?: string }
) => void;

export function buildPlotMatrixCellKey(chapterId: string, codexId: string): string {
  return `${chapterId}::${codexId}`;
}

export function useStoryPhase4Mutators(
  commitStateChange: CommitStateChange,
  t: (key: TranslationKey) => string
) {
  const appendWorkshopMessage = useCallback(
    (message: WorkshopChatMessage) => {
      commitStateChange(
        (prev) => {
          const existing = prev.workshopMessages ?? [];
          const next = [...existing, message].slice(-MAX_WORKSHOP_MESSAGES);
          return { ...prev, workshopMessages: next };
        },
        { immediate: true }
      );
    },
    [commitStateChange]
  );

  const updateWorkshopMessage = useCallback(
    (
      messageId: string,
      patch: Partial<Pick<WorkshopChatMessage, "content" | "thinking" | "model" | "routedModel">>
    ) => {
      commitStateChange(
        (prev) => {
          const existing = prev.workshopMessages ?? [];
          if (!existing.some((m) => m.id === messageId)) return prev;
          return {
            ...prev,
            workshopMessages: existing.map((m) => (m.id === messageId ? { ...m, ...patch } : m)),
          };
        },
        { immediate: true }
      );
    },
    [commitStateChange]
  );

  const clearWorkshopMessages = useCallback(async () => {
    const confirmed = await confirm({
      title: t("novelcrafterWorkshopClearConfirmTitle"),
      description: t("novelcrafterWorkshopClearConfirmDesc"),
      variant: "danger",
    });
    if (!confirmed) return;
    commitStateChange((prev) => ({ ...prev, workshopMessages: [] }), { immediate: true });
  }, [commitStateChange, t]);

  const deleteWorkshopMessage = useCallback(
    (messageId: string) => {
      commitStateChange(
        (prev) => {
          const existing = prev.workshopMessages ?? [];
          if (!existing.some((m) => m.id === messageId)) return prev;
          return {
            ...prev,
            workshopMessages: existing.filter((m) => m.id !== messageId),
          };
        },
        { immediate: true }
      );
    },
    [commitStateChange]
  );

  const replaceWorkshopMessages = useCallback(
    (nextMessages: WorkshopChatMessage[]) => {
      commitStateChange(
        (prev) => ({
          ...prev,
          workshopMessages: nextMessages.slice(-MAX_WORKSHOP_MESSAGES),
        }),
        { immediate: true }
      );
    },
    [commitStateChange]
  );

  const upsertPlotMatrixCell = useCallback(
    (chapterId: string, codexId: string, patch: Partial<PlotMatrixCell>) => {
      const key = buildPlotMatrixCellKey(chapterId, codexId);
      let limitHit = false;
      commitStateChange(
        (prev) => {
          const matrix = prev.plotMatrix ?? createEmptyPlotMatrixData();
          const current = matrix.cells[key] ?? {};
          const nextCell: PlotMatrixCell = {
            ...current,
            ...patch,
            ...(typeof (patch.note ?? current.note) === "string"
              ? { note: (patch.note ?? current.note ?? "").slice(0, MAX_PLOT_MATRIX_NOTE_CHARS) }
              : {}),
          };
          const cleanNote = nextCell.note?.trim() ?? "";
          const isEmpty = !nextCell.tagged && !nextCell.isPov && !cleanNote;
          const nextCells = { ...matrix.cells };
          if (isEmpty) {
            delete nextCells[key];
          } else {
            if (!nextCells[key] && Object.keys(nextCells).length >= MAX_PLOT_MATRIX_CELLS) {
              limitHit = true;
              return prev;
            }
            nextCells[key] = {
              ...(nextCell.tagged ? { tagged: true } : {}),
              ...(nextCell.isPov ? { isPov: true } : {}),
              ...(cleanNote ? { note: cleanNote } : {}),
            };
          }
          return { ...prev, plotMatrix: { cells: nextCells } };
        },
        { immediate: true }
      );
      if (limitHit) {
        toast.error(
          t("novelcrafterMatrixCellLimitReached").replace("{max}", String(MAX_PLOT_MATRIX_CELLS))
        );
      }
    },
    [commitStateChange, t]
  );

  const deletePlotMatrixCell = useCallback(
    (chapterId: string, codexId: string) => {
      const key = buildPlotMatrixCellKey(chapterId, codexId);
      commitStateChange(
        (prev) => {
          const matrix = prev.plotMatrix;
          if (!matrix || !matrix.cells[key]) return prev;
          const nextCells = { ...matrix.cells };
          delete nextCells[key];
          return { ...prev, plotMatrix: { cells: nextCells } };
        },
        { immediate: true }
      );
    },
    [commitStateChange]
  );

  const upsertCodexEntry = useCallback(
    (entry: CodexEntry) => {
      let limitHit = false;
      commitStateChange(
        (prev) => {
          const current = getEffectiveCodexEntries(prev.storyBible);
          const idx = current.findIndex((item) => item.id === entry.id);
          if (idx === -1 && current.length >= MAX_CODEX_ENTRIES) {
            limitHit = true;
            return prev;
          }
          const nextEntries =
            idx >= 0 ? current.map((item, i) => (i === idx ? entry : item)) : [...current, entry];
          return {
            ...prev,
            storyBible: {
              ...prev.storyBible,
              codexEntries: nextEntries,
              codexMigrated: true,
              characterCards: [],
              worldElements: [],
              characters: "",
              worldbuilding: "",
            },
          };
        },
        { immediate: true }
      );
      if (limitHit) {
        toast.error(t("limitReached"));
      }
    },
    [commitStateChange, t]
  );

  return {
    appendWorkshopMessage,
    updateWorkshopMessage,
    deleteWorkshopMessage,
    replaceWorkshopMessages,
    clearWorkshopMessages,
    upsertPlotMatrixCell,
    deletePlotMatrixCell,
    upsertCodexEntry,
  };
}
