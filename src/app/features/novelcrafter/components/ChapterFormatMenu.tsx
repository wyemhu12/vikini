// /app/features/novelcrafter/components/ChapterFormatMenu.tsx
"use client";

import React from "react";
import {
  Bold,
  ChevronDown,
  Heading1,
  Heading2,
  Italic,
  List,
  ListOrdered,
  Minus,
  Quote,
  Sparkles,
  Strikethrough,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type { ManuscriptFormat } from "@/lib/features/novelcrafter/tiptapMarkdown";
import { cn } from "@/lib/utils/cn";
import type { ActiveManuscriptFormats } from "../hooks/useTiptapManuscriptEditor";
import { NovelcrafterInlineHelpRow } from "./NovelcrafterHelpButton";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";

export interface ChapterFormatMenuProps {
  activeFormats: ActiveManuscriptFormats;
  onApplyFormat: (fmt: ManuscriptFormat) => void;
  onInsertBeat?: () => void;
  disabled?: boolean;
  compact?: boolean;
}

export default function ChapterFormatMenu({
  activeFormats,
  onApplyFormat,
  onInsertBeat,
  disabled = false,
  compact = false,
}: ChapterFormatMenuProps) {
  const { t } = useLanguage();

  const itemCls = (active: boolean) =>
    cn(
      "gap-2 text-xs",
      active ? "bg-(--accent)/15 text-(--accent) font-semibold" : "text-(--text)"
    );

  return (
    <DropdownMenu>
      <NovelcrafterActionTooltip content={t("ncTipFormatMenu")} side="bottom">
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            data-testid="chapter-format-menu-trigger"
            aria-label={t("novelcrafterFormatMenuBtn")}
            className={cn(
              "touch-target-44 inline-flex items-center gap-1 rounded-lg border border-(--line) bg-(--raised) hover:bg-(--raised-hover) px-2.5 py-1.5 text-xs font-medium text-(--text) transition-[background-color,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) shrink-0"
            )}
          >
            <span className="font-serif font-semibold">Aa</span>
            <span className={compact ? "sr-only sm:not-sr-only" : undefined}>
              {t("novelcrafterFormatMenuBtn")}
            </span>
            <ChevronDown className="w-3 h-3 text-(--muted)" />
          </button>
        </DropdownMenuTrigger>
      </NovelcrafterActionTooltip>
      <DropdownMenuContent align="start" className="w-56">
        <NovelcrafterInlineHelpRow
          topicId="format_menu"
          className="px-2 py-1.5 border-b border-(--line) mb-1"
        />
        <DropdownMenuItem
          onSelect={() => onApplyFormat("h1")}
          className={itemCls(activeFormats.h1)}
        >
          <Heading1 className="w-3.5 h-3.5" />
          <span>{t("novelcrafterFormatH1")}</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => onApplyFormat("h2")}
          className={itemCls(activeFormats.h2)}
        >
          <Heading2 className="w-3.5 h-3.5" />
          <span>{t("novelcrafterFormatH2")}</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => onApplyFormat("bold")}
          className={itemCls(activeFormats.bold)}
        >
          <Bold className="w-3.5 h-3.5" />
          <span>{t("novelcrafterFormatBold")}</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => onApplyFormat("italic")}
          className={itemCls(activeFormats.italic)}
        >
          <Italic className="w-3.5 h-3.5" />
          <span>{t("novelcrafterFormatItalic")}</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => onApplyFormat("strike")}
          className={itemCls(activeFormats.strike)}
        >
          <Strikethrough className="w-3.5 h-3.5" />
          <span>{t("novelcrafterFormatStrike")}</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => onApplyFormat("blockquote")}
          className={itemCls(activeFormats.blockquote)}
        >
          <Quote className="w-3.5 h-3.5" />
          <span>{t("novelcrafterFormatQuote")}</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => onApplyFormat("ul")}
          className={itemCls(activeFormats.ul)}
        >
          <List className="w-3.5 h-3.5" />
          <span>{t("novelcrafterFormatBulletList")}</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => onApplyFormat("ol")}
          className={itemCls(activeFormats.ol)}
        >
          <ListOrdered className="w-3.5 h-3.5" />
          <span>{t("novelcrafterFormatNumberedList")}</span>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onApplyFormat("hr")} className="gap-2 text-xs">
          <Minus className="w-3.5 h-3.5" />
          <span>{t("novelcrafterFormatSceneBreak")}</span>
        </DropdownMenuItem>
        {onInsertBeat && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={onInsertBeat}
              className="gap-2 text-xs text-(--accent) font-medium"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t("novelcrafterFormatInsertBeat")}</span>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
