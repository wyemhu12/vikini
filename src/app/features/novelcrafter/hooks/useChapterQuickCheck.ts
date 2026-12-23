"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  buildQuickCheckHistoryRecord,
  getLatestQuickCheckForChapter,
  saveQuickCheckHistoryEntry,
} from "@/lib/features/novelcrafter/quickCheckHistory";
import {
  buildQuickCheckScopePlan,
  resolveQuickCheckModelSelection,
} from "@/lib/features/novelcrafter/quickCheckScope";
import {
  MIN_QUICK_CHECK_PROSE_CHARS,
  QUICK_CHECK_INHERIT_MODEL_VALUE,
  type ChapterQuickCheckResult,
  type QuickCheckScopeMode,
} from "@/lib/features/novelcrafter/quickCheckTypes";
import type { NovelcrafterChapter, StoryBible } from "@/lib/features/novelcrafter/types";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import { useLanguage } from "../../chat/hooks/useLanguage";

export type QuickCheckChapterStatus =
  | "pending"
  | "running"
  | "done"
  | "skipped_short"
  | "error"
  | "stopped";

export interface QuickCheckChapterRunEntry {
  chapterId: string;
  chapterIndex: number;
  chapterTitle: string;
  status: QuickCheckChapterStatus;
  result?: ChapterQuickCheckResult;
  error?: string;
}

export interface UseChapterQuickCheckParams {
  selectedConversationId: string | null;
  ensureStoryConversation: () => Promise<string | null>;
  activeChapter: NovelcrafterChapter;
  chapters?: readonly NovelcrafterChapter[];
  storyBible: StoryBible;
  selectedModel?: string;
  allowedModelIds?: ReadonlySet<string>;
  getFreshChapterProse?: () => string;
}

