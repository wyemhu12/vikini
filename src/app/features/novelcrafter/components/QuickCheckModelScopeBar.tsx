"use client";

import React, { useMemo } from "react";
import { Info, Play, Sparkles, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isModelAllowedById } from "@/lib/core/modelAccess";
import { SELECTABLE_MODELS } from "@/lib/core/modelRegistry";
import { getSelectableModelDisplayName } from "@/lib/features/novelcrafter/aiInheritanceTable";
import type {
  QuickCheckScopePlan,
  ResolvedQuickCheckModel,
} from "@/lib/features/novelcrafter/quickCheckScope";
import {
  QUICK_CHECK_DECISIONS_MODEL_ID,
  QUICK_CHECK_INHERIT_MODEL_VALUE,
  type QuickCheckScopeMode,
} from "@/lib/features/novelcrafter/quickCheckTypes";
import { cn } from "@/lib/utils/cn";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";

export interface QuickCheckModelScopeBarProps {
  totalChapters: number;
  masterSelectedModel: string;
  allowedModelIds?: ReadonlySet<string>;
  modelSelection: string;
  onChangeModelSelection: (next: string) => void;
  resolvedModel: ResolvedQuickCheckModel;
  scope: QuickCheckScopeMode;
  onChangeScope: (next: QuickCheckScopeMode) => void;
  rangeStart: number;
  rangeEnd: number;
  onChangeRangeStart: (val: number) => void;
  onChangeRangeEnd: (val: number) => void;
  scopePlan: QuickCheckScopePlan;
  isLoading: boolean;
  canRun: boolean;
  onRun: () => void;
  onStop: () => void;
}

const FOCUS_RING = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)";

