// /app/features/novelcrafter/components/PromptSourceTooltip.tsx
"use client";

import React, { useEffect, useMemo, useState } from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { BookOpen, FileText, GitBranch, Sparkles } from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type { NovelcrafterPromptActionKey } from "@/lib/features/novelcrafter/promptActions";
import {
  resolvePromptSourceSummary,
  type PromptFixedInputKind,
} from "@/lib/features/novelcrafter/promptSourceSummary";
import { usePromptStudioStore } from "@/lib/features/novelcrafter/promptStudioStore";
import type {
  NovelcrafterActionMode,
  NovelcrafterBibleTarget,
} from "@/lib/features/novelcrafter/types";
import type { TranslationKey } from "@/lib/utils/translations";
import { cn } from "@/lib/utils/cn";
import { CONTEXT_NODE_LABELS, PROMPT_ACTION_LABELS } from "./prompt-studio/promptStudioLabels";
import {
  NovelcrafterActionTooltip,
  NovelcrafterTooltipProvider,
  useHasNovelcrafterTooltipProvider,
} from "./NovelcrafterActionTooltip";

const FIXED_INPUT_LABELS: Record<PromptFixedInputKind, TranslationKey> = {
  braindump: "novelcrafterTooltipFixedBraindump",
  selected_text: "novelcrafterTooltipFixedSelectedText",
  current_section: "novelcrafterTooltipFixedCurrentSection",
  guided_notes: "novelcrafterTooltipFixedKeyDetails",
};

export interface PromptSourceTooltipProps {
  actionKey: NovelcrafterPromptActionKey;
  actionMode?: NovelcrafterActionMode;
  bibleTarget?: NovelcrafterBibleTarget;
  fallbackTooltip?: string;
  children: React.ReactElement;
  side?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
  disabled?: boolean;
}