export function useChapterQuickCheck({
  selectedConversationId,
  ensureStoryConversation,
  activeChapter,
  chapters,
  storyBible,
  selectedModel = "gemini-4-hydrogen",
  allowedModelIds,
  getFreshChapterProse,
}: UseChapterQuickCheckParams) {
  const { t } = useLanguage();
  const effectiveChapters = useMemo(
    () => (chapters && chapters.length > 0 ? chapters : [activeChapter]),
    [chapters, activeChapter]
  );

  const [modelSelection, setModelSelection] = useState<string>(QUICK_CHECK_INHERIT_MODEL_VALUE);
  const [scope, setScope] = useState<QuickCheckScopeMode>("current");
  const [rangeStart, setRangeStart] = useState<number>(1);
  const [rangeEnd, setRangeEnd] = useState<number>(Math.max(1, effectiveChapters.length));

  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<ChapterQuickCheckResult | null>(null);
  const [isRestoredFromHistory, setIsRestoredFromHistory] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkedChapterId, setCheckedChapterId] = useState<string | null>(null);
  const [batchEntries, setBatchEntries] = useState<QuickCheckChapterRunEntry[]>([]);
  const [inspectedChapterId, setInspectedChapterId] = useState<string | null>(null);
  const [progress, setProgress] = useState<{
    completed: number;
    total: number;
    currentTitle: string;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const stoppedRef = useRef(false);
  const requestIdRef = useRef(0);
  const isUnmountedRef = useRef(false);
  const prevContextRef = useRef({
    conversationId: selectedConversationId,
    chapterId: activeChapter.id,
  });
  const selectedConversationIdRef = useRef<string | null>(selectedConversationId);
  const activeChapterIdRef = useRef<string>(activeChapter.id);
  const scopeRef = useRef<QuickCheckScopeMode>(scope);
  const hasBatchRef = useRef(false);
  const pendingDraftPromotionRef = useRef(false);
  const promotedConversationIdRef = useRef<string | null>(null);

  scopeRef.current = scope;
  hasBatchRef.current = batchEntries.length > 0;

  useEffect(() => {
    setRangeEnd((prev) => {
      const total = Math.max(1, effectiveChapters.length);
      if (prev > total) return total;
      return prev;
    });
    setRangeStart((prev) => Math.max(1, Math.min(prev, Math.max(1, effectiveChapters.length))));
  }, [effectiveChapters.length]);

  useEffect(() => {
    isUnmountedRef.current = false;
    return () => {
      isUnmountedRef.current = true;
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  const resetAllResults = useCallback(() => {
    setResult(null);
    setIsRestoredFromHistory(false);
    setError(null);
    setIsLoading(false);
    setCheckedChapterId(null);
    setBatchEntries([]);
    setInspectedChapterId(null);
    setProgress(null);
  }, []);

  // Reset cached check when switching story or (in single-chapter mode only) switching chapter.
  // Never wipe or abort a multi-chapter batch when jumping to inspect a chapter from the scoreboard.
  useEffect(() => {
    const prev = prevContextRef.current;
    prevContextRef.current = {
      conversationId: selectedConversationId,
      chapterId: activeChapter.id,
    };
    selectedConversationIdRef.current = selectedConversationId;
    activeChapterIdRef.current = activeChapter.id;

    const convChanged = prev.conversationId !== selectedConversationId;
    const chapterChanged = prev.chapterId !== activeChapter.id;
    if (!convChanged && !chapterChanged) {
      return;
    }

    if (convChanged) {
      const isExpectedPromotedDraft =
        prev.chapterId === activeChapter.id &&
        prev.conversationId === null &&
        selectedConversationId !== null &&
        (pendingDraftPromotionRef.current ||
          promotedConversationIdRef.current === selectedConversationId);
      pendingDraftPromotionRef.current = false;
      if (promotedConversationIdRef.current === selectedConversationId) {
        promotedConversationIdRef.current = null;
      }
      if (isExpectedPromotedDraft) {
        return;
      }
      promotedConversationIdRef.current = null;
      stoppedRef.current = true;
      abortRef.current?.abort();
      abortRef.current = null;
      requestIdRef.current += 1;
      resetAllResults();
      return;
    }

    // Only chapter changed within the same story
    if (scopeRef.current !== "current" || hasBatchRef.current) {
      return;
    }
    abortRef.current?.abort();
    abortRef.current = null;
    requestIdRef.current += 1;
    resetAllResults();
  }, [selectedConversationId, activeChapter.id, resetAllResults]);

  // Restore cached Quick Check result per story/chapter when idle
  useEffect(() => {
    if (isLoading || result !== null || batchEntries.length > 0 || !selectedConversationId) {
      return;
    }
    const cached = getLatestQuickCheckForChapter(selectedConversationId, activeChapter.id);
    if (cached) {
      setResult(cached.result);
      setCheckedChapterId(cached.chapterId);
      setIsRestoredFromHistory(true);
    }
  }, [activeChapter.id, batchEntries.length, isLoading, result, selectedConversationId]);

  const resolvedModel = useMemo(
    () =>
      resolveQuickCheckModelSelection({
        selection: modelSelection,
        masterSelectedModel: selectedModel,
        allowedModelIds,
      }),
    [modelSelection, selectedModel, allowedModelIds]
  );

  const scopePlan = useMemo(
    () =>
      buildQuickCheckScopePlan({
        chapters: effectiveChapters,
        activeChapterId: activeChapter.id,
        scope,
        rangeStart,
        rangeEnd,
        evaluationMode: resolvedModel.evaluationMode,
      }),
    [effectiveChapters, activeChapter.id, scope, rangeStart, rangeEnd, resolvedModel.evaluationMode]
  );

  const activeProseLength = activeChapter.content.trim().length;
  const canRun =
    scope === "current" ? activeProseLength >= MIN_QUICK_CHECK_PROSE_CHARS : scopePlan.canRun;

  const stopQuickCheck = useCallback(() => {
    stoppedRef.current = true;
    abortRef.current?.abort();
    abortRef.current = null;
    setIsLoading(false);
    setProgress(null);
    setBatchEntries((prev) =>
      prev.map((entry) =>
        entry.status === "running" || entry.status === "pending"
          ? { ...entry, status: "stopped" }
          : entry
      )
    );
  }, []);

  const runQuickCheck = useCallback(async () => {
    const flushedActiveProse = getFreshChapterProse?.();
    const resolveChapterContent = (ch: NovelcrafterChapter): string =>
      ch.id === activeChapter.id && flushedActiveProse !== undefined
        ? flushedActiveProse
        : ch.content;

    const freshPlan = buildQuickCheckScopePlan({
      chapters: effectiveChapters.map((ch) => ({
        id: ch.id,
        title: ch.title,
        content: resolveChapterContent(ch),
      })),
      activeChapterId: activeChapter.id,
      scope,
      rangeStart,
      rangeEnd,
      evaluationMode: resolvedModel.evaluationMode,
    });

    if (!freshPlan.canRun) {
      if (scope === "current") {
        setResult(null);
        setError(null);
      }
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    stoppedRef.current = false;
    const reqId = ++requestIdRef.current;
    const startedFromDraft =
      selectedConversationIdRef.current === null && selectedConversationId === null;
    const startedChapterId = activeChapter.id;
    const isMultiMode = scope !== "current";
    let resolvedConversationId: string | null = selectedConversationId;

    const isStaleContext = (targetConvId: string | null): boolean => {
      if (isUnmountedRef.current || requestIdRef.current !== reqId || controller.signal.aborted) {
        return true;
      }
      if (!isMultiMode && activeChapterIdRef.current !== startedChapterId) {
        return true;
      }
      const currentConvId = selectedConversationIdRef.current;
      if (targetConvId === null) {
        return currentConvId !== null;
      }
      return currentConvId !== null && currentConvId !== targetConvId;
    };

    const clearDeferredStaleState = (): void => {
      if (!isUnmountedRef.current && requestIdRef.current === reqId) {
        resetAllResults();
      }
    };

    setIsLoading(true);
    setError(null);
    if (isMultiMode) {
      const initialEntries: QuickCheckChapterRunEntry[] = freshPlan.targets.map((target) => ({
        chapterId: target.chapterId,
        chapterIndex: target.chapterIndex,
        chapterTitle: target.chapterTitle,
        status: target.isShort ? "skipped_short" : "pending",
      }));
      setBatchEntries(initialEntries);
      setInspectedChapterId(null);
      setResult(null);
      setProgress({
        completed: 0,
        total: freshPlan.runnableCount,
        currentTitle: "",
      });
    } else {
      setBatchEntries([]);
      setInspectedChapterId(null);
      setProgress(null);
    }

    try {
      if (startedFromDraft) {
        pendingDraftPromotionRef.current = true;
        promotedConversationIdRef.current = null;
      }
      const conversationId = selectedConversationId || (await ensureStoryConversation());
      resolvedConversationId = conversationId;
      if (requestIdRef.current === reqId) {
        pendingDraftPromotionRef.current = false;
      }

      if (stoppedRef.current) {
        return;
      }
      if (isStaleContext(conversationId)) {
        clearDeferredStaleState();
        return;
      }

      if (!conversationId) {
        const msg = t("novelcrafterQuickCheckErrorGeneric");
        setError(msg);
        toast.error(msg);
        return;
      }

      if (startedFromDraft && selectedConversationIdRef.current === null) {
        promotedConversationIdRef.current = conversationId;
      }

      const runnableTargets = freshPlan.targets.filter((target) => !target.isShort);
      let completedCount = 0;

      for (const target of runnableTargets) {
        if (stoppedRef.current || controller.signal.aborted || isStaleContext(conversationId)) {
          if (isMultiMode && !isUnmountedRef.current && requestIdRef.current === reqId) {
            setBatchEntries((prev) =>
              prev.map((e) =>
                e.status === "pending" || e.status === "running" ? { ...e, status: "stopped" } : e
              )
            );
          }
          return;
        }

        const chapterObj = effectiveChapters.find((c) => c.id === target.chapterId);
        if (!chapterObj) continue;
        const chapterContent = resolveChapterContent(chapterObj);

        if (isMultiMode) {
          setProgress({
            completed: completedCount,
            total: runnableTargets.length,
            currentTitle: target.chapterTitle,
          });
          setBatchEntries((prev) =>
            prev.map((e) => (e.chapterId === target.chapterId ? { ...e, status: "running" } : e))
          );
        }

        let res: Response;
        try {
          res = await fetch("/api/novelcrafter/quick-check", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({
              conversationId,
              chapterId: chapterObj.id,
              chapterTitle: chapterObj.title,
              chapterContent,
              storyBible,
              model: resolvedModel.effectiveModelId,
            }),
            signal: controller.signal,
          });
        } catch (fetchErr: unknown) {
          const errName = fetchErr instanceof Error ? fetchErr.name : "";
          if (
            stoppedRef.current ||
            errName === "AbortError" ||
            controller.signal.aborted ||
            isUnmountedRef.current
          ) {
            if (isMultiMode && !isUnmountedRef.current && requestIdRef.current === reqId) {
              setBatchEntries((prev) =>
                prev.map((e) =>
                  e.status === "pending" || e.status === "running" ? { ...e, status: "stopped" } : e
                )
              );
            }
            return;
          }
          logger.error("[useChapterQuickCheck] Request failed:", fetchErr);
          const msg = t("novelcrafterQuickCheckErrorGeneric");
          if (isMultiMode) {
            completedCount += 1;
            setBatchEntries((prev) =>
              prev.map((e) =>
                e.chapterId === target.chapterId ? { ...e, status: "error", error: msg } : e
              )
            );
            continue;
          }
          setError(msg);
          toast.error(msg);
          return;
        }

        if (stoppedRef.current) {
          if (isMultiMode && !isUnmountedRef.current && requestIdRef.current === reqId) {
            setBatchEntries((prev) =>
              prev.map((e) =>
                e.status === "pending" || e.status === "running" ? { ...e, status: "stopped" } : e
              )
            );
          }
          return;
        }
        if (isStaleContext(conversationId)) {
          clearDeferredStaleState();
          return;
        }

        if (!res.ok) {
          const msg =
            res.status === 429
              ? t("novelcrafterQuickCheckErrorRateLimit")
              : res.status === 503
                ? t("novelcrafterQuickCheckErrorUnavailable")
                : t("novelcrafterQuickCheckErrorGeneric");
          logger.error("[useChapterQuickCheck] HTTP error:", { status: res.status });
          toast.error(msg);

          if (isMultiMode) {
            if (res.status === 429) {
              setBatchEntries((prev) =>
                prev.map((e) =>
                  e.chapterId === target.chapterId
                    ? { ...e, status: "stopped", error: msg }
                    : e.status === "pending"
                      ? { ...e, status: "stopped" }
                      : e
                )
              );
              setProgress(null);
              return;
            }
            completedCount += 1;
            setBatchEntries((prev) =>
              prev.map((e) =>
                e.chapterId === target.chapterId ? { ...e, status: "error", error: msg } : e
              )
            );
            continue;
          }

          setError(msg);
          return;
        }

        const json = (await res.json()) as { success?: boolean; data?: ChapterQuickCheckResult };
        if (stoppedRef.current) {
          if (isMultiMode && !isUnmountedRef.current && requestIdRef.current === reqId) {
            setBatchEntries((prev) =>
              prev.map((e) =>
                e.status === "pending" || e.status === "running" ? { ...e, status: "stopped" } : e
              )
            );
          }
          return;
        }
        if (isStaleContext(conversationId)) {
          clearDeferredStaleState();
          return;
        }

        if (!json?.success || !json.data) {
          const msg = t("novelcrafterQuickCheckErrorGeneric");
          if (isMultiMode) {
            completedCount += 1;
            setBatchEntries((prev) =>
              prev.map((e) =>
                e.chapterId === target.chapterId ? { ...e, status: "error", error: msg } : e
              )
            );
            continue;
          }
          setError(msg);
          toast.error(msg);
          return;
        }

        completedCount += 1;
        if (conversationId) {
          saveQuickCheckHistoryEntry(
            conversationId,
            buildQuickCheckHistoryRecord({
              chapterId: target.chapterId,
              chapterTitle: target.chapterTitle,
              modelLabel: resolvedModel.effectiveModelId,
              result: json.data,
            })
          );
        }
        if (isMultiMode) {
          setBatchEntries((prev) =>
            prev.map((e) =>
              e.chapterId === target.chapterId ? { ...e, status: "done", result: json.data } : e
            )
          );
          setProgress({
            completed: completedCount,
            total: runnableTargets.length,
            currentTitle: target.chapterTitle,
          });
          setInspectedChapterId((prev) => prev ?? target.chapterId);
        } else {
          setResult(json.data);
          setIsRestoredFromHistory(false);
          setCheckedChapterId(target.chapterId);
        }
      }
    } catch (err: unknown) {
      if (requestIdRef.current === reqId) {
        pendingDraftPromotionRef.current = false;
      }
      const errName = err instanceof Error ? err.name : "";
      if (errName === "AbortError" || controller.signal.aborted || isUnmountedRef.current) {
        return;
      }
      if (isStaleContext(resolvedConversationId)) {
        clearDeferredStaleState();
        return;
      }
      logger.error("[useChapterQuickCheck] Unexpected error:", err);
      const msg = t("novelcrafterQuickCheckErrorGeneric");
      setError(msg);
      toast.error(msg);
    } finally {
      if (requestIdRef.current === reqId) {
        pendingDraftPromotionRef.current = false;
        if (!isUnmountedRef.current) {
          setIsLoading(false);
          setProgress(null);
        }
      }
    }
  }, [
    activeChapter.id,
    effectiveChapters,
    ensureStoryConversation,
    getFreshChapterProse,
    rangeEnd,
    rangeStart,
    resetAllResults,
    resolvedModel.effectiveModelId,
    resolvedModel.evaluationMode,
    scope,
    selectedConversationId,
    storyBible,
    t,
  ]);

  return {
    canRun,
    isLoading,
    result,
    isRestoredFromHistory,
    error,
    checkedChapterId,
    modelSelection,
    setModelSelection,
    resolvedModel,
    scope,
    setScope,
    rangeStart,
    setRangeStart,
    rangeEnd,
    setRangeEnd,
    scopePlan,
    batchEntries,
    inspectedChapterId,
    setInspectedChapterId,
    progress,
    runQuickCheck,
    stopQuickCheck,
  };
}
