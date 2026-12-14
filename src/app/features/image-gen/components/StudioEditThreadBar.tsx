"use client";

import React from "react";
import { ChevronRight, GitBranch } from "lucide-react";
import type { EditLineageResult } from "@/lib/features/image-gen/editThreadHelpers";
import { cn } from "@/lib/utils/cn";
import type { StudioImageRecord } from "@/types/image-gen";
import { useLanguage } from "../../chat/hooks/useLanguage";

export interface StudioEditThreadBarProps {
  lineage: EditLineageResult;
  isEditMode: boolean;
  continueEditTurn: boolean;
  onToggleContinueEditTurn: () => void;
  onSelectThreadImage: (image: StudioImageRecord) => void;
}

/**
 * Interactive edit lineage breadcrumb (Original -> Edit #1 -> ...) + continue-turn toggle.
 */
export function StudioEditThreadBar({
  lineage,
  isEditMode,
  continueEditTurn,
  onToggleContinueEditTurn,
  onSelectThreadImage,
}: StudioEditThreadBarProps) {
  const { t } = useLanguage();
  if (lineage.chain.length <= 1 && !isEditMode && lineage.childBranches.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 w-full rounded-xl border border-(--line) bg-(--surface) px-3 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-1 min-w-0">
        {lineage.chain.map((node, idx) => {
          const label =
            node.depth === 0
              ? t("studioThreadOriginal")
              : t("studioThreadEditStep").replace("{step}", String(node.depth));
          return (
            <React.Fragment key={node.image.id}>
              {idx > 0 && (
                <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 text-(--muted)" />
              )}
              <button
                type="button"
                aria-current={node.isCurrent ? "step" : undefined}
                onClick={() => onSelectThreadImage(node.image)}
                className={cn(
                  "rounded-full border px-2.5 py-0.5 font-medium transition-colors",
                  node.isCurrent
                    ? "border-(--accent) bg-(--soft) font-semibold text-(--accent)"
                    : "border-(--line) bg-(--raised) text-(--muted) hover:text-(--text)"
                )}
              >
                {label}
              </button>
            </React.Fragment>
          );
        })}

        {lineage.childBranches.length > 0 && (
          <div className="ml-2 flex flex-wrap items-center gap-1 border-l border-(--line) pl-2">
            <GitBranch aria-hidden="true" className="h-3.5 w-3.5 text-(--muted)" />
            {lineage.childBranches.map((child, bIdx) => (
              <button
                key={child.id}
                type="button"
                onClick={() => onSelectThreadImage(child)}
                className="rounded-full border border-(--line) bg-(--raised) px-2 py-0.5 text-xs font-medium text-(--muted) hover:border-(--accent) hover:text-(--text)"
              >
                {t("studioThreadBranch").replace("{index}", String(bIdx + 1))}
              </button>
            ))}
          </div>
        )}
      </div>

      {isEditMode && (
        <button
          type="button"
          aria-pressed={continueEditTurn}
          onClick={onToggleContinueEditTurn}
          className={cn(
            "shrink-0 rounded-full border px-2.5 py-0.5 font-medium transition-colors",
            continueEditTurn
              ? "border-(--accent) bg-(--accent) text-(--on-accent)"
              : "border-(--line) bg-(--raised) text-(--muted) hover:text-(--text)"
          )}
        >
          {t("studioContinueTurn")}
        </button>
      )}
    </div>
  );
}
