// /app/features/novelcrafter/hooks/useWorkshopChatStream.ts
"use client";

import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import { resolveEffectiveSlotModel } from "@/lib/features/novelcrafter/aiInheritanceTable";
import {
  ensurePromptStudioHydrated,
  usePromptStudioStore,
} from "@/lib/features/novelcrafter/promptStudioStore";
import {
  MAX_WORKSHOP_MESSAGE_CHARS,
  MAX_WORKSHOP_THINKING_CHARS,
  type WorkshopChatMessage,
} from "@/lib/features/novelcrafter/codexSchemas";
import {
  MAX_WORKSHOP_HISTORY_TURNS,
  type WorkshopContextSelection,
} from "@/lib/features/novelcrafter/workshopChatPrompt";
import { createRafStreamBatcher } from "@/lib/features/novelcrafter/novelcrafterStreamStore";
import type { StoryScopedState } from "@/lib/features/novelcrafter/streamTargetGuard";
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

const workshopLogger = logger.withContext("useWorkshopChatStream");

export interface UseWorkshopChatStreamOptions {
  selectedConversationId: string | null;
  ensureStoryConversation: () => Promise<string | null>;
  latestStateRef: MutableRefObject<StoryScopedState>;
  selectedModel: string;
  allowedModelIds?: ReadonlySet<string>;
  routing: NovelcrafterRoutingConfig;
  storyBible: StoryBible;
  chapters: readonly NovelcrafterChapter[];
  activeChapter: NovelcrafterChapter;
  previousChapterSummaries: string;
  existingMessages: readonly WorkshopChatMessage[];
  onAppendMessage: (message: WorkshopChatMessage) => void;
  streamGenericErrorMessage?: string;
  getFreshChapterProse?: () => string;
}

export function buildWorkshopFullOutlineText(chapters: readonly NovelcrafterChapter[]): string {
  return chapters
    .map((ch, idx) => {
      const prefix = ch.actTitle?.trim() ? `[${ch.actTitle.trim()}] ` : "";
      const summary = ch.summary?.trim() ? `\nSummary: ${ch.summary.trim()}` : "";
      const scenes = ch.scenes.trim() ? `\n${ch.scenes.trim()}` : "";
      return `${idx + 1}. ${prefix}${ch.title}${summary}${scenes}`;
    })
    .join("\n\n")
    .slice(0, 50_000);
}

export interface SendWorkshopMessageOptions {
  contextSummary?: string[];
  overrideExistingMessages?: readonly WorkshopChatMessage[];
  skipAppendUserMessage?: boolean;
  onAppendOverride?: (message: WorkshopChatMessage) => void;
}

