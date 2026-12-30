"use client";

import React, { useMemo, useState } from "react";
import { ArrowUpDown, Scale, Search } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import {
  MODEL_COMPARISON_FILTERS,
  MODEL_COMPARISON_SORTS,
  filterAndSortComparisonModels,
  resolveModelComparisonEntries,
  type ModelComparisonEntry,
  type ModelComparisonFilter,
  type ModelComparisonSort,
} from "@/lib/core/modelPricing";
import { isStrataLocalModel } from "@/lib/core/modelRegistry";
import type { TranslationKey } from "@/lib/utils/config";
import { cn } from "@/lib/utils/cn";
import { useLanguage } from "../hooks/useLanguage";
import type { LocalLlmStatus } from "../hooks/useLocalLlmHealth";
import { ModelComparisonCard, ModelComparisonTableRow } from "./ModelComparisonCards";

const FILTER_LABEL_KEYS: Record<ModelComparisonFilter, TranslationKey> = {
  all: "modelCompareFilterAll",
  free: "modelCompareFilterFree",
  reasoning: "modelCompareFilterReasoning",
  vision: "modelCompareFilterVision",
  webSearch: "modelCompareFilterWebSearch",
  uncensored: "modelCompareFilterUncensored",
};

const SORT_LABEL_KEYS: Record<ModelComparisonSort, TranslationKey> = {
  default: "modelCompareSortDefault",
  "input-asc": "modelCompareSortInputAsc",
  "output-asc": "modelCompareSortOutputAsc",
  "context-desc": "modelCompareSortContextDesc",
};

export interface ModelComparisonDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentModelId: string;
  isModelAllowed: (id: string) => boolean;
  isLocalVisible: boolean;
  localStatus: LocalLlmStatus;
  onSelectModel: (id: string) => void;
}

