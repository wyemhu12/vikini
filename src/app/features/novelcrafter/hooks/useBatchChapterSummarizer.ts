// /app/features/novelcrafter/hooks/useBatchChapterSummarizer.ts
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  NovelcrafterChapter,
  NovelcrafterRoutingConfig,
  StoryBible,
} from "@/lib/features/novelcrafter/types";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { runNovelcrafterWizardStream } from "../utils/storyWizardStream";

const batchSumLogger = logger.withContext("useBatchChapterSummarizer");

export interface BatchSummarizeProgress {
  done: number;
  total: number;
  currentTitle: string;
}

export interface UseBatchChapterSummarizerOptions {
  storyId: string | null;
  ensureStoryConversation?: () => Promise<string | null>;
  chapters: readonly NovelcrafterChapter[];
  storyBible: StoryBible;
  selectedModel: string;
  allowedModelIds?: ReadonlySet<string>;
  routing: NovelcrafterRoutingConfig;
  onUpdateChapter: (chapterId: string, patch: Partial<NovelcrafterChapter>) => void;
}

export function useBatchChapterSummarizer({
  storyId,
  ensureStoryConversation,
  chapters,
  storyBible,
  selectedModel,
  allowedModelIds,
  routing,
  onUpdateChapter,
}: UseBatchChapterSummarizerOptions) {
  const { t } = useLanguage();
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState<BatchSummarizeProgress | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    if (mountedRef.current) {
      setIsRunning(false);
      setProgress(null);
    }
  }, []);

  const summarizeMissing = useCallback(
    async (chapterIds: readonly string[]) => {
      if (isRunning || chapterIds.length === 0) return;

      const idSet = new Set(chapterIds);
      const targets = chapters.filter(
        (ch) => idSet.has(ch.id) && !(ch.summary ?? "").trim() && ch.content.trim().length > 0
      );
      if (targets.length === 0) return;

      const ac = new AbortController();
      abortRef.current = ac;
      setIsRunning(true);
      setProgress({ done: 0, total: targets.length, currentTitle: targets[0].title });

      let summarizedCount = 0;
      try {
        const conversationId = storyId || (await ensureStoryConversation?.());
        if (!conversationId || ac.signal.aborted || !mountedRef.current) return;

        for (let i = 0; i < targets.length; i += 1) {
          if (ac.signal.aborted || !mountedRef.current) return;
          const ch = targets[i];
          setProgress({ done: i, total: targets.length, currentTitle: ch.title });

          const summary = await runNovelcrafterWizardStream({
            conversationId,
            model: selectedModel,
            allowedModelIds,
            routing,
            storyBible,
            feature: "bible",
            bibleTarget: "chapter_summary",
            chapterTitle: ch.title,
            chapterScenes: ch.scenes,
            chapterProse: ch.content,
            emptyStreamErrorMessage: t("novelcrafterEmptyStreamError"),
            streamErrorFallbackMessage: t("novelcrafterStreamErrorFallback"),
            signal: ac.signal,
          });

          if (ac.signal.aborted || !mountedRef.current) return;
          if (summary.trim()) {
            onUpdateChapter(ch.id, { summary: summary.trim() });
            summarizedCount += 1;
          }
          setProgress({ done: i + 1, total: targets.length, currentTitle: ch.title });
        }

        if (summarizedCount > 0 && mountedRef.current) {
          toast.success(t("ncBatchSummarizeDone").replace("{count}", String(summarizedCount)));
        }
      } catch (err: unknown) {
        if (ac.signal.aborted || !mountedRef.current) return;
        batchSumLogger.error("Batch summarize failed:", err);
        toast.error(t("ncBeatAutoSummarizeFailed"));
      } finally {
        if (abortRef.current === ac) abortRef.current = null;
        if (mountedRef.current) {
          setIsRunning(false);
          setProgress(null);
        }
      }
    },
    [
      allowedModelIds,
      chapters,
      ensureStoryConversation,
      isRunning,
      onUpdateChapter,
      routing,
      selectedModel,
      storyBible,
      storyId,
      t,
    ]
  );

  return {
    isRunning,
    progress,
    summarizeMissing,
    stop,
  };
}
