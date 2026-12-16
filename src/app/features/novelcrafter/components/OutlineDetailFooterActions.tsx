// /app/features/novelcrafter/components/OutlineDetailFooterActions.tsx
"use client";

import React from "react";
import { Square } from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type { NovelcrafterChapter } from "@/lib/features/novelcrafter/types";
import type { TriggerNovelcrafterStreamParams } from "../hooks/useNovelcrafterStream";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";
import PromptSourceTooltip from "./PromptSourceTooltip";

export interface OutlineDetailFooterActionsProps {
  chapter: NovelcrafterChapter;
  isStreaming: boolean;
  aiDisabled: boolean;
  onStopStream: () => void;
  onOpenChapter: (id: string) => void;
  onTriggerStream: (params: TriggerNovelcrafterStreamParams) => Promise<void> | void;
}

export default function OutlineDetailFooterActions({
  chapter,
  isStreaming,
  aiDisabled,
  onStopStream,
  onOpenChapter,
  onTriggerStream,
}: OutlineDetailFooterActionsProps) {
  const { t } = useLanguage();
  const hasContent = Boolean(chapter.content.trim());

  return (
    <div className="shrink-0 border-t border-(--line) px-5 pt-3.5 pb-4 flex flex-col gap-2">
      {isStreaming ? (
        <NovelcrafterActionTooltip content={t("ncTipStopStream")} side="top">
          <button
            type="button"
            onClick={onStopStream}
            className="h-11 rounded-xl bg-(--accent) text-(--on-accent) text-sm font-semibold inline-flex items-center justify-center gap-2 transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
          >
            <Square aria-hidden="true" className="h-3.5 w-3.5 fill-current" />
            <span>{t("stopBtn")}</span>
          </button>
        </NovelcrafterActionTooltip>
      ) : (
        <PromptSourceTooltip
          actionKey="bible:draft"
          actionMode={hasContent ? "rewrite" : "generate"}
          bibleTarget="draft"
          fallbackTooltip={t("ncTipDraftChapter")}
          disabled={aiDisabled}
          side="top"
        >
          <button
            type="button"
            disabled={aiDisabled}
            onClick={() => {
              if (aiDisabled) {
                return;
              }
              void onTriggerStream({
                feature: "bible",
                bibleTarget: "draft",
                actionMode: hasContent ? "rewrite" : "generate",
                subLabel: t("novelcrafterDraftChapterBtn"),
              });
              onOpenChapter(chapter.id);
            }}
            className="h-11 rounded-xl bg-(--accent) text-(--on-accent) text-sm font-semibold disabled:opacity-50 transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
          >
            {t("novelcrafterDraftChapterBtn")}
          </button>
        </PromptSourceTooltip>
      )}

      <NovelcrafterActionTooltip content={t("ncTipOutlineOpenWrite")} side="top">
        <button
          type="button"
          onClick={() => onOpenChapter(chapter.id)}
          className="h-9 rounded-xl border border-(--line) bg-transparent text-xs font-medium text-(--text) hover:bg-(--raised) transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
        >
          {t("novelcrafterOutlineOpenInWriteBtn")}
        </button>
      </NovelcrafterActionTooltip>

      <p className="text-center text-xs text-(--faint)">{t("novelcrafterOutlineDraftHint")}</p>
    </div>
  );
}
