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

  useEffect(() => {
    isUnmountedRef.current = false;
    return () => {
      isUnmountedRef.current = true;
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  // Reset cached check when switching chapters so stale results never show for another chapter
  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    requestIdRef.current += 1;
    setResult(null);
    setError(null);
    setIsLoading(false);
    setCheckedChapterId(null);
  }, [activeChapter.id]);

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

    setIsLoading(true);
    setError(null);

    try {
      const conversationId = selectedConversationId || (await ensureStoryConversation());
      if (isUnmountedRef.current || requestIdRef.current !== reqId || controller.signal.aborted) {
        return;
      }

      if (!conversationId) {
        const msg = t("novelcrafterQuickCheckErrorGeneric");
        setError(msg);
        toast.error(msg);
        return;
      }

      const res = await fetch("/api/novelcrafter/quick-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          conversationId,
          chapterId: activeChapter.id,
          chapterTitle: activeChapter.title,
          chapterContent: activeChapter.content,
          storyBible,
        }),
        signal: controller.signal,
      });

      if (isUnmountedRef.current || requestIdRef.current !== reqId || controller.signal.aborted) {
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
      if (isUnmountedRef.current || requestIdRef.current !== reqId || controller.signal.aborted) {
        return;
      }

      if (!json?.success || !json.data) {
        const msg = t("novelcrafterQuickCheckErrorGeneric");
        setError(msg);
        toast.error(msg);
        return;
      }

      setResult(json.data);
      setCheckedChapterId(activeChapter.id);
    } catch (err: unknown) {
      const errName = err instanceof Error ? err.name : "";
      if (errName === "AbortError" || controller.signal.aborted || isUnmountedRef.current) {
        return;
      }
      if (requestIdRef.current !== reqId) return;
      logger.error("[useChapterQuickCheck] Request failed:", err);
      const msg = t("novelcrafterQuickCheckErrorGeneric");
      setError(msg);
      toast.error(msg);
    } finally {
      if (!isUnmountedRef.current && requestIdRef.current === reqId) {
        setIsLoading(false);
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
