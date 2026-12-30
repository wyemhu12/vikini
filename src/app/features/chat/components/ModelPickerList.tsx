"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, Lock, Scale, Search, Star } from "lucide-react";
import {
  MODEL_FILTERS,
  buildModelPickerSections,
  formatContextWindow,
  type ModelFilter,
} from "@/lib/core/modelPicker";
import {
  SELECTABLE_MODELS,
  isStrataLocalModel,
  type SelectableModel,
} from "@/lib/core/modelRegistry";
import type { TranslationKey } from "@/lib/utils/config";
import { useRecentModelsStore } from "@/lib/store/recentModelsStore";
import { cn } from "@/lib/utils/cn";
import { useLanguage } from "../hooks/useLanguage";
import type { LocalLlmStatus } from "../hooks/useLocalLlmHealth";
import LocalLlmStatusDot from "./LocalLlmStatusDot";

const FILTER_LABELS: Record<ModelFilter, TranslationKey> = {
  all: "modelFilterAll",
  fast: "modelFilterFast",
  reasoning: "modelFilterReasoning",
  free: "modelFilterFree",
  local: "modelFilterLocal",
};

interface ModelPickerListProps {
  currentModelId: string;
  isModelAllowed: (id: string) => boolean;
  defaultModelId?: string | null;
  effectiveDefaultModelId?: string;
  onSetDefaultModel?: (id: string | null) => Promise<void> | void;
  isSavingDefaultModel?: boolean;
  isLocalVisible: boolean;
  localStatus: LocalLlmStatus;
  onSelect: (id: string) => void;
  onOpenComparison?: () => void;
  onClose?: () => void;
  className?: string;
}