export function useWorkshopChatStream(options: UseWorkshopChatStreamOptions) {
  const { selectedConversationId } = options;
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [streamingThinking, setStreamingThinking] = useState("");

  const abortControllerRef = useRef<AbortController | null>(null);
  const activeRunTokenRef = useRef(0);
  const activeBatcherRef = useRef<ReturnType<typeof createRafStreamBatcher> | null>(null);
  const prevStoryIdRef = useRef<string | null>(selectedConversationId);
  const isPromotingStoryRef = useRef(false);
  const promotedStoryIdRef = useRef<string | null>(null);

  const stopStream = useCallback(() => {
    activeRunTokenRef.current += 1;
    if (activeBatcherRef.current) {
      activeBatcherRef.current.cancel();
      activeBatcherRef.current = null;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsStreaming(false);
    setStreamingText("");
    setStreamingThinking("");
  }, []);

  useEffect(() => {
    const prevStoryId = prevStoryIdRef.current;
    if (prevStoryId !== selectedConversationId) {
      prevStoryIdRef.current = selectedConversationId;
      const isDraftPromotion =
        prevStoryId === null &&
        selectedConversationId !== null &&
        (isPromotingStoryRef.current || promotedStoryIdRef.current === selectedConversationId);
      if (promotedStoryIdRef.current === selectedConversationId) {
        promotedStoryIdRef.current = null;
      }
      if (!isDraftPromotion) {
        stopStream();
      }
    }
  }, [selectedConversationId, stopStream]);

  useEffect(() => stopStream, [stopStream]);

  const sendMessage = useCallback(
    async (
      rawText: string,
      contextSelection: WorkshopContextSelection,
      sendOpts?: SendWorkshopMessageOptions
    ): Promise<boolean> => {
      const cleanText = rawText.trim().slice(0, MAX_WORKSHOP_MESSAGE_CHARS);
      if (!cleanText || abortControllerRef.current) return false;

      const opts = optionsRef.current;
      const runToken = activeRunTokenRef.current + 1;
      activeRunTokenRef.current = runToken;
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setIsStreaming(true);
      setStreamingText("");
      setStreamingThinking("");

      const freshChapterProse = contextSelection.includeCurrentChapter
        ? (opts.getFreshChapterProse?.() ?? opts.activeChapter.content)
        : "";

      let targetStoryId = opts.selectedConversationId;
      if (!targetStoryId) {
        isPromotingStoryRef.current = true;
        promotedStoryIdRef.current = null;
        try {
          targetStoryId = await opts.ensureStoryConversation();
          if (targetStoryId && prevStoryIdRef.current === null) {
            promotedStoryIdRef.current = targetStoryId;
          }
        } catch (err: unknown) {
          workshopLogger.error("ensureStoryConversation failed:", err);
          targetStoryId = null;
        } finally {
          isPromotingStoryRef.current = false;
        }
      }

      if (!targetStoryId || controller.signal.aborted || activeRunTokenRef.current !== runToken) {
        if (!targetStoryId && !controller.signal.aborted) {
          toast.error(opts.streamGenericErrorMessage ?? "Workshop Chat failed");
        }
        if (activeRunTokenRef.current === runToken) {
          abortControllerRef.current = null;
          setIsStreaming(false);
        }
        return false;
      }

      const now = Date.now();
      const userMessage: WorkshopChatMessage = {
        id: `wc-u-${now}-${Math.random().toString(36).slice(2, 6)}`,
        role: "user",
        content: cleanText,
        ...(sendOpts?.contextSummary && sendOpts.contextSummary.length > 0
          ? { contextSummary: sendOpts.contextSummary.slice(0, 10) }
          : {}),
        createdAt: now,
      };

      const isStillSameStory = () => {
        const latestOpts = optionsRef.current;
        const activeOwner = latestOpts.latestStateRef.current.ownerStoryId;
        const selectedMatch =
          latestOpts.selectedConversationId === null ||
          latestOpts.selectedConversationId === targetStoryId;
        const ownerMatch = activeOwner === null || activeOwner === targetStoryId;
        return (
          activeRunTokenRef.current === runToken &&
          !controller.signal.aborted &&
          selectedMatch &&
          ownerMatch
        );
      };

      if (!isStillSameStory()) {
        abortControllerRef.current = null;
        setIsStreaming(false);
        return false;
      }

      const appendTarget = sendOpts?.onAppendOverride ?? opts.onAppendMessage;
      if (!sendOpts?.skipAppendUserMessage) {
        appendTarget(userMessage);
      }

      const baseHistory = sendOpts?.overrideExistingMessages ?? opts.existingMessages;
      const historySource = sendOpts?.skipAppendUserMessage
        ? baseHistory
        : [...baseHistory, userMessage];
      const historyTurns = historySource
        .slice(-MAX_WORKSHOP_HISTORY_TURNS)
        .map((m) => ({ role: m.role, content: m.content }));

      const resolvedModel = resolveEffectiveSlotModel(
        "brainstorm",
        opts.selectedModel,
        opts.routing,
        opts.allowedModelIds
      ).modelId;

      let fullContent = "";
      let fullThinking = "";
      let metaModel = resolvedModel;
      let metaRoutedModel: string | undefined;
      const batcher = createRafStreamBatcher(String(runToken), (flushRunId, text, thinking) => {
        if (flushRunId !== String(activeRunTokenRef.current) || controller.signal.aborted) return;
        setStreamingText(text);
        setStreamingThinking(thinking);
      });
      activeBatcherRef.current = batcher;

      try {
        await ensurePromptStudioHydrated();
        if (!isStillSameStory()) {
          batcher.cancel();
          if (activeBatcherRef.current === batcher) activeBatcherRef.current = null;
          abortControllerRef.current = null;
          setIsStreaming(false);
          return false;
        }
        const aiOutputLanguage = usePromptStudioStore.getState().settings.aiOutputLanguage;
        const res = await fetch("/api/novelcrafter/workshop-chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            conversationId: targetStoryId,
            model: resolvedModel,
            routing: opts.routing,
            messages: historyTurns,
            storyBible: opts.storyBible,
            activeChapterId: opts.activeChapter.id,
            chapterIdsOrder: opts.chapters.map((c) => c.id),
            chapterTitle: opts.activeChapter.title,
            chapterProse: freshChapterProse,
            chapterScenes: contextSelection.includeCurrentChapter ? opts.activeChapter.scenes : "",
            previousChapterSummaries: contextSelection.includePreviousSummaries
              ? opts.previousChapterSummaries
              : "",
            fullOutlineText: contextSelection.includeFullOutline
              ? buildWorkshopFullOutlineText(opts.chapters)
              : "",
            contextSelection,
            aiOutputLanguage,
          }),
        });

        if (!res.ok || !res.body) {
          throw new Error(await parseStreamHttpError(res));
        }

        await readNovelcrafterSseStream(res.body, (frameText) => {
          if (!isStillSameStory()) return;
          const parsed = parseNovelcrafterSseFrame(frameText);
          if (!parsed) return;
          const { eventType, parsedData } = parsed;
          if (eventType === "meta") {
            if (typeof parsedData.model === "string" && parsedData.model) {
              metaModel = parsedData.model;
            }
            if (typeof parsedData.routedModel === "string" && parsedData.routedModel.trim()) {
              metaRoutedModel = parsedData.routedModel.trim();
            }
          } else if (eventType === "thinking" && typeof parsedData.t === "string") {
            fullThinking += parsedData.t;
            batcher.scheduleUpdate(fullContent, fullThinking);
          } else if (eventType === "token" && typeof parsedData.t === "string") {
            fullContent += parsedData.t;
            batcher.scheduleUpdate(fullContent, fullThinking);
          } else if (eventType === "error") {
            throw new Error(
              typeof parsedData.message === "string"
                ? parsedData.message
                : (opts.streamGenericErrorMessage ?? "Workshop Chat failed")
            );
          }
        });

        if (isStillSameStory()) {
          batcher.flushNow();
        } else {
          batcher.cancel();
        }

        if (isStillSameStory() && fullContent.trim()) {
          const replyAt = Math.max(Date.now(), now + 1);
          appendTarget({
            id: `wc-a-${replyAt}-${Math.random().toString(36).slice(2, 6)}`,
            role: "assistant",
            content: fullContent.trim().slice(0, MAX_WORKSHOP_MESSAGE_CHARS),
            ...(fullThinking.trim()
              ? { thinking: fullThinking.trim().slice(0, MAX_WORKSHOP_THINKING_CHARS) }
              : {}),
            model: metaModel,
            ...(metaRoutedModel ? { routedModel: metaRoutedModel } : {}),
            createdAt: replyAt,
          });
        }
        return true;
      } catch (err: unknown) {
        batcher.cancel();
        if (!controller.signal.aborted && isStillSameStory()) {
          const msg =
            err instanceof Error
              ? err.message
              : (opts.streamGenericErrorMessage ?? "Workshop Chat failed");
          workshopLogger.error("Workshop chat stream error:", msg);
          toast.error(msg);
        }
        return false;
      } finally {
        batcher.cancel();
        if (activeBatcherRef.current === batcher) {
          activeBatcherRef.current = null;
        }
        if (activeRunTokenRef.current === runToken) {
          abortControllerRef.current = null;
          setIsStreaming(false);
          setStreamingText("");
          setStreamingThinking("");
        }
      }
    },
    []
  );

  return {
    isStreaming,
    streamingText,
    streamingThinking,
    sendMessage,
    stopStream,
  };
}
