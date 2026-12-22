// /app/features/novelcrafter/components/CodexEntryList.tsx
"use client";

import React from "react";
import { EyeOff, Pin, TrendingUp } from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { cn } from "@/lib/utils/cn";
import { computeCodexEntityMentions } from "@/lib/features/novelcrafter/characterMentions";
import type { CodexEntry } from "@/lib/features/novelcrafter/codexSchemas";
import type { NovelcrafterChapter } from "@/lib/features/novelcrafter/types";
import { getCodexCategoryMeta } from "./codexCategoryMeta";

interface CodexEntryListProps {
  entries: readonly CodexEntry[];
  chapters: readonly NovelcrafterChapter[];
  selectedEntryId: string | null;
  onSelectEntry: (entryId: string) => void;
}

export default function CodexEntryList({
  entries,
  chapters,
  selectedEntryId,
  onSelectEntry,
}: CodexEntryListProps) {
  const { t } = useLanguage();

  if (entries.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-(--line) bg-(--surface)/40 p-6 text-center text-xs text-(--muted)">
        {t("novelcrafterCodexEmptyState")}
      </div>
    );
  }

  return (
    <ul className="space-y-2 list-none" role="list">
      {entries.map((entry) => {
        const meta = getCodexCategoryMeta(entry.category);
        const CategoryIcon = meta.Icon;
        const active = entry.id === selectedEntryId;
        const mentions = chapters.length > 0 ? computeCodexEntityMentions(entry, chapters) : null;
        const progCount = entry.progressions?.length ?? 0;

        return (
          <li key={entry.id}>
            <button
              type="button"
              data-testid={`codex-card-${entry.id}`}
              onClick={() => onSelectEntry(entry.id)}
              aria-current={active ? "true" : undefined}
              className={cn(
                "w-full text-left rounded-xl border p-3 transition-[background-color,border-color] min-h-11 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none space-y-1.5",
                active
                  ? "bg-(--soft) border-(--accent)"
                  : "bg-(--surface) border-(--line) hover:border-(--muted)"
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1 flex items-center gap-2">
                  <span
                    className={cn(
                      "inline-flex items-center justify-center w-6 h-6 rounded-lg border shrink-0",
                      meta.badgeClass
                    )}
                  >
                    <CategoryIcon className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                  <span className="text-sm font-semibold text-(--text) truncate">{entry.name}</span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {entry.alwaysInclude && (
                    <span
                      title={t("novelcrafterCodexAlwaysInclude")}
                      className="inline-flex items-center text-(--accent)"
                    >
                      <Pin className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                  )}
                  {entry.visibleToAI === false && (
                    <span
                      title={t("novelcrafterHiddenFromAI")}
                      className="inline-flex items-center text-(--muted)"
                    >
                      <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-(--muted) font-medium">{t(meta.labelKey)}</span>
                {entry.role && (
                  <span className="text-(--muted) truncate max-w-[140px]">· {entry.role}</span>
                )}
                {progCount > 0 && (
                  <span className="inline-flex items-center gap-0.5 text-(--accent) tabular-nums">
                    <TrendingUp className="w-3 h-3" aria-hidden="true" />
                    <span>{progCount}</span>
                  </span>
                )}
                {mentions && mentions.items.length > 0 && (
                  <span className="text-(--muted) tabular-nums">
                    {`· ${t("novelcrafterCodexMentionsCount").replace(
                      "{count}",
                      String(mentions.items.length)
                    )}`}
                  </span>
                )}
              </div>

              {(entry.summary || entry.description) && (
                <p className="text-xs text-(--muted) line-clamp-1">
                  {entry.summary || entry.description}
                </p>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