/** Searchable, filterable WAI-ARIA 1.2 grid popup combobox grouped by "recent" + provider (keyboard: ↑ ↓ Enter Esc). */
export default function ModelPickerList({
  currentModelId,
  isModelAllowed,
  defaultModelId,
  effectiveDefaultModelId,
  onSetDefaultModel,
  isSavingDefaultModel = false,
  isLocalVisible,
  localStatus,
  onSelect,
  onOpenComparison,
  onClose,
  className,
}: ModelPickerListProps) {
  const { t } = useLanguage();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ModelFilter>("all");
  const [activeIndex, setActiveIndex] = useState(0);
  const recentIds = useRecentModelsStore((s) => s.recentModelIds);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void useRecentModelsStore.persist.rehydrate();
  }, []);

  const sections = useMemo(
    () =>
      buildModelPickerSections(SELECTABLE_MODELS, {
        recentIds,
        query,
        filter,
        isLocalVisible,
        describe: (m) => (m.descKey ? t(m.descKey) : ""),
      }),
    [recentIds, query, filter, isLocalVisible, t]
  );
  const flat = useMemo(() => sections.flatMap((s) => s.models), [sections]);
  const filters = MODEL_FILTERS.filter((f) => f !== "local" || isLocalVisible);

  const unavailableReason = (model: SelectableModel): string | null => {
    if (!isModelAllowed(model.id)) return t("modelLocked");
    if (isStrataLocalModel(model.id) && localStatus === "offline") return t("modelOfflineLocal");
    return null;
  };

  const choose = (model: SelectableModel | undefined) => {
    if (!model || unavailableReason(model)) return;
    onSelect(model.id);
  };

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-index="${activeIndex}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape" && onClose) {
      e.preventDefault();
      onClose();
      return;
    }

    const targetEl = e.target instanceof Element ? e.target : null;
    if (targetEl?.closest("button")) {
      return;
    }

    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActiveIndex((i) => (flat.length ? (i + step + flat.length) % flat.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(flat[activeIndex]);
    }
  };

  let index = -1;
  return (
    <div className={cn("flex min-h-0 flex-col", className)} onKeyDown={handleKeyDown}>
      <div className="shrink-0 space-y-2 border-b border-(--line) p-3">
        <label className="flex items-center gap-2 rounded-xl border border-(--line) bg-(--raised) px-3 focus-within:ring-2 focus-within:ring-(--ring)">
          <Search
            aria-hidden="true"
            focusable="false"
            className="h-4 w-4 shrink-0 text-(--muted)"
          />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            data-focus-ring="container"
            role="combobox"
            aria-haspopup="grid"
            aria-expanded={flat.length > 0}
            aria-controls={flat.length > 0 ? listId : undefined}
            aria-activedescendant={flat[activeIndex] ? `${listId}-${activeIndex}` : undefined}
            aria-label={t("modelPickerSearch")}
            placeholder={t("modelPickerSearch")}
            className="h-10 w-full bg-transparent text-sm text-(--text) placeholder:text-(--faint) outline-none"
          />
        </label>
        <div className="flex flex-wrap gap-1.5">
          {filters.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => {
                setFilter(f);
                setActiveIndex(0);
              }}
              className={cn(
                "h-8 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                filter === f
                  ? "border-transparent bg-(--soft) text-(--accent)"
                  : "border-(--line) text-(--muted) hover:text-(--text)"
              )}
            >
              {t(FILTER_LABELS[f])}
            </button>
          ))}
        </div>
      </div>

      {flat.length === 0 ? (
        <p role="status" className="px-3 py-8 text-center text-sm text-(--muted)">
          {t("modelPickerEmpty")}
        </p>
      ) : (
        <div
          ref={listRef}
          id={listId}
          role="grid"
          aria-label={t("modelPickerList")}
          className="min-h-0 flex-1 overflow-y-auto p-2 custom-scrollbar"
        >
          {sections.map((section) => (
            <div key={section.id} role="rowgroup">
              <div role="row">
                <div
                  role="columnheader"
                  aria-colspan={2}
                  className="px-2 pb-1 pt-3 text-xs font-semibold text-(--faint)"
                >
                  {section.id === "recent" ? t("modelGroupRecent") : section.label}
                </div>
              </div>
              {section.models.map((model) => {
                index += 1;
                const i = index;
                const reason = unavailableReason(model);
                const isCurrent = model.id === currentModelId;
                const isUserDefault = defaultModelId === model.id;
                const isEffectiveDefault = effectiveDefaultModelId === model.id;
                const canSetDefault = !reason && Boolean(onSetDefaultModel);
                const displayName = model.name ?? model.id;
                return (
                  <div
                    key={`${section.id}-${model.id}`}
                    id={`${listId}-${i}`}
                    data-index={i}
                    role="row"
                    aria-selected={i === activeIndex}
                    onMouseEnter={() => setActiveIndex(i)}
                    className={cn(
                      "flex items-center gap-1 rounded-lg pr-1",
                      i === activeIndex && "bg-(--raised)",
                      isCurrent && "bg-(--soft)",
                      reason && "opacity-50"
                    )}
                  >
                    <div
                      role="gridcell"
                      aria-disabled={reason ? true : undefined}
                      onClick={() => choose(model)}
                      className={cn(
                        "flex min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-lg px-2 py-2",
                        reason && "cursor-not-allowed"
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          {isStrataLocalModel(model.id) && (
                            <LocalLlmStatusDot status={localStatus} />
                          )}
                          <span className="break-words text-sm font-medium leading-snug text-(--text)">
                            {displayName}
                          </span>
                          <span
                            className={cn(
                              "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium",
                              model.isFree
                                ? "bg-(--soft) text-(--accent)"
                                : "border border-(--line) bg-(--raised) text-(--muted)"
                            )}
                          >
                            {model.isFree ? t("modelBadgeFree") : t("modelBadgePaid")}
                          </span>
                          {isEffectiveDefault && (
                            <span className="shrink-0 rounded-full border border-(--accent)/30 bg-(--soft) px-2 py-0.5 text-xs font-medium text-(--accent)">
                              {t("modelBadgeDefault")}
                            </span>
                          )}
                          <span className="shrink-0 text-xs text-(--faint)">
                            {formatContextWindow(model.contextWindow)} {t("modelContextSuffix")}
                          </span>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-xs text-(--muted)">
                          {reason ?? (model.descKey ? t(model.descKey) : "")}
                        </p>
                      </div>
                      {reason ? (
                        <Lock
                          aria-hidden="true"
                          focusable="false"
                          className="mt-1 h-3.5 w-3.5 shrink-0 text-(--faint)"
                        />
                      ) : (
                        isCurrent && (
                          <Check
                            aria-hidden="true"
                            focusable="false"
                            className="mt-1 h-4 w-4 shrink-0 text-(--accent)"
                          />
                        )
                      )}
                    </div>
                    <div role="gridcell" className="shrink-0">
                      {canSetDefault && (
                        <button
                          type="button"
                          disabled={isSavingDefaultModel}
                          aria-pressed={isUserDefault}
                          aria-label={
                            isUserDefault
                              ? `${t("modelRemoveDefault")}: ${displayName}`
                              : `${t("modelSetAsDefault")}: ${displayName}`
                          }
                          title={isUserDefault ? t("modelRemoveDefault") : t("modelSetAsDefault")}
                          onClick={(e) => {
                            e.stopPropagation();
                            void onSetDefaultModel?.(isUserDefault ? null : model.id);
                          }}
                          className={cn(
                            "flex h-11 w-11 shrink-0 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) disabled:opacity-50 md:h-9 md:w-9",
                            isUserDefault
                              ? "text-(--accent) hover:bg-(--raised-hover)"
                              : "text-(--faint) hover:bg-(--raised-hover) hover:text-(--text)"
                          )}
                        >
                          <Star
                            aria-hidden="true"
                            focusable="false"
                            className={cn("h-4 w-4", isUserDefault && "fill-current")}
                          />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}

      <div
        className={cn(
          "shrink-0 items-center justify-between gap-2 border-t border-(--line) px-3 py-2 text-xs text-(--faint)",
          onOpenComparison ? "flex" : "hidden md:flex"
        )}
      >
        <div className="hidden items-center gap-2.5 md:flex">
          <span>
            <kbd className="font-mono">↑↓</kbd> {t("modelPickerHintMove")}
          </span>
          <span>
            <kbd className="font-mono">Enter</kbd> {t("modelPickerHintSelect")}
          </span>
          <span>
            <kbd className="font-mono">Esc</kbd> {t("modelPickerHintClose")}
          </span>
        </div>
        {onOpenComparison && (
          <button
            type="button"
            onClick={onOpenComparison}
            className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-(--line) bg-(--raised) px-3 text-xs font-medium text-(--text) transition-[background-color,color,border-color,scale] duration-150 ease-out hover:border-(--accent)/40 hover:bg-(--soft) hover:text-(--accent) active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) md:min-h-8 md:w-auto md:shrink-0"
          >
            <Scale aria-hidden="true" focusable="false" className="h-3.5 w-3.5 shrink-0" />
            <span>{t("modelCompareButton")}</span>
          </button>
        )}
      </div>
    </div>
  );
}