function PromptSourceTooltipActive({
  actionKey,
  actionMode,
  bibleTarget,
  children,
  side = "top",
  align = "center",
  disabled = false,
}: Omit<PromptSourceTooltipProps, "fallbackTooltip">) {
  const { t } = useLanguage();
  const settings = usePromptStudioStore((s) => s.settings);
  const [open, setOpen] = useState(false);
  const hasProvider = useHasNovelcrafterTooltipProvider();

  useEffect(() => {
    if (disabled) {
      setOpen(false);
    }
  }, [disabled]);

  const effectiveOpen = disabled ? false : open;

  const summary = useMemo(
    () => resolvePromptSourceSummary(actionKey, settings, { actionMode, bibleTarget }),
    [actionKey, settings, actionMode, bibleTarget]
  );

  const actionLabelKey = PROMPT_ACTION_LABELS[summary.actionKey];

  const tree = (
    <TooltipPrimitive.Root
      open={effectiveOpen}
      onOpenChange={(next) => setOpen(disabled ? false : next)}
    >
      <TooltipPrimitive.Trigger
        asChild
        onMouseEnter={() => {
          if (!disabled) {
            setOpen(true);
          }
        }}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => {
          if (!disabled) {
            setOpen(true);
          }
        }}
        onBlur={() => setOpen(false)}
      >
        {children}
      </TooltipPrimitive.Trigger>
      {!disabled && effectiveOpen && (
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            side={side}
            align={align}
            sideOffset={6}
            collisionPadding={12}
            className="z-(--z-popover) w-[min(320px,calc(100vw-1.5rem))] rounded-xl border border-(--line) bg-(--surface) p-3 text-(--text) shadow-xl pointer-events-none select-none space-y-2.5 animate-in fade-in-0 zoom-in-95"
          >
            <div className="flex items-start justify-between gap-2 border-b border-(--line) pb-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-(--text)">
                  <Sparkles className="w-3.5 h-3.5 text-(--accent) shrink-0" />
                  <span className="truncate">{t(actionLabelKey)}</span>
                </div>
                <p className="text-xs text-(--muted) mt-0.5">
                  {t("novelcrafterTooltipSourcesTitle")}
                </p>
              </div>
              <div className="flex flex-col items-end gap-1 shrink-0">
                <span
                  className={cn(
                    "px-2 py-0.5 rounded-full text-xs font-semibold border",
                    summary.isCustomized
                      ? "bg-(--accent)/15 border-(--accent)/40 text-(--accent)"
                      : "bg-(--raised) border-(--line) text-(--muted)"
                  )}
                >
                  {summary.isCustomized
                    ? t("novelcrafterPromptStudioCustomizedBadge")
                    : t("novelcrafterPromptStudioDefaultBadge")}
                </span>
                {summary.hasCustomDirective && (
                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-(--accent)/10 text-(--accent)">
                    {t("novelcrafterTooltipCustomDirectiveBadge")}
                  </span>
                )}
              </div>
            </div>

            {summary.fixedInputs.length > 0 && (
              <div className="space-y-1">
                <div className="flex items-center gap-1 text-xs font-semibold text-(--muted)">
                  <GitBranch className="w-3 h-3 text-(--accent) shrink-0" />
                  <span>{t("novelcrafterTooltipFixedInputs")}</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {summary.fixedInputs.map((input) => (
                    <span
                      key={input}
                      className="px-2 py-0.5 rounded-md border border-(--accent)/40 bg-(--accent)/15 text-xs font-medium text-(--accent)"
                    >
                      {t(FIXED_INPUT_LABELS[input])}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {summary.storyBibleNodes.length > 0 && (
              <div className="space-y-1">
                <div className="flex items-center gap-1 text-xs font-semibold text-(--muted)">
                  <BookOpen className="w-3 h-3 text-(--accent) shrink-0" />
                  <span>{t("novelcrafterTooltipStoryBible")}</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {summary.storyBibleNodes.map((node) => (
                    <span
                      key={node}
                      className="px-2 py-0.5 rounded-md border border-(--line) bg-(--raised) text-xs font-medium text-(--text)"
                    >
                      {t(CONTEXT_NODE_LABELS[node])}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {summary.chapterContextNodes.length > 0 && (
              <div className="space-y-1">
                <div className="flex items-center gap-1 text-xs font-semibold text-(--muted)">
                  <FileText className="w-3 h-3 text-(--accent) shrink-0" />
                  <span>{t("novelcrafterTooltipChapterContext")}</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {summary.chapterContextNodes.map((node) => (
                    <span
                      key={node}
                      className="px-2 py-0.5 rounded-md border border-(--line) bg-(--raised) text-xs font-medium text-(--text)"
                    >
                      {t(CONTEXT_NODE_LABELS[node])}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-1 border-t border-(--line) flex items-center justify-between text-xs text-(--muted)">
              <span>{t("novelcrafterTooltipPromptStudioHint")}</span>
            </div>
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      )}
    </TooltipPrimitive.Root>
  );

  return hasProvider ? tree : <NovelcrafterTooltipProvider>{tree}</NovelcrafterTooltipProvider>;
}

export function PromptSourceTooltip({
  actionKey,
  actionMode,
  bibleTarget,
  fallbackTooltip,
  children,
  side = "top",
  align = "center",
  disabled = false,
}: PromptSourceTooltipProps) {
  const showPromptInspector = usePromptStudioStore((s) => s.settings.showPromptInspector);

  if (!showPromptInspector) {
    const trimmed = fallbackTooltip?.trim();
    if (!trimmed) {
      return children;
    }
    return (
      <NovelcrafterActionTooltip content={trimmed} side={side} align={align} disabled={disabled}>
        {children}
      </NovelcrafterActionTooltip>
    );
  }

  return (
    <PromptSourceTooltipActive
      actionKey={actionKey}
      actionMode={actionMode}
      bibleTarget={bibleTarget}
      side={side}
      align={align}
      disabled={disabled}
    >
      {children}
    </PromptSourceTooltipActive>
  );
}

export default PromptSourceTooltip;
