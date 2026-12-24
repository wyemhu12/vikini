// /app/features/novelcrafter/hooks/usePromptTestRun.ts
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type { NovelcrafterContextNode } from "@/lib/features/novelcrafter/contextNodes";
import type { NovelcrafterPromptActionKey } from "@/lib/features/novelcrafter/promptActions";
import { buildPromptTestRunRequest } from "@/lib/features/novelcrafter/promptTestRunRequest";
import {
  ensurePromptStudioHydrated,
  usePromptStudioStore,
} from "@/lib/features/novelcrafter/promptStudioStore";
import type {
  NovelcrafterChapter,
  NovelcrafterRoutingConfig,
  StoryBible,
} from "@/lib/features/novelcrafter/types";
import {
  parseNovelcrafterSseFrame,
  readNovelcrafterSseStream,
} from "../utils/novelcrafterSseParser";
import { parseStreamHttpError } from "../utils/novelcrafterStreamHelpers";

export interface PromptTestRunContext {
  conversationId: string | null;
  ensureStoryConversation: () => Promise<string | null>;
  selectedModel: string;
  allowedModelIds?: ReadonlySet<string>;
  routing: NovelcrafterRoutingConfig;
  storyBible: StoryBible;
  activeChapter: NovelcrafterChapter;
  chapters: readonly NovelcrafterChapter[];
  previousChapterProseTail?: string;
  previousChapterSummaries?: string;
}

export function usePromptTestRun(context?: PromptTestRunContext) {
  const { t } = useLanguage();
  const [isRunning, setIsRunning] = useState(false);
  const [outputText, setOutputText] = useState("");
  const [usedSampleFallback, setUsedSampleFallback] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const stopTestRun = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsRunning(false);
  }, []);

  const resetTestRun = useCallback(() => {
    stopTestRun();
    setOutputText("");
    setUsedSampleFallback(false);
    setErrorMessage(null);
  }, [stopTestRun]);

  useEffect(() => stopTestRun, [stopTestRun]);

  const runTest = useCallback(
    async (params: {
      actionKey: NovelcrafterPromptActionKey;
      draftDirective: string;
      draftNodes: readonly NovelcrafterContextNode[];
    }) => {
      if (!context) return;
      stopTestRun();
      const controller = new AbortController();
      abortRef.current = controller;

      setIsRunning(true);
      setOutputText("");
      setErrorMessage(null);

      try {
        const storyId = context.conversationId || (await context.ensureStoryConversation());
        if (!storyId || controller.signal.aborted) {
          setIsRunning(false);
          return;
        }

        await ensurePromptStudioHydrated();
        if (controller.signal.aborted) {
          setIsRunning(false);
          return;
        }
        const built = buildPromptTestRunRequest({
          actionKey: params.actionKey,
          draftDirective: params.draftDirective,
          draftNodes: params.draftNodes,
          conversationId: storyId,
          selectedModel: context.selectedModel,
          allowedModelIds: context.allowedModelIds,
          routing: context.routing,
          storyBible: context.storyBible,
          activeChapter: context.activeChapter,
          chapters: context.chapters,
          previousChapterProseTail: context.previousChapterProseTail,
          previousChapterSummaries: context.previousChapterSummaries,
          aiOutputLanguage: usePromptStudioStore.getState().settings.aiOutputLanguage,
        });
        setUsedSampleFallback(built.usedSampleFallback);

        const res = await fetch("/api/novelcrafter/stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify(built.body),
        });
        if (!res.ok || !res.body) {
          throw new Error(await parseStreamHttpError(res));
        }

        let acc = "";
        await readNovelcrafterSseStream(res.body, (frameText) => {
          if (controller.signal.aborted) return;
          const parsed = parseNovelcrafterSseFrame(frameText);
          if (!parsed) return;
          if (parsed.eventType === "token" && typeof parsed.parsedData.t === "string") {
            acc += parsed.parsedData.t;
            setOutputText(acc);
          } else if (parsed.eventType === "error") {
            throw new Error(
              typeof parsed.parsedData.message === "string"
                ? parsed.parsedData.message
                : t("novelcrafterPromptTestRunFailed")
            );
          }
        });
      } catch (err: unknown) {
        if (!controller.signal.aborted) {
          setErrorMessage(
            err instanceof Error ? err.message : t("novelcrafterPromptTestRunFailed")
          );
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setIsRunning(false);
        }
      }
    },
    [context, stopTestRun, t]
  );

  return {
    canTestRun: Boolean(context),
    isRunning,
    outputText,
    usedSampleFallback,
    errorMessage,
    runTest,
    stopTestRun,
    resetTestRun,
  };
}
