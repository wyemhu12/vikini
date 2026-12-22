// /app/features/novelcrafter/components/NovelcrafterWorkshopChatPane.tsx
"use client";

import React, { useMemo, useState } from "react";
import {
  BookPlus,
  ChevronDown,
  FilePlus2,
  ListPlus,
  Loader2,
  MessageSquareText,
  Radio,
  SendHorizontal,
  Square,
  Trash2,
} from "lucide-react";
import { toast } from "@/lib/store/toastStore";
import { cn } from "@/lib/utils/cn";
import { getEffectiveCodexEntries } from "@/lib/features/novelcrafter/codexMigration";
import {
  MAX_WORKSHOP_SELECTED_CODEX,
  type CodexEntry,
  type WorkshopChatMessage,
} from "@/lib/features/novelcrafter/codexSchemas";
import {
  estimateWorkshopContextTokens,
  type WorkshopContextSelection,
} from "@/lib/features/novelcrafter/workshopChatPrompt";
import type { NovelcrafterChapter, StoryBible } from "@/lib/features/novelcrafter/types";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { buildWorkshopFullOutlineText } from "../hooks/useWorkshopChatStream";
import WorkshopQuickCodexDialog from "./WorkshopQuickCodexDialog";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";
import { NovelcrafterThinkingDisclosure } from "./NovelcrafterThinkingDisclosure";

export interface NovelcrafterWorkshopChatPaneProps {
  messages: readonly WorkshopChatMessage[];
  isStreaming: boolean;
  streamingText: string;
  streamingThinking: string;
  activeChapter: NovelcrafterChapter;
  chapters: readonly NovelcrafterChapter[];
  storyBible: StoryBible;
  previousChapterSummaries: string;
  disabled?: boolean;
  onSendMessage: (text: string, selection: WorkshopContextSelection) => Promise<boolean> | void;
  onStopStream: () => void;
  onClearMessages: () => void;
  onUpsertCodexEntry: (entry: CodexEntry) => void;
  onPushToBeats: (text: string) => void;
  onInsertToDraft: (text: string) => void;
  onOpenLiveBrainstorm?: () => void;
}