export function QuickCheckModelScopeBar({
  totalChapters,
  masterSelectedModel,
  allowedModelIds,
  modelSelection,
  onChangeModelSelection,
  resolvedModel,
  scope,
  onChangeScope,
  rangeStart,
  rangeEnd,
  onChangeRangeStart,
  onChangeRangeEnd,
  scopePlan,
  isLoading,
  canRun,
  onRun,
  onStop,
}: QuickCheckModelScopeBarProps) {
  const { t } = useLanguage();

  const selectableModels = useMemo(
    () =>
      SELECTABLE_MODELS.filter(
        (m) =>
          m.id !== QUICK_CHECK_DECISIONS_MODEL_ID &&
          (!allowedModelIds || isModelAllowedById(m.id, allowedModelIds))
      ),
    [allowedModelIds]
  );

  const masterModelName = getSelectableModelDisplayName(masterSelectedModel);
  const isDecisionsSelected = resolvedModel.evaluationMode === "decisions";

  const handleApplyCapRange = () => {
    onChangeScope("range");
    onChangeRangeStart(1);
    onChangeRangeEnd(Math.min(totalChapters, resolvedModel.maxChapters));
  };

  return (
    <div className="shrink-0 border-b border-(--line) bg-(--raised)/40 px-5 py-3 space-y-2.5">
      {/* Row 1: Model selector + recommended Gemini Decisions chip + tooltip */}
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 min-w-0 w-full sm:w-auto sm:flex-1">
          <span className="text-xs font-semibold text-(--muted) shrink-0 whitespace-nowrap">
            {t("novelcrafterQuickCheckModelLabel")}
          </span>
          <select
            aria-label={t("novelcrafterQuickCheckModelLabel")}
            value={modelSelection}
            disabled={isLoading}
            onChange={(e) => onChangeModelSelection(e.target.value)}
            className={cn(
              "h-8 min-w-0 w-full flex-1 sm:max-w-xs rounded-lg border border-(--line) bg-(--surface) px-2.5 text-xs font-medium text-(--text) disabled:opacity-50",
              FOCUS_RING
            )}
          >
            <option value={QUICK_CHECK_INHERIT_MODEL_VALUE}>
              {t("novelcrafterQuickCheckModelInherit").replace("{model}", masterModelName)}
            </option>
            <option value={QUICK_CHECK_DECISIONS_MODEL_ID}>
              {t("novelcrafterQuickCheckModelDecisionsOption")}
            </option>
            {selectableModels.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>

        <NovelcrafterActionTooltip
          content={t("novelcrafterQuickCheckDecisionsTooltip")}
          side="bottom"
          align="end"
        >
          <button
            type="button"
            disabled={isLoading}
            onClick={() => onChangeModelSelection(QUICK_CHECK_DECISIONS_MODEL_ID)}
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-50 shrink-0",
              FOCUS_RING,
              isDecisionsSelected
                ? "border-(--accent) bg-(--soft) text-(--accent)"
                : "border-(--line) bg-(--surface) text-(--muted) hover:border-(--accent)/50 hover:text-(--text)"
            )}
          >
            <Sparkles aria-hidden="true" className="h-3 w-3 shrink-0" />
            <span>{t("novelcrafterQuickCheckRecommendedBadge")}</span>
            <Info aria-hidden="true" className="h-3 w-3 opacity-80 shrink-0" />
          </button>
        </NovelcrafterActionTooltip>
      </div>

      {/* Row 2: Scope selector + range inputs + Run/Stop button */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "current", label: t("novelcrafterQuickCheckScopeCurrent") },
              { id: "range", label: t("novelcrafterQuickCheckScopeRange") },
              { id: "all", label: t("novelcrafterQuickCheckScopeAll") },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={isLoading}
              aria-pressed={scope === item.id}
              onClick={() => onChangeScope(item.id)}
              className={cn(
                "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50",
                FOCUS_RING,
                scope === item.id
                  ? "border-(--accent) bg-(--soft) text-(--accent) font-semibold"
                  : "border-(--line) bg-(--surface) text-(--muted) hover:text-(--text)"
              )}
            >
              {item.label}
            </button>
          ))}

          {scope === "range" && totalChapters > 1 && (
            <div className="inline-flex items-center gap-1.5 ml-1 text-xs text-(--muted)">
              <input
                type="number"
                min={1}
                max={totalChapters}
                value={rangeStart}
                disabled={isLoading}
                onChange={(e) => onChangeRangeStart(Number(e.target.value) || 1)}
                aria-label={t("novelcrafterQuickCheckRangeFrom")}
                className={cn(
                  "h-7 w-14 rounded-md border border-(--line) bg-(--surface) px-1.5 text-center text-xs font-medium text-(--text)",
                  FOCUS_RING
                )}
              />
              <span>→</span>
              <input
                type="number"
                min={1}
                max={totalChapters}
                value={rangeEnd}
                disabled={isLoading}
                onChange={(e) => onChangeRangeEnd(Number(e.target.value) || 1)}
                aria-label={t("novelcrafterQuickCheckRangeTo")}
                className={cn(
                  "h-7 w-14 rounded-md border border-(--line) bg-(--surface) px-1.5 text-center text-xs font-medium text-(--text)",
                  FOCUS_RING
                )}
              />
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isLoading ? (
            <Button type="button" variant="destructive" size="sm" onClick={onStop}>
              <Square aria-hidden="true" className="h-3.5 w-3.5 mr-1.5 fill-current" />
              {t("stopBtn")}
            </Button>
          ) : (
            <Button type="button" size="sm" onClick={onRun} disabled={!canRun}>
              <Play aria-hidden="true" className="h-3.5 w-3.5 mr-1.5 fill-current" />
              {t("novelcrafterQuickCheckRunBtn")}
            </Button>
          )}
        </div>
      </div>

      {/* Cap warning or free-quota hint */}
      {scopePlan.exceedsCap ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-(--warning)/35 bg-(--warning)/10 px-3 py-1.5 text-xs text-(--text)">
          <span>
            {t("novelcrafterQuickCheckCapWarning")
              .replace("{count}", String(scopePlan.totalInScope))
              .replace("{max}", String(scopePlan.maxChapters))}
          </span>
          <button
            type="button"
            onClick={handleApplyCapRange}
            className={cn("font-semibold text-(--accent) hover:underline shrink-0", FOCUS_RING)}
          >
            {t("novelcrafterQuickCheckCapApplyBtn").replace(
              "{max}",
              String(Math.min(totalChapters, resolvedModel.maxChapters))
            )}
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-(--muted)">
          <span>{t("novelcrafterQuickCheckFreeQuotaHint")}</span>
          {scope !== "current" && scopePlan.skippedShortCount > 0 && (
            <span className="text-(--warning)">
              {t("novelcrafterQuickCheckShortSkippedHint").replace(
                "{count}",
                String(scopePlan.skippedShortCount)
              )}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
