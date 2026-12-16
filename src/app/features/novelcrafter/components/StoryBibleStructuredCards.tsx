// /app/features/novelcrafter/components/StoryBibleStructuredCards.tsx
"use client";

import React from "react";
import { ArrowUpRight, Plus, Trash2 } from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";
import { confirm } from "@/lib/store/confirmStore";
import { toast } from "@/lib/store/toastStore";
import {
  MAX_OUTLINE_ITEMS,
  type StoryBible,
  type StoryBibleOutlineItem,
} from "@/lib/features/novelcrafter/types";

const INPUT_CLS =
  "w-full h-8 rounded-lg border border-(--line) bg-(--surface) px-2.5 text-xs text-(--text) placeholder:text-(--faint) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none";

function createUid(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `id-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

interface OutlineItemsSectionProps {
  storyBible: StoryBible;
  onUpdateStoryBible: (patch: Partial<StoryBible>) => void;
  onSendToChapterScenes?: (beats: string) => void;
}

export function StoryBibleOutlineItemsList({
  storyBible,
  onUpdateStoryBible,
  onSendToChapterScenes,
}: OutlineItemsSectionProps) {
  const { t } = useLanguage();
  const items = storyBible.outlineItems ?? [];

  const handleAdd = (type: "act" | "chapter") => {
    if (items.length >= MAX_OUTLINE_ITEMS) {
      toast.error(t("limitReached"));
      return;
    }
    const next: StoryBibleOutlineItem = {
      id: createUid(),
      type,
      title: `${type === "act" ? t("novelcrafterOutlineActPrefix") : t("novelcrafterChapterPrefix")} ${items.length + 1}`,
      summary: "",
    };
    onUpdateStoryBible({ outlineItems: [...items, next] });
  };
  const handleUpdate = (id: string, patch: Partial<Omit<StoryBibleOutlineItem, "id">>) => {
    onUpdateStoryBible({ outlineItems: items.map((i) => (i.id === id ? { ...i, ...patch } : i)) });
  };
  const handleDelete = async (id: string) => {
    const confirmed = await confirm({
      title: t("novelcrafterDeleteOutlineConfirmTitle"),
      description: t("novelcrafterDeleteOutlineConfirmDesc"),
      variant: "danger",
    });
    if (!confirmed) return;
    onUpdateStoryBible({ outlineItems: items.filter((i) => i.id !== id) });
  };

  return (
    <div className="space-y-2.5 pt-2 border-t border-(--line)">
      <div className="flex items-center gap-2 flex-wrap">
        <NovelcrafterActionTooltip content={t("ncTipBibleAddAct")} side="bottom">
          <button
            type="button"
            onClick={() => handleAdd("act")}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-(--line) bg-(--raised) hover:border-(--muted) text-xs font-semibold text-(--accent) transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t("novelcrafterAddOutlineActBtn")}</span>
          </button>
        </NovelcrafterActionTooltip>
        <NovelcrafterActionTooltip content={t("ncTipBibleAddOutlineItem")} side="bottom">
          <button
            type="button"
            onClick={() => handleAdd("chapter")}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-(--line) bg-(--surface) hover:bg-(--raised) text-xs font-medium text-(--text) transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
          >
            <Plus className="w-3.5 h-3.5 text-(--accent)" />
            <span>{t("novelcrafterAddOutlineChapterBtn")}</span>
          </button>
        </NovelcrafterActionTooltip>
      </div>

      {items.length > 0 && (
        <div className="space-y-2">
          {items.map((item) => (
            <div
              key={item.id}
              data-testid={`outline-item-${item.id}`}
              className="rounded-xl border border-(--line) bg-(--raised)/60 p-3 space-y-2"
            >
              <div className="flex items-center gap-1.5">
                <span className="px-2 py-0.5 rounded bg-(--surface) border border-(--line) text-xs font-bold text-(--accent) shrink-0">
                  {item.type === "act"
                    ? t("novelcrafterOutlineActPrefix")
                    : t("novelcrafterChapterPrefix")}
                </span>
                <input
                  type="text"
                  value={item.title}
                  onChange={(e) => handleUpdate(item.id, { title: e.target.value })}
                  placeholder={t("novelcrafterOutlineTitlePlaceholder")}
                  aria-label={t("novelcrafterOutlineTitlePlaceholder")}
                  className={`${INPUT_CLS} font-semibold`}
                />
                <NovelcrafterActionTooltip content={t("ncTipBibleSendToScenes")} side="top">
                  <button
                    type="button"
                    disabled={!item.summary.trim()}
                    onClick={() => onSendToChapterScenes?.(item.summary)}
                    aria-label={t("novelcrafterSendToChapterScenesBtn")}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-(--soft) text-(--accent) hover:brightness-105 text-xs font-semibold shrink-0 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">
                      {t("novelcrafterSendToChapterScenesBtn")}
                    </span>
                  </button>
                </NovelcrafterActionTooltip>
                <NovelcrafterActionTooltip content={t("ncTipBibleDeleteOutlineItem")} side="top">
                  <button
                    type="button"
                    onClick={() => void handleDelete(item.id)}
                    aria-label={t("delete")}
                    className="p-1.5 rounded-lg text-(--muted) hover:text-(--danger) hover:bg-(--danger)/10 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </NovelcrafterActionTooltip>
              </div>
              <textarea
                rows={2}
                value={item.summary}
                onChange={(e) => handleUpdate(item.id, { summary: e.target.value })}
                placeholder={t("novelcrafterOutlineSummaryPlaceholder")}
                aria-label={t("novelcrafterOutlineSummaryPlaceholder")}
                className="w-full rounded-lg border border-(--line) bg-(--surface) px-2.5 py-1.5 text-xs text-(--text) placeholder:text-(--faint) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none resize-y"
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
