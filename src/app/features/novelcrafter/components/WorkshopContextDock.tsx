// /app/features/novelcrafter/components/WorkshopContextDock.tsx
"use client";

import React, { useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, SendHorizontal, Sparkles, Square } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import {
  MAX_WORKSHOP_SELECTED_CODEX,
  type CodexEntry,
} from "@/lib/features/novelcrafter/codexSchemas";
import type { WorkshopContextSelection } from "@/lib/features/novelcrafter/workshopChatPrompt";
import {
  applyAtMentionSelection,
  findActiveAtMention,
  type ActiveAtMention,
} from "@/lib/features/novelcrafter/workshopHelpers";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";

export interface WorkshopContextDockProps {
  draft: string;
  onDraftChange: (next: string) => void;
  contextSel: WorkshopContextSelection;
  onChangeContextSel: React.Dispatch<React.SetStateAction<WorkshopContextSelection>>;
  codexEntries: readonly CodexEntry[];
  autoMatchedCodexCount: number;
  isOneShotUi: boolean;
  hasMessages: boolean;
  disabled: boolean;
  isStreaming: boolean;
  onSubmit: () => void;
  onStopStream: () => void;
}

export function WorkshopContextDock({
  draft,
  onDraftChange,
  contextSel,
  onChangeContextSel,
  codexEntries,
  autoMatchedCodexCount,
  isOneShotUi,
  hasMessages,
  disabled,
  isStreaming,
  onSubmit,
  onStopStream,
}: WorkshopContextDockProps) {
  const { t } = useLanguage();
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [codexPickerOpen, setCodexPickerOpen] = useState(false);
  const [chipsCollapsed, setChipsCollapsed] = useState(false);
  const [mentionState, setMentionState] = useState<ActiveAtMention | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);

  const visibleCodexEntries = useMemo(
    () => codexEntries.filter((e) => e.visibleToAI !== false),
    [codexEntries]
  );

  const mentionMatches = useMemo(() => {
    if (!mentionState) return [];
    const q = mentionState.query.trim().toLowerCase();
    return visibleCodexEntries
      .filter((entry) => {
        if (!q) return true;
        if (entry.name.toLowerCase().includes(q)) return true;
        return entry.aliases?.some((a) => a.toLowerCase().includes(q)) ?? false;
      })
      .slice(0, 6);
  }, [mentionState, visibleCodexEntries]);

  const toggleChip = (
    key:
      | "includeCurrentChapter"
      | "includePreviousSummaries"
      | "includeFullOutline"
      | "includeStoryStyle"
      | "autoMatchCodex"
  ) => {
    onChangeContextSel((prev) => ({
      ...prev,
      [key]:
        key === "includeStoryStyle" || key === "autoMatchCodex" ? prev[key] === false : !prev[key],
    }));
  };

  const toggleCodexId = (id: string) => {
    onChangeContextSel((prev) => {
      const exists = prev.selectedCodexIds.includes(id);
      if (exists) {
        return { ...prev, selectedCodexIds: prev.selectedCodexIds.filter((item) => item !== id) };
      }
      if (prev.selectedCodexIds.length >= MAX_WORKSHOP_SELECTED_CODEX) return prev;
      return { ...prev, selectedCodexIds: [...prev.selectedCodexIds, id] };
    });
  };

  const syncTextareaHeight = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  };

  const handleSelectMention = (entry: CodexEntry) => {
    if (!mentionState) return;
    const { nextText, nextCursorPos } = applyAtMentionSelection(draft, mentionState, entry.name);
    onDraftChange(nextText);
    setMentionState(null);
    setMentionIndex(0);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextCursorPos, nextCursorPos);
        syncTextareaHeight(el);
      }
    });
  };

  const styleActive = contextSel.includeStoryStyle !== false;
  const autoCodexActive = contextSel.autoMatchCodex !== false;

  const summaryParts: string[] = [];
  if (contextSel.includeCurrentChapter) summaryParts.push(t("novelcrafterWorkshopChipChapter"));
  if (styleActive) summaryParts.push(t("ncWorkshopChipStyle"));
  const totalCodexCount =
    contextSel.selectedCodexIds.length + (autoCodexActive ? autoMatchedCodexCount : 0);
  if (totalCodexCount > 0) summaryParts.push(`${totalCodexCount} Codex`);
  if (!isOneShotUi && contextSel.includePreviousSummaries) {
    summaryParts.push(t("novelcrafterWorkshopChipSummaries"));
  }
  if (!isOneShotUi && contextSel.includeFullOutline) {
    summaryParts.push(t("novelcrafterWorkshopChipOutline"));
  }

  return (
    <div className="p-2.5 border-t border-(--line) bg-(--surface) space-y-2 shrink-0 relative">
      {/* Floating @mention popover */}
      {mentionState && visibleCodexEntries.length > 0 && (
        <div
          role="listbox"
          aria-label={t("novelcrafterWorkshopMentionAria")}
          data-testid="workshop-mention-popover"
          className="absolute left-2.5 right-2.5 bottom-full mb-1.5 z-30 rounded-xl border border-(--line) bg-(--raised) shadow-lg overflow-hidden"
        >
          {mentionMatches.length === 0 ? (
            <div className="px-3 py-2 text-xs text-(--muted)">{t("ncWorkshopMentionEmpty")}</div>
          ) : (
            <div className="max-h-48 overflow-y-auto py-1">
              {mentionMatches.map((entry, idx) => (
                <button
                  key={entry.id}
                  type="button"
                  role="option"
                  aria-selected={idx === mentionIndex}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelectMention(entry);
                  }}
                  className={cn(
                    "w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left text-xs transition-colors",
                    idx === mentionIndex
                      ? "bg-(--soft) text-(--text)"
                      : "text-(--muted) hover:bg-(--surface) hover:text-(--text)"
                  )}
                >
                  <span className="font-medium text-(--text) truncate">@{entry.name}</span>
                  <span className="text-xs text-(--muted) shrink-0 capitalize">
                    {entry.role || entry.category}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Context Chips Header / Collapsible Summary */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {chipsCollapsed ? (
              <button
                type="button"
                aria-expanded={!chipsCollapsed}
                onClick={() => setChipsCollapsed(false)}
                data-testid="workshop-context-toggle"
                className="inline-flex items-center gap-1 text-xs font-medium text-(--muted) hover:text-(--text) truncate"
              >
                <span className="truncate">
                  {t("ncWorkshopContextSummaryCollapsed").replace(
                    "{summary}",
                    summaryParts.length > 0 ? summaryParts.join(" · ") : "—"
                  )}
                </span>
                <ChevronDown className="w-3 h-3 shrink-0" />
              </button>
            ) : (
              <>
                <span className="text-xs font-medium text-(--muted)">
                  {t("novelcrafterWorkshopChipsLabel")}
                </span>
                <NovelcrafterHelpButton topicId="workshop_context" side="top" align="start" />
              </>
            )}
          </div>
          {hasMessages && !chipsCollapsed && (
            <button
              type="button"
              aria-expanded={!chipsCollapsed}
              aria-label={t("ncWorkshopContextToggleAria")}
              onClick={() => setChipsCollapsed(true)}
              data-testid="workshop-context-toggle"
              className="p-0.5 rounded text-(--muted) hover:text-(--text) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {!chipsCollapsed && (
          <div className="flex flex-wrap gap-1.5">
            <NovelcrafterActionTooltip content={t("ncTipWorkshopChipChapter")} side="top">
              <button
                type="button"
                aria-pressed={contextSel.includeCurrentChapter}
                onClick={() => toggleChip("includeCurrentChapter")}
                data-testid="workshop-chip-includeCurrentChapter"
                className={cn(
                  "rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
                  contextSel.includeCurrentChapter
                    ? "bg-(--accent)/15 border-(--accent)/45 text-(--accent)"
                    : "bg-(--raised) border-(--line) text-(--muted) hover:text-(--text)"
                )}
              >
                {t("novelcrafterWorkshopChipChapter")}
              </button>
            </NovelcrafterActionTooltip>

            <button
              type="button"
              aria-pressed={styleActive}
              onClick={() => toggleChip("includeStoryStyle")}
              data-testid="workshop-chip-includeStoryStyle"
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors inline-flex items-center gap-1",
                styleActive
                  ? "bg-(--accent)/15 border-(--accent)/45 text-(--accent)"
                  : "bg-(--raised) border-(--line) text-(--muted) hover:text-(--text)"
              )}
            >
              <Sparkles className="w-3 h-3 shrink-0" />
              <span>{t("ncWorkshopChipStyle")}</span>
            </button>

            {!isOneShotUi && (
              <>
                <NovelcrafterActionTooltip content={t("ncTipWorkshopChipSummaries")} side="top">
                  <button
                    type="button"
                    aria-pressed={contextSel.includePreviousSummaries}
                    onClick={() => toggleChip("includePreviousSummaries")}
                    data-testid="workshop-chip-includePreviousSummaries"
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
                      contextSel.includePreviousSummaries
                        ? "bg-(--accent)/15 border-(--accent)/45 text-(--accent)"
                        : "bg-(--raised) border-(--line) text-(--muted) hover:text-(--text)"
                    )}
                  >
                    {t("novelcrafterWorkshopChipSummaries")}
                  </button>
                </NovelcrafterActionTooltip>

                <NovelcrafterActionTooltip content={t("ncTipWorkshopChipOutline")} side="top">
                  <button
                    type="button"
                    aria-pressed={contextSel.includeFullOutline}
                    onClick={() => toggleChip("includeFullOutline")}
                    data-testid="workshop-chip-includeFullOutline"
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
                      contextSel.includeFullOutline
                        ? "bg-(--accent)/15 border-(--accent)/45 text-(--accent)"
                        : "bg-(--raised) border-(--line) text-(--muted) hover:text-(--text)"
                    )}
                  >
                    {t("novelcrafterWorkshopChipOutline")}
                  </button>
                </NovelcrafterActionTooltip>
              </>
            )}

            {visibleCodexEntries.length > 0 && (
              <>
                <button
                  type="button"
                  aria-pressed={autoCodexActive}
                  onClick={() => toggleChip("autoMatchCodex")}
                  data-testid="workshop-chip-autoMatchCodex"
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
                    autoCodexActive
                      ? "bg-(--accent)/15 border-(--accent)/45 text-(--accent)"
                      : "bg-(--raised) border-(--line) text-(--muted) hover:text-(--text)"
                  )}
                >
                  {t("ncWorkshopChipAutoCodex").replace("{count}", String(autoMatchedCodexCount))}
                </button>

                <NovelcrafterActionTooltip content={t("ncTipWorkshopChipCodex")} side="top">
                  <button
                    type="button"
                    aria-expanded={codexPickerOpen}
                    onClick={() => setCodexPickerOpen((v) => !v)}
                    data-testid="workshop-codex-picker-btn"
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
                      contextSel.selectedCodexIds.length > 0
                        ? "bg-(--accent)/15 border-(--accent)/45 text-(--accent)"
                        : "bg-(--raised) border-(--line) text-(--muted) hover:text-(--text)"
                    )}
                  >
                    <span>
                      {t("novelcrafterWorkshopChipCodexBtn").replace(
                        "{count}",
                        String(contextSel.selectedCodexIds.length)
                      )}
                    </span>
                    <ChevronDown
                      className={cn(
                        "w-3 h-3 transition-transform",
                        codexPickerOpen && "rotate-180"
                      )}
                    />
                  </button>
                </NovelcrafterActionTooltip>
              </>
            )}
          </div>
        )}

        {!chipsCollapsed && codexPickerOpen && visibleCodexEntries.length > 0 && (
          <div className="max-h-28 overflow-y-auto rounded-lg border border-(--line) bg-(--raised) p-1.5 flex flex-wrap gap-1">
            {visibleCodexEntries.map((entry) => {
              const chosen = contextSel.selectedCodexIds.includes(entry.id);
              const limitReached =
                !chosen && contextSel.selectedCodexIds.length >= MAX_WORKSHOP_SELECTED_CODEX;
              return (
                <button
                  key={entry.id}
                  type="button"
                  disabled={limitReached}
                  aria-pressed={chosen}
                  onClick={() => toggleCodexId(entry.id)}
                  className={cn(
                    "rounded-md border px-2 py-0.5 text-xs transition-colors disabled:opacity-40",
                    chosen
                      ? "bg-(--accent) border-(--accent) text-(--on-accent)"
                      : "bg-(--surface) border-(--line) text-(--text) hover:bg-(--raised-hover)"
                  )}
                >
                  {entry.name}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Auto-growing composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        className="flex items-end gap-2"
      >
        <textarea
          ref={textareaRef}
          value={draft}
          onChange={(e) => {
            const nextVal = e.target.value;
            onDraftChange(nextVal);
            syncTextareaHeight(e.currentTarget);
            const active = findActiveAtMention(
              nextVal,
              e.currentTarget.selectionStart ?? nextVal.length
            );
            setMentionState(active);
            setMentionIndex(0);
          }}
          onClick={(e) => {
            const active = findActiveAtMention(
              e.currentTarget.value,
              e.currentTarget.selectionStart ?? e.currentTarget.value.length
            );
            setMentionState(active);
          }}
          onKeyDown={(e) => {
            if (mentionState && mentionMatches.length > 0) {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setMentionIndex((idx) => (idx + 1) % mentionMatches.length);
                return;
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setMentionIndex((idx) => (idx - 1 + mentionMatches.length) % mentionMatches.length);
                return;
              }
              if (e.key === "Enter" || e.key === "Tab") {
                e.preventDefault();
                handleSelectMention(mentionMatches[mentionIndex]);
                return;
              }
              if (e.key === "Escape") {
                e.preventDefault();
                setMentionState(null);
                return;
              }
            }
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              setMentionState(null);
              onSubmit();
            }
          }}
          rows={2}
          disabled={disabled}
          aria-label={t("novelcrafterWorkshopTitle")}
          placeholder={t("novelcrafterWorkshopPlaceholder")}
          data-testid="workshop-input"
          className="flex-1 min-w-0 min-h-12 max-h-32 rounded-xl border border-(--line) bg-(--raised) px-3 py-2 text-sm leading-snug text-(--text) placeholder:text-(--muted) resize-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
        />
        {isStreaming ? (
          <NovelcrafterActionTooltip content={t("ncTipStopStream")} side="top">
            <button
              type="button"
              onClick={onStopStream}
              data-testid="workshop-stop-btn"
              aria-label={t("stopBtn")}
              className="shrink-0 h-10 w-10 rounded-xl bg-(--danger) text-(--danger-foreground) inline-flex items-center justify-center hover:opacity-90"
            >
              <Square className="w-3.5 h-3.5" />
            </button>
          </NovelcrafterActionTooltip>
        ) : (
          <NovelcrafterActionTooltip content={t("ncTipWorkshopSend")} side="top">
            <button
              type="submit"
              disabled={disabled || !draft.trim()}
              data-testid="workshop-send-btn"
              aria-label={t("novelcrafterWorkshopSendBtn")}
              className="shrink-0 h-10 w-10 rounded-xl bg-(--accent) text-(--on-accent) inline-flex items-center justify-center hover:opacity-90 disabled:opacity-45"
            >
              <SendHorizontal className="w-4 h-4" />
            </button>
          </NovelcrafterActionTooltip>
        )}
      </form>
    </div>
  );
}
