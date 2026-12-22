// /app/features/novelcrafter/components/EditorSlashMenu.tsx
"use client";

import React, { useLayoutEffect, useRef } from "react";
import { Heading1, Heading2, Minus, Quote, Sparkles } from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import {
  filterSlashCommands,
  type SlashCommandId,
  type SlashMenuState,
} from "@/lib/features/novelcrafter/tiptapSlashPlugin";
import { cn } from "@/lib/utils/cn";
import { NovelcrafterInlineHelpRow } from "./NovelcrafterHelpButton";

export interface EditorSlashMenuProps {
  slashState: SlashMenuState;
  anchorCoords: { top: number; left: number } | null;
  selectedIndex: number;
  onSelectCommand: (cmd: SlashCommandId) => void;
  onHoverIndex: (index: number) => void;
}

const SLASH_ICONS: Record<SlashCommandId, React.ReactNode> = {
  beat: <Sparkles className="w-3.5 h-3.5 text-(--accent) shrink-0" />,
  h1: <Heading1 className="w-3.5 h-3.5 text-(--muted) shrink-0" />,
  h2: <Heading2 className="w-3.5 h-3.5 text-(--muted) shrink-0" />,
  quote: <Quote className="w-3.5 h-3.5 text-(--muted) shrink-0" />,
  break: <Minus className="w-3.5 h-3.5 text-(--muted) shrink-0" />,
};

export default function EditorSlashMenu({
  slashState,
  anchorCoords,
  selectedIndex,
  onSelectCommand,
  onHoverIndex,
}: EditorSlashMenuProps) {
  const { t } = useLanguage();
  const menuRef = useRef<HTMLDivElement | null>(null);
  const items = filterSlashCommands(slashState.query);

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el || !anchorCoords) return;
    const rect = el.getBoundingClientRect();
    const menuWidth = rect.width > 0 ? rect.width : 256;
    const menuHeight = rect.height > 0 ? rect.height : Math.min(360, window.innerHeight - 32);
    const maxLeft = Math.max(12, window.innerWidth - menuWidth - 12);
    const clampedLeft = Math.max(12, Math.min(anchorCoords.left, maxLeft));
    const maxTop = Math.max(12, window.innerHeight - menuHeight - 12);
    const clampedTop = Math.max(12, Math.min(anchorCoords.top, maxTop));
    el.style.setProperty("--nc-slash-top", `${clampedTop}px`);
    el.style.setProperty("--nc-slash-left", `${clampedLeft}px`);
  }, [anchorCoords, items.length]);

  if (!slashState.active || !anchorCoords || items.length === 0) {
    return null;
  }

  return (
    <div
      ref={menuRef}
      data-testid="editor-slash-menu"
      onMouseDown={(e) => e.preventDefault()}
      className="fixed top-(--nc-slash-top) left-(--nc-slash-left) z-(--z-popover) w-64 max-h-[min(360px,calc(100dvh-2rem))] overflow-y-auto rounded-xl border border-(--line) bg-(--surface) p-1.5 shadow-lg"
    >
      <div className="px-2 pt-1 pb-1.5 mb-1 border-b border-(--line)">
        <NovelcrafterInlineHelpRow
          topicId="scene_beats_inline"
          preserveFocus
          label={
            <span className="text-xs font-medium text-(--muted)">
              {t("novelcrafterSlashMenuAria")}
            </span>
          }
        />
      </div>
      <div role="listbox" aria-label={t("novelcrafterSlashMenuAria")}>
        {items.map((item, idx) => {
          const isActive = idx === selectedIndex;
          return (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={isActive}
              data-testid={`slash-item-${item.id}`}
              onMouseEnter={() => onHoverIndex(idx)}
              onClick={() => onSelectCommand(item.id)}
              className={cn(
                "w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                isActive ? "bg-(--accent)/15 text-(--text)" : "hover:bg-(--raised) text-(--text)"
              )}
            >
              {SLASH_ICONS[item.id]}
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold truncate">{t(item.labelKey)}</span>
                  <span className="text-xs font-mono text-(--muted) shrink-0">{item.command}</span>
                </div>
                <p className="text-xs text-(--muted) truncate">{t(item.descriptionKey)}</p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
