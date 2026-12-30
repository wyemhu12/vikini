"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { SELECTABLE_MODELS, UI_GROUP_LABELS, type ModelUiGroup } from "@/lib/core/modelRegistry";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";
import type { TranslationKey } from "@/lib/utils/translations";

interface RankModelsModalProps {
  rank: string | null;
  allowedModels: string[];
  onClose: () => void;
  onToggleModel: (rank: string, modelId: string) => void;
  onReplaceModels: (rank: string, modelIds: string[]) => void;
}

const RANK_LABEL_KEYS: Record<string, TranslationKey> = {
  not_whitelisted: "userNotWhitelisted",
  basic: "userBasic",
  pro: "userPro",
  admin: "userAdmin",
};

export function RankModelsModal({
  rank,
  allowedModels,
  onClose,
  onToggleModel,
  onReplaceModels,
}: RankModelsModalProps) {
  const { t } = useLanguage();
  const [search, setSearch] = useState("");

  const groupedModels = useMemo(() => {
    const query = search.trim().toLowerCase();
    const groups = new Map<ModelUiGroup, Array<(typeof SELECTABLE_MODELS)[number]>>();

    for (const model of SELECTABLE_MODELS) {
      if (
        query &&
        !(model.name ?? "").toLowerCase().includes(query) &&
        !model.id.toLowerCase().includes(query)
      ) {
        continue;
      }
      const existing = groups.get(model.uiGroup) ?? [];
      existing.push(model);
      groups.set(model.uiGroup, existing);
    }

    return Array.from(groups.entries());
  }, [search]);

  if (!rank) return null;

  const rankTitle = RANK_LABEL_KEYS[rank] ? t(RANK_LABEL_KEYS[rank]) : rank;
  const selectedSet = new Set(allowedModels);

  const handleSelectGroup = (groupIds: string[], selectAll: boolean) => {
    const next = new Set(selectedSet);
    for (const id of groupIds) {
      if (selectAll) next.add(id);
      else next.delete(id);
    }
    onReplaceModels(rank, Array.from(next));
  };

  return (
    <Dialog open={Boolean(rank)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        className="max-w-2xl overflow-y-auto bg-(--surface) border-(--line) text-(--text) p-6 sm:rounded-xl"
      >
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold text-(--text)">
            {rankTitle} — {t("models")}
          </DialogTitle>
        </DialogHeader>

        <p className="text-sm text-(--muted)">{t("selectModelsForRank")}</p>

        <div className="relative">
          <Search
            aria-hidden="true"
            className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-(--faint)"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label={t("adminModelsSearchPlaceholder")}
            placeholder={t("adminModelsSearchPlaceholder")}
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-(--raised) border border-(--line) text-sm text-(--text) placeholder:text-(--faint) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
          />
        </div>

        <div className="space-y-4 max-h-96 overflow-y-auto pr-1">
          {groupedModels.length === 0 ? (
            <p className="text-sm text-(--muted) text-center py-6">{t("adminModelsNoMatch")}</p>
          ) : (
            groupedModels.map(([groupKey, models]) => {
              const groupIds = models.map((m) => m.id);
              const allInGroupSelected = groupIds.every((id) => selectedSet.has(id));
              return (
                <div key={groupKey} className="space-y-2">
                  <div className="flex items-center justify-between gap-2 pb-1 border-b border-(--line)">
                    <span className="text-xs font-semibold text-(--muted)">
                      {UI_GROUP_LABELS[groupKey]} ({models.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => handleSelectGroup(groupIds, !allInGroupSelected)}
                      className="text-xs font-medium text-(--accent) hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) rounded px-1"
                    >
                      {allInGroupSelected
                        ? t("adminModelsDeselectAllGroup")
                        : t("adminModelsSelectAllGroup")}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {models.map((model) => {
                      const isSelected = selectedSet.has(model.id);
                      return (
                        <label
                          key={model.id}
                          className={`flex items-start gap-2.5 p-3 rounded-lg cursor-pointer transition-colors ${
                            isSelected
                              ? "bg-(--soft) border border-(--accent)/30"
                              : "bg-(--raised) border border-(--line) hover:bg-(--raised-hover)"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => onToggleModel(rank, model.id)}
                            className="mt-0.5 w-4 h-4 rounded bg-(--raised) border-(--line) text-(--accent) focus:ring-(--accent)/50"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-medium text-(--text) truncate">
                              {model.name || model.id}
                            </div>
                            <div className="text-xs text-(--muted)">
                              {t("contextTokens")}: {(model.contextWindow / 1000).toFixed(0)}K{" "}
                              {t("tokens")}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="flex justify-end pt-2 border-t border-(--line)">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-(--accent) text-(--on-accent) rounded-lg text-sm font-medium hover:brightness-110 transition-[filter,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
          >
            {t("done")}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
