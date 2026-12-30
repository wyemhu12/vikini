// /app/features/novelcrafter/components/NovelcrafterHelpButton.tsx
"use client";

import React, { useEffect, useId, useMemo, useState } from "react";
import { HelpCircle, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  getNovelcrafterHelpTopic,
  type HelpPromptContext,
  type NovelcrafterHelpTopic,
  type NovelcrafterHelpTopicId,
} from "@/lib/features/novelcrafter/helpTopics";
import {
  resolvePromptSourceSummary,
  type PromptFixedInputKind,
} from "@/lib/features/novelcrafter/promptSourceSummary";
import { usePromptStudioStore } from "@/lib/features/novelcrafter/promptStudioStore";
import { cn } from "@/lib/utils/cn";
import type { TranslationKey } from "@/lib/utils/translations";
import { useLanguage } from "../../chat/hooks/useLanguage";
import {
  CONTEXT_NODE_SHORT_LABELS,
  PROMPT_ACTION_LABELS,
} from "./prompt-studio/promptStudioLabels";

const FIXED_INPUT_SHORT_LABELS: Record<PromptFixedInputKind, TranslationKey> = {
  braindump: "ncHelpFixedShortBraindump",
  selected_text: "ncHelpFixedShortSelectedText",
  current_section: "ncHelpFixedShortCurrentSection",
  guided_notes: "ncHelpFixedShortKeyDetails",
  cross_chapter_summaries: "ncHelpFixedShortCrossChapterSummaries",
};

export interface NovelcrafterHelpButtonProps {
  topicId: NovelcrafterHelpTopicId;
  promptContext?: HelpPromptContext;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  size?: "sm" | "md";
  preserveFocus?: boolean;
  className?: string;
}

export interface NovelcrafterInlineHelpRowProps {
  topicId: NovelcrafterHelpTopicId;
  promptContext?: HelpPromptContext;
  label?: React.ReactNode;
  size?: "sm" | "md";
  preserveFocus?: boolean;
  className?: string;
}

interface HelpTriggerIconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  topicId: NovelcrafterHelpTopicId;
  titleText: string;
  isOpen: boolean;
  size: "sm" | "md";
  preserveFocus?: boolean;
}

const HelpTriggerIconButton = React.forwardRef<HTMLButtonElement, HelpTriggerIconButtonProps>(
  function HelpTriggerIconButton(
    {
      topicId,
      titleText,
      isOpen,
      size,
      preserveFocus = false,
      className,
      onClick,
      onPointerDown,
      onMouseDown,
      onKeyDown,
      ...rest
    },
    ref
  ) {
    const { t } = useLanguage();
    return (
      <button
        ref={ref}
        type="button"
        aria-label={t("novelcrafterHelpButtonAria").replace("{feature}", titleText)}
        data-testid={`nc-help-btn-${topicId}`}
        onPointerDown={(e) => {
          e.stopPropagation();
          onPointerDown?.(e);
        }}
        onMouseDown={(e) => {
          if (preserveFocus) e.preventDefault();
          onMouseDown?.(e);
        }}
        onClick={(e) => {
          e.stopPropagation();
          onClick?.(e);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") e.stopPropagation();
          onKeyDown?.(e);
        }}
        className={cn(
          "inline-flex items-center justify-center rounded-full shrink-0 transition-[background-color,color,scale] duration-150 ease-out active:scale-[0.95] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
          size === "md" ? "h-6 w-6" : "h-5 w-5",
          isOpen
            ? "text-(--accent) bg-(--soft)"
            : "text-(--muted) hover:text-(--accent) hover:bg-(--raised)",
          className
        )}
        {...rest}
      >
        <HelpCircle aria-hidden="true" className={size === "md" ? "h-4 w-4" : "h-3.5 w-3.5"} />
      </button>
    );
  }
);