export default function NovelcrafterWorkshopChatPane({
  messages,
  isStreaming,
  streamingText,
  streamingThinking,
  activeChapter,
  chapters,
  storyBible,
  previousChapterSummaries,
  disabled = false,
  onSendMessage,
  onStopStream,
  onClearMessages,
  onUpsertCodexEntry,
  onPushToBeats,
  onInsertToDraft,
  onOpenLiveBrainstorm,
}: NovelcrafterWorkshopChatPaneProps) {
  const { t } = useLanguage();
  const [draft, setDraft] = useState("");
  const [contextSel, setContextSel] = useState<WorkshopContextSelection>({
    includeCurrentChapter: true,
    includePreviousSummaries: false,
    includeFullOutline: false,
    selectedCodexIds: [],
  });
  const [codexPickerOpen, setCodexPickerOpen] = useState(false);
  const [quickCodexReply, setQuickCodexReply] = useState<string | null>(null);

  const codexEntries = useMemo(() => getEffectiveCodexEntries(storyBible), [storyBible]);

  const estimatedTokens = useMemo(() => {
    const chosenSet = new Set(contextSel.selectedCodexIds);
    return estimateWorkshopContextTokens({
      chapterProse: activeChapter.content,
      chapterScenes: activeChapter.scenes,
      previousChapterSummaries,
      fullOutlineText: contextSel.includeFullOutline ? buildWorkshopFullOutlineText(chapters) : "",
      codexEntries: codexEntries.filter((c) => chosenSet.has(c.id)),
      contextSelection: contextSel,
      messages,
    });
  }, [activeChapter, chapters, codexEntries, contextSel, messages, previousChapterSummaries]);

  const toggleChip = (
    key: "includeCurrentChapter" | "includePreviousSummaries" | "includeFullOutline"
  ) => {
    setContextSel((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleCodexId = (id: string) => {
    setContextSel((prev) => {
      const exists = prev.selectedCodexIds.includes(id);
      if (exists) {
        return { ...prev, selectedCodexIds: prev.selectedCodexIds.filter((item) => item !== id) };
      }
      if (prev.selectedCodexIds.length >= MAX_WORKSHOP_SELECTED_CODEX) return prev;
      return { ...prev, selectedCodexIds: [...prev.selectedCodexIds, id] };
    });
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (disabled || isStreaming || !draft.trim()) return;
    const text = draft;
    setDraft("");
    const ok = await onSendMessage(text, contextSel);
    if (ok === false) {
      setDraft((cur) => (cur.trim().length === 0 ? text : cur));
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col" data-testid="workshop-chat-pane">
      {/* Toolbar & Token Estimate */}
      <div className="px-3 py-2 border-b border-(--line) flex flex-wrap items-center justify-between gap-2 shrink-0 bg-(--raised)/40">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="text-xs font-medium text-(--muted) truncate"
            data-testid="workshop-token-est"
          >
            {t("novelcrafterWorkshopTokensEst").replace("{tokens}", String(estimatedTokens))}
          </span>
          <NovelcrafterHelpButton topicId="workshop_chat" side="bottom" align="start" />
        </div>
        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
          {onOpenLiveBrainstorm && (
            <NovelcrafterActionTooltip content={t("liveBrainstormDesc")} side="bottom">
              <button
                type="button"
                onClick={onOpenLiveBrainstorm}
                disabled={disabled}
                data-testid="workshop-live-brainstorm-btn"
                className="inline-flex items-center gap-1 rounded-md border border-(--line) bg-(--surface) px-2 py-1 text-xs font-medium text-(--accent) hover:bg-(--raised-hover) transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <Radio className="w-3 h-3 shrink-0" />
                <span>{t("liveBrainstormButton")}</span>
              </button>
            </NovelcrafterActionTooltip>
          )}
          {messages.length > 0 && (
            <NovelcrafterActionTooltip content={t("ncTipWorkshopClear")} side="bottom">
              <button
                type="button"
                onClick={onClearMessages}
                disabled={isStreaming}
                data-testid="workshop-clear-btn"
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-(--muted) hover:text-(--danger) hover:bg-(--danger)/10 transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3 h-3 shrink-0" />
                <span>{t("novelcrafterWorkshopClearBtn")}</span>
              </button>
            </NovelcrafterActionTooltip>
          )}
        </div>
      </div>

      {/* Messages Feed */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-3">
        {messages.length === 0 && !isStreaming && (
          <div className="rounded-xl border border-dashed border-(--line) bg-(--raised)/30 p-4 text-center space-y-1.5">
            <MessageSquareText className="w-5 h-5 text-(--accent) mx-auto" />
            <p className="text-xs text-(--muted) leading-relaxed">
              {t("novelcrafterWorkshopEmptyHint")}
            </p>
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            data-testid={`workshop-msg-${msg.role}`}
            className={cn(
              "rounded-xl px-3 py-2.5 text-sm leading-relaxed space-y-2",
              msg.role === "user"
                ? "ml-6 bg-(--accent)/12 border border-(--accent)/25 text-(--text)"
                : "mr-2 bg-(--raised) border border-(--line) text-(--text)"
            )}
          >
            {msg.role === "assistant" && msg.thinking && (
              <NovelcrafterThinkingDisclosure content={msg.thinking} defaultOpen={false} />
            )}
            <div className="whitespace-pre-wrap break-words">{msg.content}</div>
            {msg.role === "assistant" && (
              <div className="pt-1 flex flex-wrap gap-1.5 border-t border-(--line)/70">
                <NovelcrafterActionTooltip content={t("ncTipWorkshopSaveCodex")} side="top">
                  <button
                    type="button"
                    onClick={() => setQuickCodexReply(msg.content)}
                    data-testid="workshop-action-codex"
                    className="inline-flex items-center gap-1 rounded-md border border-(--line) bg-(--surface) px-2 py-1 text-xs font-medium text-(--text) hover:bg-(--raised-hover)"
                  >
                    <BookPlus className="w-3 h-3 text-(--accent)" />
                    <span>{t("novelcrafterWorkshopActionCodex")}</span>
                  </button>
                </NovelcrafterActionTooltip>
                <NovelcrafterActionTooltip content={t("ncTipWorkshopPushBeat")} side="top">
                  <button
                    type="button"
                    onClick={() => {
                      onPushToBeats(msg.content);
                      toast.success(t("novelcrafterWorkshopBeatAddedToast"));
                    }}
                    data-testid="workshop-action-beat"
                    className="inline-flex items-center gap-1 rounded-md border border-(--line) bg-(--surface) px-2 py-1 text-xs font-medium text-(--text) hover:bg-(--raised-hover)"
                  >
                    <ListPlus className="w-3 h-3 text-(--accent)" />
                    <span>{t("novelcrafterWorkshopActionBeat")}</span>
                  </button>
                </NovelcrafterActionTooltip>
                <NovelcrafterActionTooltip content={t("ncTipWorkshopInsertDraft")} side="top">
                  <button
                    type="button"
                    onClick={() => {
                      onInsertToDraft(msg.content);
                      toast.success(t("novelcrafterWorkshopInsertedToast"));
                    }}
                    data-testid="workshop-action-insert"
                    className="inline-flex items-center gap-1 rounded-md border border-(--line) bg-(--surface) px-2 py-1 text-xs font-medium text-(--text) hover:bg-(--raised-hover)"
                  >
                    <FilePlus2 className="w-3 h-3 text-(--accent)" />
                    <span>{t("novelcrafterWorkshopActionInsert")}</span>
                  </button>
                </NovelcrafterActionTooltip>
              </div>
            )}
          </div>
        ))}

        {isStreaming && (
          <div
            data-testid="workshop-streaming-bubble"
            className="mr-2 rounded-xl px-3 py-2.5 text-sm bg-(--raised) border border-(--accent)/35 text-(--text) space-y-1.5"
          >
            <div className="flex items-center gap-1.5 text-xs font-medium text-(--accent)">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>{t("novelcrafterWorkshopTitle")}</span>
            </div>
            {streamingThinking && (
              <NovelcrafterThinkingDisclosure
                content={streamingThinking}
                defaultOpen={true}
                isStreaming={true}
              />
            )}
            <div className="whitespace-pre-wrap break-words">{streamingText || "..."}</div>
          </div>
        )}
      </div>

      {/* Context Chips + Composer */}
      <div className="p-3 border-t border-(--line) bg-(--surface) space-y-2 shrink-0">
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-(--muted)">
              {t("novelcrafterWorkshopChipsLabel")}
            </span>
            <NovelcrafterHelpButton topicId="workshop_context" side="top" align="start" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                [
                  "includeCurrentChapter",
                  "novelcrafterWorkshopChipChapter",
                  "ncTipWorkshopChipChapter",
                ],
                [
                  "includePreviousSummaries",
                  "novelcrafterWorkshopChipSummaries",
                  "ncTipWorkshopChipSummaries",
                ],
                [
                  "includeFullOutline",
                  "novelcrafterWorkshopChipOutline",
                  "ncTipWorkshopChipOutline",
                ],
              ] as const
            ).map(([field, labelKey, tipKey]) => {
              const active = contextSel[field];
              return (
                <NovelcrafterActionTooltip key={field} content={t(tipKey)} side="top">
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleChip(field)}
                    data-testid={`workshop-chip-${field}`}
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
                      active
                        ? "bg-(--accent)/15 border-(--accent)/45 text-(--accent)"
                        : "bg-(--raised) border-(--line) text-(--muted) hover:text-(--text)"
                    )}
                  >
                    {t(labelKey)}
                  </button>
                </NovelcrafterActionTooltip>
              );
            })}

            {codexEntries.length > 0 && (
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
                    className={cn("w-3 h-3 transition-transform", codexPickerOpen && "rotate-180")}
                  />
                </button>
              </NovelcrafterActionTooltip>
            )}
          </div>

          {codexPickerOpen && codexEntries.length > 0 && (
            <div className="max-h-28 overflow-y-auto rounded-lg border border-(--line) bg-(--raised) p-1.5 flex flex-wrap gap-1">
              {codexEntries.map((entry) => {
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

        <form onSubmit={handleSubmit} className="flex items-end gap-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void handleSubmit();
              }
            }}
            rows={2}
            disabled={disabled}
            aria-label={t("novelcrafterWorkshopTitle")}
            placeholder={t("novelcrafterWorkshopPlaceholder")}
            data-testid="workshop-input"
            className="flex-1 min-w-0 rounded-xl border border-(--line) bg-(--raised) px-3 py-2 text-sm text-(--text) placeholder:text-(--muted) resize-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
          />
          {isStreaming ? (
            <NovelcrafterActionTooltip content={t("ncTipStopStream")} side="top">
              <button
                type="button"
                onClick={onStopStream}
                data-testid="workshop-stop-btn"
                aria-label={t("stopBtn")}
                className="shrink-0 h-9 px-3 rounded-xl bg-(--danger) text-(--danger-foreground) inline-flex items-center gap-1 text-xs font-semibold hover:opacity-90"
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
                className="shrink-0 h-9 px-3 rounded-xl bg-(--accent) text-(--on-accent) inline-flex items-center gap-1 text-xs font-semibold hover:opacity-90 disabled:opacity-45"
              >
                <SendHorizontal className="w-3.5 h-3.5" />
              </button>
            </NovelcrafterActionTooltip>
          )}
        </form>
      </div>

      <WorkshopQuickCodexDialog
        open={quickCodexReply !== null}
        sourceReplyText={quickCodexReply ?? ""}
        onClose={() => setQuickCodexReply(null)}
        onSaveEntry={(entry) => {
          onUpsertCodexEntry(entry);
          toast.success(t("novelcrafterCodexAutoExtractSuccess").replace("{count}", "1"));
        }}
      />
    </div>
  );
}
