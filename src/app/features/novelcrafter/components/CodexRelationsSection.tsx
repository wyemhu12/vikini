// /app/features/novelcrafter/components/CodexRelationsSection.tsx
"use client";

import React, { useState } from "react";
import { Eye, EyeOff, Link2, X } from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import {
  MAX_CODEX_RELATIONS,
  type CodexEntry,
  type CodexRelation,
} from "@/lib/features/novelcrafter/codexSchemas";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";

export interface CodexRelationsSectionProps {
  entryId: string;
  relations: readonly CodexRelation[] | undefined;
  relationsVisibleToAI: boolean | undefined;
  allEntries: readonly CodexEntry[];
  onUpdateRelations: (relations: CodexRelation[]) => void;
  onToggleRelationsVisibleToAI: () => void;
  onSelectRelatedEntry?: (entryId: string) => void;
}

export default function CodexRelationsSection({
  entryId,
  relations,
  relationsVisibleToAI,
  allEntries,
  onUpdateRelations,
  onToggleRelationsVisibleToAI,
  onSelectRelatedEntry,
}: CodexRelationsSectionProps) {
  const { t } = useLanguage();
  const [relTargetId, setRelTargetId] = useState("");
  const [relLabel, setRelLabel] = useState("");

  const otherEntries = allEntries.filter((other) => other.id !== entryId);
  const entryNameById = new Map(allEntries.map((item) => [item.id, item.name]));
  const effectiveRelTargetId =
    relTargetId && otherEntries.some((o) => o.id === relTargetId)
      ? relTargetId
      : (otherEntries[0]?.id ?? "");

  const isVisible = relationsVisibleToAI !== false;
  const visibleTip = isVisible
    ? t("ncTipCodexRelationsVisibleOn")
    : t("ncTipCodexRelationsVisibleOff");

  const handleAddRelation = () => {
    if (!effectiveRelTargetId) {
      return;
    }
    const current = relations ?? [];
    if (current.length >= MAX_CODEX_RELATIONS) {
      return;
    }
    const nextRel: CodexRelation = {
      id: `rel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      targetId: effectiveRelTargetId,
      label: relLabel.trim().slice(0, 120),
    };
    onUpdateRelations([...current, nextRel]);
    setRelLabel("");
  };

  return (
    <div className="space-y-2 pt-2 border-t border-(--line)">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-(--text)">
          <Link2 className="w-3.5 h-3.5 text-(--accent)" aria-hidden="true" />
          <span>{t("novelcrafterCodexRelationsLabel")}</span>
          <NovelcrafterHelpButton topicId="codex_relations" side="bottom" align="start" />
        </span>
        <NovelcrafterActionTooltip content={visibleTip} side="top">
          <button
            type="button"
            onClick={onToggleRelationsVisibleToAI}
            aria-pressed={isVisible}
            aria-label={visibleTip}
            className="inline-flex items-center gap-1 text-xs text-(--muted) hover:text-(--text)"
          >
            {isVisible ? (
              <Eye className="w-3.5 h-3.5 text-(--success)" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" />
            )}
          </button>
        </NovelcrafterActionTooltip>
      </div>

      {(relations?.length ?? 0) > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {relations?.map((rel) => {
            const targetName = entryNameById.get(rel.targetId) ?? rel.targetId;
            return (
              <span
                key={rel.id}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-(--raised) border border-(--line) text-xs text-(--text)"
              >
                <NovelcrafterActionTooltip content={t("ncTipCodexRelationJump")} side="top">
                  <button
                    type="button"
                    onClick={() => onSelectRelatedEntry?.(rel.targetId)}
                    className="font-medium text-(--accent) hover:underline"
                  >
                    {targetName}
                  </button>
                </NovelcrafterActionTooltip>
                {rel.label && <span className="text-(--muted)">({rel.label})</span>}
                <NovelcrafterActionTooltip content={t("ncTipCodexRelationDelete")} side="top">
                  <button
                    type="button"
                    aria-label={t("delete")}
                    onClick={() =>
                      onUpdateRelations((relations ?? []).filter((r) => r.id !== rel.id))
                    }
                    className="text-(--muted) hover:text-(--danger)"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </NovelcrafterActionTooltip>
              </span>
            );
          })}
        </div>
      )}

      {otherEntries.length > 0 && (
        <div className="flex flex-col sm:flex-row gap-2">
          <select
            value={effectiveRelTargetId}
            onChange={(e) => setRelTargetId(e.target.value)}
            aria-label={t("novelcrafterCodexRelationsTargetPlaceholder")}
            className="h-9 rounded-lg border border-(--line) bg-(--surface) px-2.5 text-xs text-(--text) sm:max-w-[160px]"
          >
            {otherEntries.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={relLabel}
            onChange={(e) => setRelLabel(e.target.value)}
            aria-label={t("novelcrafterCodexRelationsNotePlaceholder")}
            placeholder={t("novelcrafterCodexRelationsNotePlaceholder")}
            className="flex-1 h-9 rounded-lg border border-(--line) bg-(--surface) px-2.5 text-xs text-(--text) placeholder:text-(--faint)"
          />
          <button
            type="button"
            onClick={handleAddRelation}
            className="h-9 px-3 rounded-lg border border-(--line) bg-(--soft) text-xs font-medium text-(--accent) hover:bg-(--raised-hover)"
          >
            {t("novelcrafterCodexRelationsAddBtn")}
          </button>
        </div>
      )}
    </div>
  );
}
