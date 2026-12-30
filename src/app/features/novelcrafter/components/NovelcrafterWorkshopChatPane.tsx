// /app/features/novelcrafter/components/NovelcrafterWorkshopChatPane.tsx
"use client";

import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  BookPlus,
  Copy,
  FilePlus2,
  ListPlus,
  Loader2,
  MessageSquare,
  Plus,
  Radio,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import { cn } from "@/lib/utils/cn";
import { resolveCodexContextForChapter } from "@/lib/features/novelcrafter/codexContextEngine";
import { getEffectiveCodexEntries } from "@/lib/features/novelcrafter/codexMigration";
import {
  MAX_WORKSHOP_SELECTED_CODEX,
  type CodexEntry,
  type WorkshopChatMessage,
} from "@/lib/features/novelcrafter/codexSchemas";
import {
  ANTI_AI_SLOP_RULES,
  resolveEffectiveStylePrompt,
  shouldApplyAntiAiSlop,
} from "@/lib/features/novelcrafter/stylePresets";
import { stripInlineBeatBlocks } from "@/lib/features/novelcrafter/tiptapMarkdown";
import {
  estimateWorkshopContextTokens,
  type WorkshopContextSelection,
} from "@/lib/features/novelcrafter/workshopChatPrompt";
import {
  extractCleanWorkshopExcerpt,
  extractMentionedCodexIds,
  getWorkshopStarterPrompts,
  loadSideWorkshopThreads,
  MAIN_WORKSHOP_THREAD_ID,
  MAX_SIDE_THREAD_MESSAGES,
  MAX_SIDE_WORKSHOP_THREADS,
  saveSideWorkshopThreads,
  WORKSHOP_ROLE_MODES,
  type WorkshopRoleMode,
  type WorkshopSideThread,
} from "@/lib/features/novelcrafter/workshopHelpers";
import type { NovelcrafterChapter, StoryBible } from "@/lib/features/novelcrafter/types";
import type { TranslationKey } from "@/lib/utils/translations";
import { useLanguage } from "../../chat/hooks/useLanguage";
import {
  buildWorkshopFullOutlineText,
  type SendWorkshopMessageOptions,
} from "../hooks/useWorkshopChatStream";
import WorkshopQuickCodexDialog from "./WorkshopQuickCodexDialog";
import { WorkshopContextDock } from "./WorkshopContextDock";
import { WorkshopMessageMarkdown } from "./WorkshopMessageMarkdown";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";
import { NovelcrafterThinkingDisclosure } from "./NovelcrafterThinkingDisclosure";

const paneLogger = logger.withContext("NovelcrafterWorkshopChatPane");

const ROLE_LABELS: Record<WorkshopRoleMode, TranslationKey> = {
  free: "ncWorkshopRoleFree",
  plotter: "ncWorkshopRolePlotter",
  editor: "ncWorkshopRoleEditor",
  dialogue: "ncWorkshopRoleDialogue",
};

export interface NovelcrafterWorkshopChatPaneProps {
  storyId?: string | null;
  isOneShotUi?: boolean;
  messages: readonly WorkshopChatMessage[];
  isStreaming: boolean;
  streamingText: string;
  streamingThinking: string;
  activeChapter: NovelcrafterChapter;
  chapters: readonly NovelcrafterChapter[];
  storyBible: StoryBible;
  previousChapterSummaries: string;
  disabled?: boolean;
  onSendMessage: (
    text: string,
    selection: WorkshopContextSelection,
    sendOpts?: SendWorkshopMessageOptions
  ) => Promise<boolean> | void;
  onStopStream: () => void;
  onClearMessages: () => void;
  onDeleteMessage?: (messageId: string) => void;
  onReplaceMessages?: (nextMessages: WorkshopChatMessage[]) => void;
  onUpsertCodexEntry: (entry: CodexEntry) => void;
  onPushToBeats: (text: string) => void;
  onInsertToDraft: (text: string) => void;
  onOpenLiveBrainstorm?: () => void;
}

