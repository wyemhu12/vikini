"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  MIN_QUICK_CHECK_PROSE_CHARS,
  type ChapterQuickCheckResult,
} from "@/lib/features/novelcrafter/quickCheckTypes";
import type { NovelcrafterChapter, StoryBible } from "@/lib/features/novelcrafter/types";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import { useLanguage } from "../../chat/hooks/useLanguage";

export interface UseChapterQuickCheckParams {
  selectedConversationId: string | null;
  ensureStoryConversation: () => Promise<string | null>;
  activeChapter: NovelcrafterChapter;
  storyBible: StoryBible;
}

export function useChapterQuickCheck({
  selectedConversationId,
  ensureStoryConversation,
  activeChapter,
  storyBible,
}: UseChapterQuickCheckParams) {
  const { t } = useLanguage();
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<ChapterQuickCheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checkedChapterId, setCheckedChapterId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);
  const isUnmountedRef = useRef(false);
  const prevContextRef = useRef({
    conversationId: selectedConversationId,
    chapterId: activeChapter.id,
  });
  const selectedConversationIdRef = useRef<string | null>(selectedConversationId);
  const activeChapterIdRef = useRef<string>(activeChapter.id);
  const pendingDraftPromotionRef = useRef(false);
  const promotedConversationIdRef = useRef<string | null>(null);

  useEffect(() => {
    isUnmountedRef.current = false;
    return () => {
      isUnmountedRef.current = true;
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  // Reset cached check when switching story or chapter (preserve self-created null -> newId draft promotion)
  useEffect(() => {
    const prev = prevContextRef.current;
    prevContextRef.current = {
      conversationId: selectedConversationId,
      chapterId: activeChapter.id,
    };
    selectedConversationIdRef.current = selectedConversationId;
    activeChapterIdRef.current = activeChapter.id;
    if (prev.conversationId === selectedConversationId && prev.chapterId === activeChapter.id) {
      return;
    }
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
    abortRef.current?.abort();
    abortRef.current = null;
    requestIdRef.current += 1;
    setResult(null);
    setError(null);
    setIsLoading(false);
    setCheckedChapterId(null);
  }, [selectedConversationId, activeChapter.id]);

  const canRun = activeChapter.content.trim().length >= MIN_QUICK_CHECK_PROSE_CHARS;

  const runQuickCheck = useCallback(async () => {
    if (!canRun) {
      setResult(null);
      setError(null);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const reqId = ++requestIdRef.current;
    const startedFromDraft =
      selectedConversationIdRef.current === null && selectedConversationId === null;
    const startedChapterId = activeChapter.id;
    let resolvedConversationId: string | null = selectedConversationId;

    const isStaleContext = (targetConvId: string | null): boolean => {
      if (isUnmountedRef.current || requestIdRef.current !== reqId || controller.signal.aborted) {
        return true;
      }
      if (activeChapterIdRef.current !== startedChapterId) {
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
        setResult(null);
        setError(null);
        setCheckedChapterId(null);
      }
    };

    setIsLoading(true);
    setError(null);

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

      const res = await fetch("/api/novelcrafter/quick-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          conversationId,
          chapterId: startedChapterId,
          chapterTitle: activeChapter.title,
          chapterContent: activeChapter.content,
          storyBible,
        }),
        signal: controller.signal,
      });

      if (isStaleContext(conversationId)) {
        clearDeferredStaleState();
        return;
      }

      if (!res.ok) {
        const msg =
          res.status === 503
            ? t("novelcrafterQuickCheckErrorUnavailable")
            : t("novelcrafterQuickCheckErrorGeneric");
        logger.error("[useChapterQuickCheck] HTTP error:", { status: res.status });
        setError(msg);
        toast.error(msg);
        return;
      }

      const json = (await res.json()) as { success?: boolean; data?: ChapterQuickCheckResult };
      if (isStaleContext(conversationId)) {
        clearDeferredStaleState();
        return;
      }

      if (!json?.success || !json.data) {
        const msg = t("novelcrafterQuickCheckErrorGeneric");
        setError(msg);
        toast.error(msg);
        return;
      }

      setResult(json.data);
      setCheckedChapterId(startedChapterId);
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
      logger.error("[useChapterQuickCheck] Request failed:", err);
      const msg = t("novelcrafterQuickCheckErrorGeneric");
      setError(msg);
      toast.error(msg);
    } finally {
      if (requestIdRef.current === reqId) {
        pendingDraftPromotionRef.current = false;
        if (!isUnmountedRef.current) {
          setIsLoading(false);
        }
      }
    }
  }, [
    activeChapter.content,
    activeChapter.id,
    activeChapter.title,
    canRun,
    ensureStoryConversation,
    selectedConversationId,
    storyBible,
    t,
  ]);

  return {
    canRun,
    isLoading,
    result,
    error,
    checkedChapterId,
    runQuickCheck,
  };
}