export default function ModelComparisonDialog({
  open,
  onOpenChange,
  currentModelId,
  isModelAllowed,
  isLocalVisible,
  localStatus,
  onSelectModel,
}: ModelComparisonDialogProps) {
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ModelComparisonFilter>("all");
  const [sort, setSort] = useState<ModelComparisonSort>("default");

  const allEntries = useMemo(() => resolveModelComparisonEntries(), []);
  const totalAvailable = useMemo(
    () =>
      allEntries.filter((entry) => isLocalVisible || !isStrataLocalModel(entry.model.id)).length,
    [allEntries, isLocalVisible]
  );

  const visibleEntries = useMemo(
    () =>
      filterAndSortComparisonModels(allEntries, {
        query,
        filter,
        sort,
        isLocalVisible,
        describe: (entry: ModelComparisonEntry) =>
          [
            t(entry.pricing.bestForKey),
            t(entry.pricing.providerRouteKey),
            entry.pricing.noteKey ? t(entry.pricing.noteKey) : "",
            entry.model.descKey ? t(entry.model.descKey) : "",
          ].join(" "),
      }),
    [allEntries, query, filter, sort, isLocalVisible, t]
  );

  const getUnavailableReason = (modelId: string): string | null => {
    if (!isModelAllowed(modelId)) return t("modelLocked");
    if (isStrataLocalModel(modelId) && localStatus === "offline") return t("modelOfflineLocal");
    return null;
  };

  const handleSelect = (modelId: string) => {
    if (modelId === currentModelId || getUnavailableReason(modelId)) return;
    onSelectModel(modelId);
    onOpenChange(false);
  };

  const resetFilters = () => {
    setQuery("");
    setFilter("all");
    setSort("default");
  };

  const footerCountText = t("modelCompareFooterCount")
    .replace("{visible}", String(visibleEntries.length))
    .replace("{total}", String(totalAvailable));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex flex-col w-[calc(100vw-1rem)] sm:w-[calc(100vw-2rem)] max-w-6xl h-[min(88dvh,820px)] max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)] gap-0 p-0 overflow-hidden">
        {/* Region 1: Fixed Header & Filter Toolbar */}
        <div className="shrink-0 space-y-3 border-b border-(--line) px-4 pb-3.5 pt-4 sm:px-5 sm:pt-5">
          <DialogHeader className="pr-8 text-left">
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-(--soft) text-(--accent)"
              >
                <Scale aria-hidden="true" focusable="false" className="h-4 w-4" />
              </span>
              <DialogTitle className="text-base sm:text-lg font-semibold text-(--text)">
                {t("modelCompareTitle")}
              </DialogTitle>
            </div>
            <DialogDescription className="text-xs sm:text-sm text-(--muted)">
              {t("modelCompareSubtitle")}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-(--line) bg-(--raised) px-3 focus-within:ring-2 focus-within:ring-(--ring)">
              <Search
                aria-hidden="true"
                focusable="false"
                className="h-4 w-4 shrink-0 text-(--muted)"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                data-focus-ring="container"
                aria-label={t("modelCompareSearchPlaceholder")}
                placeholder={t("modelCompareSearchPlaceholder")}
                className="h-10 w-full min-w-0 bg-transparent text-sm text-(--text) placeholder:text-(--muted) outline-none"
              />
            </label>

            <label className="flex shrink-0 items-center gap-2 rounded-xl border border-(--line) bg-(--raised) px-3 focus-within:ring-2 focus-within:ring-(--ring)">
              <ArrowUpDown
                aria-hidden="true"
                focusable="false"
                className="h-4 w-4 shrink-0 text-(--muted)"
              />
              <span className="sr-only">{t("modelCompareSortLabel")}</span>
              <select
                aria-label={t("modelCompareSortLabel")}
                value={sort}
                onChange={(e) => setSort(e.target.value as ModelComparisonSort)}
                className="h-10 w-full min-w-0 bg-transparent text-xs sm:text-sm font-medium text-(--text) outline-none cursor-pointer sm:w-auto"
              >
                {MODEL_COMPARISON_SORTS.map((sortOption) => (
                  <option
                    key={sortOption}
                    value={sortOption}
                    className="bg-(--surface) text-(--text)"
                  >
                    {t(SORT_LABEL_KEYS[sortOption])}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {MODEL_COMPARISON_FILTERS.map((f) => {
              const isActive = filter === f;
              return (
                <button
                  key={f}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setFilter(f)}
                  className={cn(
                    "h-8 rounded-full border px-3 text-xs font-medium transition-[background-color,color,border-color,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                    isActive
                      ? "border-transparent bg-(--soft) text-(--accent)"
                      : "border-(--line) text-(--muted) hover:bg-(--raised) hover:text-(--text)"
                  )}
                >
                  {t(FILTER_LABEL_KEYS[f])}
                </button>
              );
            })}
          </div>
        </div>

        {/* Region 2: Independent Scrollable Content (Desktop Sticky Table / Mobile Cards) */}
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden custom-scrollbar">
          {visibleEntries.length === 0 ? (
            <EmptyState
              icon={<Search aria-hidden="true" focusable="false" className="h-5 w-5" />}
              title={t("modelCompareEmptyTitle")}
              description={t("modelCompareEmptyDesc")}
              action={{
                label: t("modelCompareResetFilters"),
                onClick: resetFilters,
              }}
              className="py-12"
            />
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead className="sticky top-0 z-10 border-b border-(--line) bg-(--surface)">
                    <tr className="text-xs font-semibold text-(--muted)">
                      <th scope="col" className="py-2.5 pl-5 pr-3">
                        {t("modelCompareColModel")}
                      </th>
                      <th scope="col" className="px-3 py-2.5">
                        {t("modelCompareColPricing")}
                      </th>
                      <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
                        {t("modelCompareColCache")}
                      </th>
                      <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
                        {t("modelCompareColLimits")}
                      </th>
                      <th scope="col" className="px-3 py-2.5">
                        {t("modelCompareColCapabilities")}
                      </th>
                      <th scope="col" className="px-3 py-2.5">
                        {t("modelCompareColBestFor")}
                      </th>
                      <th scope="col" className="py-2.5 pl-3 pr-5 text-right">
                        {t("modelCompareColAction")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleEntries.map((entry) => (
                      <ModelComparisonTableRow
                        key={entry.model.id}
                        entry={entry}
                        isCurrent={entry.model.id === currentModelId}
                        unavailableReason={getUnavailableReason(entry.model.id)}
                        localStatus={localStatus}
                        onSelect={handleSelect}
                      />
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-3 p-3.5 md:hidden">
                {visibleEntries.map((entry) => (
                  <ModelComparisonCard
                    key={entry.model.id}
                    entry={entry}
                    isCurrent={entry.model.id === currentModelId}
                    unavailableReason={getUnavailableReason(entry.model.id)}
                    localStatus={localStatus}
                    onSelect={handleSelect}
                  />
                ))}
              </div>
            </>
          )}
        </div>

        {/* Region 3: Fixed Footer Disclaimer & Visible Count */}
        <div className="shrink-0 flex flex-col gap-1 border-t border-(--line) bg-(--raised)/60 px-4 py-2.5 text-xs text-(--muted) sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <span className="font-medium text-(--text) tabular-nums">{footerCountText}</span>
          <span className="leading-snug">{t("modelCompareFooterDisclaimer")}</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