export default function NovelcrafterWorkshopChatPane({
  storyId = null,
  isOneShotUi = false,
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
  onDeleteMessage,
  onReplaceMessages,
  onUpsertCodexEntry,
  onPushToBeats,
  onInsertToDraft,
  onOpenLiveBrainstorm,
}: NovelcrafterWorkshopChatPaneProps) {
  const { t } = useLanguage();
  const deferredStreamingText = useDeferredValue(streamingText);
  const [draft, setDraft] = useState("");
  const [contextSel, setContextSel] = useState<WorkshopContextSelection>({
    includeCurrentChapter: true,
    includePreviousSummaries: false,
    includeFullOutline: false,
    includeStoryStyle: true,
    autoMatchCodex: true,
    roleMode: "free",
    selectedCodexIds: [],
  });
  const [quickCodexReply, setQuickCodexReply] = useState<string | null>(null);
  const [sideThreads, setSideThreads] = useState<WorkshopSideThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string>(MAIN_WORKSHOP_THREAD_ID);
  const feedRef = useRef<HTMLDivElement | null>(null);
  const shouldAutoScrollRef = useRef(true);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  useEffect(() => {
    setSideThreads(loadSideWorkshopThreads(storyId));
    setActiveThreadId(MAIN_WORKSHOP_THREAD_ID);
  }, [storyId]);

  const activeSideThread = useMemo(
    () =>
      activeThreadId === MAIN_WORKSHOP_THREAD_ID
        ? null
        : (sideThreads.find((th) => th.id === activeThreadId) ?? null),
    [activeThreadId, sideThreads]
  );

  const visibleMessages: readonly WorkshopChatMessage[] = activeSideThread
    ? activeSideThread.messages
    : messages;

  const persistSideThreads = useCallback(
    (next: WorkshopSideThread[]) => {
      setSideThreads(next);
      saveSideWorkshopThreads(storyId, next);
    },
    [storyId]
  );

  const appendToSideThread = useCallback(
    (threadId: string, msg: WorkshopChatMessage) => {
      setSideThreads((prev) => {
        const next = prev.map((th) =>
          th.id === threadId
            ? {
                ...th,
                messages: [...th.messages, msg].slice(-MAX_SIDE_THREAD_MESSAGES),
                updatedAt: Date.now(),
              }
            : th
        );
        saveSideWorkshopThreads(storyId, next);
        return next;
      });
    },
    [storyId]
  );

  const handleCreateThread = () => {
    if (sideThreads.length >= MAX_SIDE_WORKSHOP_THREADS) return;
    const nextNum = sideThreads.length + 1;
    const created: WorkshopSideThread = {
      id: `side-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: t("ncWorkshopThreadNewName").replace("{num}", String(nextNum)),
      messages: [],
      updatedAt: Date.now(),
    };
    persistSideThreads([...sideThreads, created]);
    setActiveThreadId(created.id);
  };

  const handleDeleteActiveThread = () => {
    if (!activeSideThread) return;
    const next = sideThreads.filter((th) => th.id !== activeSideThread.id);
    persistSideThreads(next);
    setActiveThreadId(MAIN_WORKSHOP_THREAD_ID);
  };

  const codexEntries = useMemo(() => getEffectiveCodexEntries(storyBible), [storyBible]);
  const chapterIdsOrder = useMemo(() => chapters.map((c) => c.id), [chapters]);

  const autoMatchedEntries = useMemo(() => {
    const activeContextText = `${activeChapter.title}\n${activeChapter.scenes}\n${stripInlineBeatBlocks(activeChapter.content).slice(-30_000)}`;
    const resolved = resolveCodexContextForChapter(storyBible, {
      activeContextText,
      activeChapterId: activeChapter.id,
      chapterIdsOrder,
      mode: "ai",
    });
    const manualSet = new Set(contextSel.selectedCodexIds);
    return [...resolved.directEntries, ...resolved.oneHopEntries].filter(
      (e) => e.visibleToAI !== false && !manualSet.has(e.id)
    );
  }, [activeChapter, chapterIdsOrder, contextSel.selectedCodexIds, storyBible]);

  const styleChars = useMemo(() => {
    const effective = resolveEffectiveStylePrompt(storyBible);
    const slop = shouldApplyAntiAiSlop(storyBible) ? ANTI_AI_SLOP_RULES : "";
    return effective.length + slop.length;
  }, [storyBible]);

  const estimatedTokens = useMemo(() => {
    const chosenSet = new Set(contextSel.selectedCodexIds);
    return estimateWorkshopContextTokens({
      chapterProse: activeChapter.content,
      chapterScenes: activeChapter.scenes,
      previousChapterSummaries,
      fullOutlineText: contextSel.includeFullOutline ? buildWorkshopFullOutlineText(chapters) : "",
      codexEntries: codexEntries.filter((c) => chosenSet.has(c.id)),
      autoMatchedCodexEntries: contextSel.autoMatchCodex !== false ? autoMatchedEntries : [],
      styleChars,
      contextSelection: contextSel,
      messages: visibleMessages,
    });
  }, [
    activeChapter,
    autoMatchedEntries,
    chapters,
    codexEntries,
    contextSel,
    previousChapterSummaries,
    styleChars,
    visibleMessages,
  ]);

  const hasProse = useMemo(
    () => stripInlineBeatBlocks(activeChapter.content).trim().length >= 30,
    [activeChapter.content]
  );
  const starters = useMemo(
    () => getWorkshopStarterPrompts({ hasProse, isOneShot: isOneShotUi }),
    [hasProse, isOneShotUi]
  );

  // Smart auto-scroll
  const scrollToBottom = useCallback(() => {
    const el = feedRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    shouldAutoScrollRef.current = true;
    setShowScrollBottom(false);
  }, []);

  useEffect(() => {
    if (shouldAutoScrollRef.current) {
      const el = feedRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    }
  }, [visibleMessages.length, streamingText, streamingThinking, isStreaming]);

  const handleFeedScroll = () => {
    const el = feedRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 80;
    shouldAutoScrollRef.current = nearBottom;
    setShowScrollBottom(!nearBottom);
  };

  const dispatchSend = async (
    rawText: string,
    overrideRole?: WorkshopRoleMode
  ): Promise<boolean> => {
    const mentionedIds = extractMentionedCodexIds(rawText, codexEntries);
    const mergedCodexIds = [...new Set([...contextSel.selectedCodexIds, ...mentionedIds])].slice(
      0,
      MAX_WORKSHOP_SELECTED_CODEX
    );
    const mentionLabels = mentionedIds
      .map((id) => codexEntries.find((e) => e.id === id)?.name)
      .filter((name): name is string => Boolean(name))
      .map((name) => `@${name}`);

    const effectiveSel: WorkshopContextSelection = {
      ...contextSel,
      selectedCodexIds: mergedCodexIds,
      ...(overrideRole ? { roleMode: overrideRole } : {}),
    };

    shouldAutoScrollRef.current = true;
    setShowScrollBottom(false);

    if (activeSideThread) {
      const threadId = activeSideThread.id;
      const result = await onSendMessage(rawText, effectiveSel, {
        contextSummary: mentionLabels,
        overrideExistingMessages: activeSideThread.messages,
        onAppendOverride: (msg) => appendToSideThread(threadId, msg),
      });
      return result !== false;
    }

    const result =
      mentionLabels.length > 0
        ? await onSendMessage(rawText, effectiveSel, { contextSummary: mentionLabels })
        : await onSendMessage(rawText, effectiveSel);
    return result !== false;
  };

  const handleSubmit = async () => {
    if (disabled || isStreaming || !draft.trim()) return;
    const text = draft;
    setDraft("");
    const ok = await dispatchSend(text);
    if (!ok) {
      setDraft((cur) => (cur.trim().length === 0 ? text : cur));
    }
  };

  const handleRegenerateLast = async () => {
    if (disabled || isStreaming || visibleMessages.length === 0) return;
    let lastUserIdx = -1;
    for (let i = visibleMessages.length - 1; i >= 0; i -= 1) {
      if (visibleMessages[i].role === "user") {
        lastUserIdx = i;
        break;
      }
    }
    if (lastUserIdx === -1) return;
    const lastUserMsg = visibleMessages[lastUserIdx];
    const trimmed = visibleMessages.slice(0, lastUserIdx + 1);

    shouldAutoScrollRef.current = true;
    if (activeSideThread) {
      const threadId = activeSideThread.id;
      persistSideThreads(
        sideThreads.map((th) => (th.id === threadId ? { ...th, messages: trimmed } : th))
      );
      await onSendMessage(lastUserMsg.content, contextSel, {
        skipAppendUserMessage: true,
        overrideExistingMessages: trimmed,
        onAppendOverride: (msg) => appendToSideThread(threadId, msg),
      });
      return;
    }

    onReplaceMessages?.(trimmed);
    await onSendMessage(lastUserMsg.content, contextSel, {
      skipAppendUserMessage: true,
      overrideExistingMessages: trimmed,
    });
  };

  const handleDeleteOne = (messageId: string) => {
    if (activeSideThread) {
      persistSideThreads(
        sideThreads.map((th) =>
          th.id === activeSideThread.id
            ? { ...th, messages: th.messages.filter((m) => m.id !== messageId) }
            : th
        )
      );
      return;
    }
    onDeleteMessage?.(messageId);
  };

  const handleCopy = async (content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      toast.success(t("ncWorkshopCopiedToast"));
    } catch (err: unknown) {
      paneLogger.error("Failed to copy Workshop reply:", err);
      toast.error(t("novelcrafterCopyFailed"));
    }
  };

  const activeRole: WorkshopRoleMode = contextSel.roleMode ?? "free";
  const lastAssistantId = [...visibleMessages].reverse().find((m) => m.role === "assistant")?.id;
  const formattedTokens =
    estimatedTokens >= 1000 ? `~${(estimatedTokens / 1000).toFixed(1)}k` : `~${estimatedTokens}`;

  const renderStarterIcon = (icon: "sparkles" | "search" | "zap" | "message") => {
    if (icon === "search") return <Search className="w-3.5 h-3.5 text-(--accent) shrink-0" />;
    if (icon === "zap") return <Zap className="w-3.5 h-3.5 text-(--accent) shrink-0" />;
    if (icon === "message") {
      return <MessageSquare className="w-3.5 h-3.5 text-(--accent) shrink-0" />;
    }
    return <Sparkles className="w-3.5 h-3.5 text-(--accent) shrink-0" />;
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col relative" data-testid="workshop-chat-pane">
      {/* Compact 2-row Header */}
      <div className="px-2.5 py-2 border-b border-(--line) space-y-1.5 shrink-0 bg-(--raised)/40">
        {/* Row 1: Threads + Live Brainstorm + Clear */}
        <div className="flex items-center justify-between gap-1.5 min-w-0">
          <div className="flex items-center gap-1 min-w-0 flex-1">
            {storyId ? (
              <>
                <select
                  aria-label={t("ncWorkshopThreadMain")}
                  value={activeSideThread ? activeSideThread.id : MAIN_WORKSHOP_THREAD_ID}
                  onChange={(e) => setActiveThreadId(e.target.value)}
                  data-testid="workshop-thread-select"
                  className="h-7 min-w-0 flex-1 max-w-40 rounded-md border border-(--line) bg-(--surface) px-1.5 text-xs font-medium text-(--text) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                >
                  <option value={MAIN_WORKSHOP_THREAD_ID}>{t("ncWorkshopThreadMain")}</option>
                  {sideThreads.map((th) => (
                    <option key={th.id} value={th.id}>
                      {th.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleCreateThread}
                  disabled={sideThreads.length >= MAX_SIDE_WORKSHOP_THREADS || isStreaming}
                  title={t("ncWorkshopThreadNewBtn")}
                  aria-label={t("ncWorkshopThreadNewBtn")}
                  data-testid="workshop-thread-new-btn"
                  className="h-7 w-7 rounded-md border border-(--line) bg-(--surface) hover:bg-(--raised-hover) text-xs font-medium text-(--muted) hover:text-(--text) inline-flex items-center justify-center shrink-0 disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                {activeSideThread && (
                  <button
                    type="button"
                    onClick={handleDeleteActiveThread}
                    disabled={isStreaming}
                    aria-label={t("ncWorkshopThreadDeleteAria")}
                    className="h-7 w-7 rounded-md text-(--muted) hover:text-(--danger) hover:bg-(--danger)/10 inline-flex items-center justify-center shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </>
            ) : (
              <NovelcrafterHelpButton topicId="workshop_chat" side="bottom" align="start" />
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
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
            {visibleMessages.length > 0 && !activeSideThread && (
              <NovelcrafterActionTooltip content={t("ncTipWorkshopClear")} side="bottom">
                <button
                  type="button"
                  onClick={onClearMessages}
                  disabled={isStreaming}
                  aria-label={t("novelcrafterWorkshopClearBtn")}
                  data-testid="workshop-clear-btn"
                  className="inline-flex items-center justify-center h-7 w-7 rounded-md text-(--muted) hover:text-(--danger) hover:bg-(--danger)/10 transition-colors disabled:opacity-40 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                </button>
              </NovelcrafterActionTooltip>
            )}
          </div>
        </div>

        {/* Row 2: Role Pills + Token Estimate */}
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0">
            {WORKSHOP_ROLE_MODES.map((role) => {
              const active = activeRole === role;
              return (
                <button
                  key={role}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setContextSel((prev) => ({ ...prev, roleMode: role }))}
                  data-testid={`workshop-role-${role}`}
                  className={cn(
                    "px-2 py-0.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 border",
                    active
                      ? "bg-(--accent) border-(--accent) text-(--on-accent)"
                      : "bg-(--surface) border-(--line) text-(--muted) hover:text-(--text)"
                  )}
                >
                  {t(ROLE_LABELS[role])}
                </button>
              );
            })}
          </div>
          <span
            className="text-xs font-medium text-(--muted) shrink-0 tabular-nums"
            data-testid="workshop-token-est"
          >
            {t("novelcrafterWorkshopTokensEst").replace(
              "{tokens}",
              formattedTokens.replace("~", "")
            )}
          </span>
        </div>
      </div>

      {/* Messages Feed */}
      <div
        ref={feedRef}
        onScroll={handleFeedScroll}
        className="flex-1 min-h-0 overflow-y-auto px-2.5 py-3 space-y-3 custom-scrollbar"
      >
        {visibleMessages.length === 0 && !isStreaming && (
          <div className="space-y-2 pt-1" data-testid="workshop-starters">
            {starters.map((starter) => (
              <button
                key={starter.id}
                type="button"
                disabled={disabled}
                onClick={() => {
                  setContextSel((prev) => ({ ...prev, roleMode: starter.defaultRole }));
                  void dispatchSend(t(starter.promptKey), starter.defaultRole);
                }}
                data-testid={`workshop-starter-${starter.id}`}
                className="w-full rounded-xl border border-(--line) bg-(--raised)/50 hover:border-(--accent)/60 hover:bg-(--raised) px-3 py-2.5 flex items-center gap-2.5 text-left text-xs font-medium text-(--text) transition-colors disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
              >
                {renderStarterIcon(starter.icon)}
                <span className="min-w-0 truncate">{t(starter.labelKey)}</span>
              </button>
            ))}
          </div>
        )}

        {visibleMessages.map((msg) => (
          <div
            key={msg.id}
            data-testid={`workshop-msg-${msg.role}`}
            className={cn(
              "rounded-xl px-3 py-2.5 text-sm leading-relaxed space-y-2",
              msg.role === "user"
                ? "ml-6 bg-(--accent)/12 border border-(--accent)/25 text-(--text)"
                : "mr-1 bg-(--bg)/70 border border-(--line) text-(--text)"
            )}
          >
            {msg.role === "user" && msg.contextSummary && msg.contextSummary.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {msg.contextSummary.map((chip) => (
                  <span
                    key={chip}
                    className="inline-flex items-center rounded-md border border-(--accent)/30 bg-(--accent)/10 px-1.5 py-0.5 text-xs font-medium text-(--accent)"
                  >
                    {chip}
                  </span>
                ))}
              </div>
            )}

            {msg.role === "assistant" && msg.thinking && (
              <NovelcrafterThinkingDisclosure content={msg.thinking} defaultOpen={false} />
            )}

            {msg.role === "assistant" ? (
              <WorkshopMessageMarkdown content={msg.content} />
            ) : (
              <div className="whitespace-pre-wrap break-words">{msg.content}</div>
            )}

            {msg.role === "assistant" && (
              <div className="pt-1.5 flex flex-wrap items-center justify-between gap-1.5 border-t border-(--line)/70">
                <div className="flex flex-wrap gap-1">
                  <NovelcrafterActionTooltip content={t("ncTipWorkshopPushBeat")} side="top">
                    <button
                      type="button"
                      onClick={() => {
                        onPushToBeats(extractCleanWorkshopExcerpt(msg.content));
                        toast.success(t("novelcrafterWorkshopBeatAddedToast"));
                      }}
                      data-testid="workshop-action-beat"
                      className="inline-flex items-center gap-1 rounded-md border border-(--line) bg-(--surface) px-2 py-0.5 text-xs font-medium text-(--text) hover:bg-(--raised-hover)"
                    >
                      <ListPlus className="w-3 h-3 text-(--accent)" />
                      <span>{t("novelcrafterWorkshopActionBeat")}</span>
                    </button>
                  </NovelcrafterActionTooltip>
                  <NovelcrafterActionTooltip content={t("ncTipWorkshopInsertDraft")} side="top">
                    <button
                      type="button"
                      onClick={() => {
                        onInsertToDraft(extractCleanWorkshopExcerpt(msg.content));
                        toast.success(t("novelcrafterWorkshopInsertedToast"));
                      }}
                      data-testid="workshop-action-insert"
                      className="inline-flex items-center gap-1 rounded-md border border-(--line) bg-(--surface) px-2 py-0.5 text-xs font-medium text-(--text) hover:bg-(--raised-hover)"
                    >
                      <FilePlus2 className="w-3 h-3 text-(--accent)" />
                      <span>{t("novelcrafterWorkshopActionInsert")}</span>
                    </button>
                  </NovelcrafterActionTooltip>
                  <NovelcrafterActionTooltip content={t("ncTipWorkshopSaveCodex")} side="top">
                    <button
                      type="button"
                      onClick={() => setQuickCodexReply(msg.content)}
                      data-testid="workshop-action-codex"
                      className="inline-flex items-center gap-1 rounded-md border border-(--line) bg-(--surface) px-2 py-0.5 text-xs font-medium text-(--text) hover:bg-(--raised-hover)"
                    >
                      <BookPlus className="w-3 h-3 text-(--accent)" />
                      <span>{t("novelcrafterWorkshopActionCodex")}</span>
                    </button>
                  </NovelcrafterActionTooltip>
                </div>

                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => void handleCopy(msg.content)}
                    aria-label={t("ncWorkshopCopyBtn")}
                    title={t("ncWorkshopCopyBtn")}
                    data-testid="workshop-action-copy"
                    className="p-1 rounded-md text-(--muted) hover:text-(--text) hover:bg-(--raised)"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  {msg.id === lastAssistantId && (onReplaceMessages || activeSideThread) && (
                    <button
                      type="button"
                      disabled={isStreaming}
                      onClick={() => void handleRegenerateLast()}
                      aria-label={t("ncWorkshopRegenerateBtn")}
                      title={t("ncWorkshopRegenerateBtn")}
                      data-testid="workshop-action-regenerate"
                      className="p-1 rounded-md text-(--muted) hover:text-(--text) hover:bg-(--raised) disabled:opacity-40"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {(onDeleteMessage || activeSideThread) && (
                    <button
                      type="button"
                      disabled={isStreaming}
                      onClick={() => handleDeleteOne(msg.id)}
                      aria-label={t("ncWorkshopDeleteMsgBtn")}
                      title={t("ncWorkshopDeleteMsgBtn")}
                      data-testid="workshop-action-delete"
                      className="p-1 rounded-md text-(--muted) hover:text-(--danger) hover:bg-(--danger)/10 disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        ))}

        {isStreaming && (
          <div
            data-testid="workshop-streaming-bubble"
            className="mr-1 rounded-xl px-3 py-2.5 text-sm bg-(--bg)/70 border border-(--accent)/35 text-(--text) space-y-1.5"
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
            {streamingText ? (
              <WorkshopMessageMarkdown content={deferredStreamingText || streamingText} />
            ) : (
              <div className="text-(--muted)">...</div>
            )}
          </div>
        )}
      </div>

      {/* Floating Scroll-to-bottom button */}
      {showScrollBottom && (
        <button
          type="button"
          onClick={scrollToBottom}
          aria-label={t("ncWorkshopScrollToBottomAria")}
          data-testid="workshop-scroll-bottom-btn"
          className="absolute right-4 bottom-32 z-20 h-8 w-8 rounded-full border border-(--line) bg-(--raised) text-(--text) shadow-md inline-flex items-center justify-center hover:border-(--accent)"
        >
          <ArrowDown className="w-4 h-4" />
        </button>
      )}

      <WorkshopContextDock
        draft={draft}
        onDraftChange={setDraft}
        contextSel={contextSel}
        onChangeContextSel={setContextSel}
        codexEntries={codexEntries}
        autoMatchedCodexCount={autoMatchedEntries.length}
        isOneShotUi={isOneShotUi}
        hasMessages={visibleMessages.length > 0}
        disabled={disabled}
        isStreaming={isStreaming}
        onSubmit={() => void handleSubmit()}
        onStopStream={onStopStream}
      />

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
