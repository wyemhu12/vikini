// /app/features/novelcrafter/hooks/useBeatByBeatDrafter.ts
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { parseSceneBeats } from "@/lib/features/novelcrafter/chapterOutline";
import {
  buildSingleBeatWriteInstruction,
  computeBeatWordTarget,
  shouldAutoSummarizeAfterDraft,
} from "@/lib/features/novelcrafter/beatDrafter";
import { countChapterWords } from "@/lib/features/novelcrafter/draftReconciler";
import type {
  NovelcrafterChapter,
  NovelcrafterRoutingConfig,
  StoryBible,
} from "@/lib/features/novelcrafter/types";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { runNovelcrafterWizardStream } from "../utils/storyWizardStream";

const beatLogger = logger.withContext("useBeatByBeatDrafter");

export interface UseBeatByBeatDrafterOptions {
  storyId: string | null;
  ensureStoryConversation?: () => Promise<string | null>;
  chapter: NovelcrafterChapter;
  storyBible: StoryBible;
  selectedModel: string;
  allowedModelIds?: ReadonlySet<string>;
  routing: NovelcrafterRoutingConfig;
  previousChapterProseTail?: string;
  previousChapterSummaries?: string;
  getFreshChapterProse: () => string;
  onUpdateChapter: (chapterId: string, patch: Partial<NovelcrafterChapter>) => void;
  onBumpExternalSyncRevision: () => void;
  onCreateSnapshot?: (chapterId: string, label?: string) => void;
  disabled?: boolean;
}