function HelpLiveContextBlock({ promptContext }: { promptContext: HelpPromptContext }) {
  const { t } = useLanguage();
  const settings = usePromptStudioStore((s) => s.settings);

  const summary = useMemo(
    () =>
      resolvePromptSourceSummary(promptContext.actionKey, settings, {
        actionMode: promptContext.actionMode,
        bibleTarget: promptContext.bibleTarget,
      }),
    [promptContext.actionKey, promptContext.actionMode, promptContext.bibleTarget, settings]
  );

  const chips = useMemo(() => {
    const seen = new Set<string>();
    const list: { key: string; label: string }[] = [];
    const push = (key: string, label: string) => {
      if (!seen.has(key)) {
        seen.add(key);
        list.push({ key, label });
      }
    };
    for (const input of summary.fixedInputs) {
      push(`fixed:${input}`, t(FIXED_INPUT_SHORT_LABELS[input]));
    }
    for (const node of summary.storyBibleNodes) {
      push(`node:${node}`, t(CONTEXT_NODE_SHORT_LABELS[node]));
    }
    for (const node of summary.chapterContextNodes) {
      push(`node:${node}`, t(CONTEXT_NODE_SHORT_LABELS[node]));
    }
    return list;
  }, [summary.chapterContextNodes, summary.fixedInputs, summary.storyBibleNodes, t]);

  return (
    <div data-testid="nc-help-live-context" className="pt-2 border-t border-(--line) space-y-1.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-xs font-semibold text-(--text)">{t("ncHelpLiveContextHeading")}</span>
        <div className="flex items-center gap-1 flex-wrap">
          <span
            className={cn(
              "px-2 py-0.5 rounded-full text-xs font-medium border",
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

      <p className="text-xs text-(--muted)">{t(PROMPT_ACTION_LABELS[summary.actionKey])}</p>

      {chips.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {chips.map((chip) => (
            <span
              key={chip.key}
              className="px-2 py-0.5 rounded-md border border-(--line) bg-(--raised) text-xs text-(--text)"
            >
              {chip.label}
            </span>
          ))}
        </div>
      ) : (
        <p data-testid="nc-help-live-context-empty" className="text-xs text-(--muted)">
          {t("ncHelpLiveContextEmpty")}
        </p>
      )}
    </div>
  );
}

function HelpTopicBody({
  topic,
  promptContext,
  onClose,
  compact = false,
}: {
  topic: NovelcrafterHelpTopic;
  promptContext?: HelpPromptContext;
  onClose?: () => void;
  compact?: boolean;
}) {
  const { t } = useLanguage();
  const titleText = t(topic.titleKey);
  const effectivePromptContext = promptContext ?? topic.defaultPromptContext;

  return (
    <div className={compact ? "space-y-1.5" : "space-y-2"}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-semibold text-(--text) leading-snug">{titleText}</p>
          {topic.shortcut && (
            <kbd className="inline-block rounded border border-(--line) bg-(--raised) px-1.5 py-0.5 font-mono text-xs text-(--muted)">
              {topic.shortcut}
            </kbd>
          )}
        </div>
        {onClose && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            aria-label={t("novelcrafterHelpCloseAria")}
            className="h-5 w-5 inline-flex items-center justify-center rounded text-(--muted) hover:text-(--text) hover:bg-(--raised) shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
          >
            <X aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      <p className="text-xs text-(--text)/90 leading-relaxed">{t(topic.summaryKey)}</p>
      <p className="text-xs text-(--muted) leading-relaxed">
        <span className="font-semibold text-(--text)">{t("novelcrafterHelpHowToLabel")}: </span>
        {t(topic.howToUseKey)}
      </p>
      {effectivePromptContext && <HelpLiveContextBlock promptContext={effectivePromptContext} />}
    </div>
  );
}

/** Circular `?` contextual help trigger backed by non-modal Radix Popover. */
export function NovelcrafterHelpButton({
  topicId,
  promptContext,
  side = "bottom",
  align = "start",
  size = "sm",
  preserveFocus = false,
  className,
}: NovelcrafterHelpButtonProps) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const topic = getNovelcrafterHelpTopic(topicId);

  return (
    <Popover open={open} onOpenChange={setOpen} modal={false}>
      <PopoverTrigger asChild>
        <HelpTriggerIconButton
          topicId={topicId}
          titleText={t(topic.titleKey)}
          isOpen={open}
          size={size}
          preserveFocus={preserveFocus}
          className={className}
        />
      </PopoverTrigger>
      <PopoverContent
        side={side}
        align={align}
        sideOffset={6}
        collisionPadding={12}
        avoidCollisions
        data-testid={`nc-help-popover-${topicId}`}
        onOpenAutoFocus={preserveFocus ? (e) => e.preventDefault() : undefined}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        className="w-[min(300px,calc(100vw-2rem))] p-3.5 space-y-2.5 bg-(--surface) border-(--line) text-(--text)"
      >
        <HelpTopicBody topic={topic} promptContext={promptContext} onClose={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}

/** Inline collapsible `?` help row for DropdownMenus, floating Popovers, and EditorSlashMenu (no nested Portal). */
export function NovelcrafterInlineHelpRow({
  topicId,
  promptContext,
  label,
  size = "sm",
  preserveFocus = false,
  className,
}: NovelcrafterInlineHelpRowProps) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const topic = getNovelcrafterHelpTopic(topicId);
  const titleText = t(topic.titleKey);

  useEffect(() => {
    if (!open) return;
    const onCaptureKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    };
    window.addEventListener("keydown", onCaptureKeyDown, { capture: true });
    return () => {
      window.removeEventListener("keydown", onCaptureKeyDown, { capture: true });
    };
  }, [open]);

  return (
    <div
      className={cn("min-w-0", className)}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between gap-2">
        {label !== undefined ? (
          <div className="min-w-0 flex-1">{label}</div>
        ) : (
          <span className="text-xs font-medium text-(--muted) truncate">{titleText}</span>
        )}
        <HelpTriggerIconButton
          topicId={topicId}
          titleText={titleText}
          isOpen={open}
          size={size}
          preserveFocus={preserveFocus}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((prev) => !prev)}
        />
      </div>

      {open && (
        <div
          id={panelId}
          data-testid={`nc-help-panel-${topicId}`}
          className="mt-1.5 rounded-lg border border-(--line) bg-(--raised)/70 p-2.5 text-(--text)"
        >
          <HelpTopicBody
            topic={topic}
            promptContext={promptContext}
            onClose={() => setOpen(false)}
            compact
          />
        </div>
      )}
    </div>
  );
}