export function useBeatByBeatDrafter({
  storyId,
  ensureStoryConversation,
  chapter,
  storyBible,
  selectedModel,
  allowedModelIds,
  routing,
  previousChapterProseTail = "",
  previousChapterSummaries = "",
  getFreshChapterProse,
  onUpdateChapter,
  onBumpExternalSyncRevision,
  onCreateSnapshot,
  disabled = false,
}: UseBeatByBeatDrafterOptions) {
  const { t } = useLanguage();
  const [isRunning, setIsRunning] = useState(false);
  const [runMode, setRunMode] = useState<"single" | "auto_all" | null>(null);
  const [activeBeatIndex, setActiveBeatIndex] = useState<number | null>(null);
  const [completedBeatsByChapter, setCompletedBeatsByChapter] = useState<Record<string, number>>(
    {}
  );
  const [autoSummarize, setAutoSummarize] = useState(true);
  const [isAutoSummarizing, setIsAutoSummarizing] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const activeChapterIdRef = useRef(chapter.id);
  const activeStoryIdRef = useRef(storyId);

  activeChapterIdRef.current = chapter.id;
  activeStoryIdRef.current = storyId;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    // Abort active beat run if user switches chapter/story
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [storyId, chapter.id]);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    if (mountedRef.current) {
      setIsRunning(false);
      setRunMode(null);
      setActiveBeatIndex(null);
      setIsAutoSummarizing(false);
    }
  }, []);

  const markCompletedUpTo = useCallback((chapterId: string, nextCount: number) => {
    setCompletedBeatsByChapter((prev) => ({
      ...prev,
      [chapterId]: Math.max(prev[chapterId] ?? 0, nextCount),
    }));
  }, []);

  const executeBeats = useCallback(
    async (indicesToRun: number[], mode: "single" | "auto_all", scenesOverride?: string) => {
      if (disabled || isRunning || indicesToRun.length === 0) return;

      const targetChapterId = chapter.id;
      const scenesText = scenesOverride ?? chapter.scenes;
      const beats = parseSceneBeats(scenesText);
      if (beats.length === 0) return;

      const ac = new AbortController();
      abortRef.current = ac;
      setIsRunning(true);
      setRunMode(mode);

      try {
        const conversationId = storyId || (await ensureStoryConversation?.());
        if (!conversationId || ac.signal.aborted || !mountedRef.current) return;

        let workingProse = getFreshChapterProse();
        if (workingProse.trim().length > 0) {
          onCreateSnapshot?.(targetChapterId, t("ncBeatSnapshotLabel"));
        }

        const wordsPerBeat = computeBeatWordTarget(
          beats.length,
          storyBible.targetChapterWords ?? 3500
        );

        for (const beatIndex of indicesToRun) {
          if (
            ac.signal.aborted ||
            !mountedRef.current ||
            activeChapterIdRef.current !== targetChapterId
          ) {
            return;
          }
          const beatText = beats[beatIndex];
          if (!beatText) continue;

          setActiveBeatIndex(beatIndex);
          const baseProse = workingProse.trimEnd();
          const separator = baseProse.length > 0 ? "\n\n" : "";

          const instruction = buildSingleBeatWriteInstruction({
            beatIndex,
            totalBeats: beats.length,
            beatText,
            nextBeatText: beats[beatIndex + 1],
            targetWordsForBeat: wordsPerBeat,
            isLastBeat: beatIndex === beats.length - 1,
          });

          const generated = await runNovelcrafterWizardStream({
            conversationId,
            model: selectedModel,
            allowedModelIds,
            routing,
            storyBible,
            feature: "write",
            writeMode: "guided",
            writeLengthWords: wordsPerBeat,
            chapterTitle: chapter.title,
            chapterScenes: scenesText,
            chapterProse: baseProse,
            previousChapterProseTail,
            previousChapterSummaries,
            customInstruction: instruction,
            emptyStreamErrorMessage: t("novelcrafterEmptyStreamError"),
            streamErrorFallbackMessage: t("novelcrafterStreamErrorFallback"),
            signal: ac.signal,
            onToken: (acc) => {
              if (
                ac.signal.aborted ||
                !mountedRef.current ||
                activeChapterIdRef.current !== targetChapterId
              ) {
                return;
              }
              const nextProse = `${baseProse}${separator}${acc}`;
              onUpdateChapter(targetChapterId, { content: nextProse });
              onBumpExternalSyncRevision();
            },
          });

          if (
            ac.signal.aborted ||
            !mountedRef.current ||
            activeChapterIdRef.current !== targetChapterId
          ) {
            return;
          }

          if (generated.trim()) {
            workingProse = `${baseProse}${separator}${generated.trim()}`;
            onUpdateChapter(targetChapterId, { content: workingProse });
            onBumpExternalSyncRevision();
            markCompletedUpTo(targetChapterId, beatIndex + 1);
          }
        }

        // Optional auto-summarize after finishing chapter
        const finalWords = countChapterWords(workingProse);
        const targetWords = storyBible.targetChapterWords ?? 3500;
        const ranFinalBeat = indicesToRun.includes(beats.length - 1);
        if (
          autoSummarize &&
          (mode === "auto_all" || ranFinalBeat) &&
          shouldAutoSummarizeAfterDraft(finalWords, targetWords, chapter.summary) &&
          !ac.signal.aborted &&
          mountedRef.current &&
          activeChapterIdRef.current === targetChapterId
        ) {
          setIsAutoSummarizing(true);
          try {
            const summaryText = await runNovelcrafterWizardStream({
              conversationId,
              model: selectedModel,
              allowedModelIds,
              routing,
              storyBible,
              feature: "bible",
              bibleTarget: "chapter_summary",
              chapterTitle: chapter.title,
              chapterScenes: scenesText,
              chapterProse: workingProse,
              emptyStreamErrorMessage: t("novelcrafterEmptyStreamError"),
              streamErrorFallbackMessage: t("novelcrafterStreamErrorFallback"),
              signal: ac.signal,
            });
            if (
              summaryText.trim() &&
              !ac.signal.aborted &&
              mountedRef.current &&
              activeChapterIdRef.current === targetChapterId
            ) {
              onUpdateChapter(targetChapterId, { summary: summaryText.trim() });
            }
          } catch (sumErr: unknown) {
            if (!ac.signal.aborted) {
              beatLogger.warn("Auto-summarize after beat draft failed:", sumErr);
              toast.error(t("ncBeatAutoSummarizeFailed"));
            }
          } finally {
            if (mountedRef.current) setIsAutoSummarizing(false);
          }
        }

        if (mode === "auto_all" && !ac.signal.aborted && mountedRef.current) {
          toast.success(t("ncBeatDraftCompleteToast"));
        }
      } catch (err: unknown) {
        if (ac.signal.aborted || !mountedRef.current) return;
        beatLogger.error("Beat-by-beat drafting failed:", err);
        const msg =
          err instanceof Error && err.message ? err.message : t("novelcrafterStreamFailed");
        toast.error(msg);
      } finally {
        if (abortRef.current === ac) abortRef.current = null;
        if (mountedRef.current) {
          setIsRunning(false);
          setRunMode(null);
          setActiveBeatIndex(null);
          setIsAutoSummarizing(false);
        }
      }
    },
    [
      allowedModelIds,
      autoSummarize,
      chapter.id,
      chapter.scenes,
      chapter.summary,
      chapter.title,
      disabled,
      ensureStoryConversation,
      getFreshChapterProse,
      isRunning,
      markCompletedUpTo,
      onBumpExternalSyncRevision,
      onCreateSnapshot,
      onUpdateChapter,
      previousChapterProseTail,
      previousChapterSummaries,
      routing,
      selectedModel,
      storyBible,
      storyId,
      t,
    ]
  );

  const draftSingleBeat = useCallback(
    (beatIndex: number, scenesOverride?: string) =>
      executeBeats([beatIndex], "single", scenesOverride),
    [executeBeats]
  );

  const draftAllRemainingBeats = useCallback(
    (startIndex: number) => {
      const beats = parseSceneBeats(chapter.scenes);
      const indices: number[] = [];
      for (let i = Math.max(0, startIndex); i < beats.length; i += 1) {
        indices.push(i);
      }
      return executeBeats(indices, "auto_all");
    },
    [chapter.scenes, executeBeats]
  );

  return {
    isRunning,
    runMode,
    activeBeatIndex,
    completedCount: completedBeatsByChapter[chapter.id],
    autoSummarize,
    setAutoSummarize,
    isAutoSummarizing,
    draftSingleBeat,
    draftAllRemainingBeats,
    stop,
  };
}
