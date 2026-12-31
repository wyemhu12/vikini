// /app/features/novelcrafter/hooks/useNovelcrafterStream.ts
"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { toast } from "@/lib/store/toastStore";
import {
  createRafStreamBatcher,
  useNovelcrafterStreamStore,
} from "@/lib/features/novelcrafter/novelcrafterStreamStore";
import { resolveEffectiveSlotModel } from "@/lib/features/novelcrafter/aiInheritanceTable";
import { NovelcrafterStreamRunRegistry } from "@/lib/features/novelcrafter/streamRunRegistry";
import {
  createInitialStreamingMeta,
  finalizeNovelcrafterStreamRun,
  resolveNovelcrafterTargetStory,
  runNovelcrafterSseStream,
} from "../utils/novelcrafterStreamHelpers";
import type {
  StreamingCardMeta,
  StreamTerminatedPayload,
  TriggerNovelcrafterStreamParams,
  UseNovelcrafterStreamOptions,
} from "../utils/novelcrafterStreamTypes";
import { useNovelcrafterStreamGuards } from "./useNovelcrafterStreamGuards";

export type {
  TriggerNovelcrafterStreamParams,
  StreamingCardMeta,
  StreamTerminatedPayload,
  UseNovelcrafterStreamOptions,
};

export function useNovelcrafterStream(options: UseNovelcrafterStreamOptions) {
  const { selectedConversationId } = options;
  const optionsRef = useRef(options);
  useLayoutEffect(() => {
    optionsRef.current = options;
  }, [options]);

  const registryRef = useRef<NovelcrafterStreamRunRegistry | null>(null);
  if (!registryRef.current) registryRef.current = new NovelcrafterStreamRunRegistry();
  const registry = registryRef.current;
  const abortControllerRef = useRef<AbortController | null>(null);
  const prevConversationIdRef = useRef<string | null>(selectedConversationId);
  const isPromotingStoryRef = useRef(false);
  const hasNotifiedStartedRef = useRef<{
    runId: string;
    storyId: string;
    params: TriggerNovelcrafterStreamParams;
  } | null>(null);

  const [isStreaming, setIsStreaming] = useState(false);

  const { stopStream } = useNovelcrafterStreamGuards({
    selectedConversationId,
    isStreaming,
    setIsStreaming,
    registry,
    abortControllerRef,
    prevConversationIdRef,
    isPromotingStoryRef,
    hasNotifiedStartedRef,
  });

  const triggerStream = useCallback(
    async (rawParams: TriggerNovelcrafterStreamParams) => {
      const opts = optionsRef.current;
      const flushedProse = opts.getFreshChapterProse?.();
      const params: TriggerNovelcrafterStreamParams =
        flushedProse !== undefined && !rawParams.chapterProseOverride
          ? { ...rawParams, chapterProseOverride: flushedProse }
          : rawParams;
      abortControllerRef.current?.abort();
      const prevRunId = registry.getActiveRunId();
      if (prevRunId) registry.endRun(prevRunId);

      const runId = registry.startRun({
        targetStoryId: opts.selectedConversationId,
        targetChapterId: opts.activeChapterId,
        feature: params.feature,
        bibleTarget: params.bibleTarget,
        subLabel: params.subLabel,
      });
      if (!runId) return;

      const controller = new AbortController();
      abortControllerRef.current = controller;

      const effectiveSlotModel = resolveEffectiveSlotModel(
        params.feature,
        opts.selectedModel,
        opts.routing,
        opts.allowedModelIds
      ).modelId;
      const initialMeta = createInitialStreamingMeta(
        effectiveSlotModel,
        params,
        opts.activeChapterId
      );
      setIsStreaming(true);
      useNovelcrafterStreamStore.getState().beginStreamRun(runId, initialMeta);

      const targetConversationId = await resolveNovelcrafterTargetStory({
        runId,
        initialStoryId: opts.selectedConversationId,
        ensureStoryConversation: opts.ensureStoryConversation,
        registry,
        isPromotingStoryRef,
      });
      if (
        !targetConversationId ||
        controller.signal.aborted ||
        registry.getActiveRunId() !== runId
      ) {
        const createStoryFailed =
          !targetConversationId &&
          !controller.signal.aborted &&
          registry.getActiveRunId() === runId;
        if (createStoryFailed) {
          toast.error(
            opts.createStoryFailedMessage ??
              opts.streamGenericErrorMessage ??
              "Failed to create story"
          );
        }
        const completed = registry.completeRun(runId);
        if (completed.wasActive || completed.wasManuallyStopped || !registry.isBusy()) {
          setIsStreaming(false);
          useNovelcrafterStreamStore
            .getState()
            .finishStreamRun(runId, createStoryFailed ? "error" : "stopped");
        }
        const pendingStarted = hasNotifiedStartedRef.current;
        if (pendingStarted) {
          hasNotifiedStartedRef.current = null;
          opts.onStreamTerminated?.({
            storyId:
              pendingStarted.storyId || targetConversationId || opts.selectedConversationId || "",
            reason: "stopped",
            fullContent: "",
            fullThinking: "",
            resolvedModel: effectiveSlotModel,
            resolvedGemName: null,
            resolvedPersonaName: null,
            params: pendingStarted.params,
          });
        }
        return;
      }

      const batcher = createRafStreamBatcher(runId, (rId, content, thinking) => {
        if (registry.getActiveRunId() !== rId) return;
        useNovelcrafterStreamStore.getState().flushStreamSnapshot(rId, content, thinking);
        opts.onStreamTokenChunk?.({ storyId: targetConversationId, fullContent: content, params });
      });
      hasNotifiedStartedRef.current = { runId, storyId: targetConversationId, params };
      opts.onStreamStarted?.({ storyId: targetConversationId, params });

      const result = await runNovelcrafterSseStream({
        runId,
        targetConversationId,
        effectiveSlotModel,
        controller,
        options: opts,
        triggerParams: params,
        registry,
        batcher,
      });

      finalizeNovelcrafterStreamRun({
        runId,
        targetConversationId,
        controller,
        registry,
        batcher,
        options: opts,
        triggerParams: params,
        result,
        setIsStreaming,
        onClearStarted: () => {
          if (hasNotifiedStartedRef.current?.runId === runId) {
            hasNotifiedStartedRef.current = null;
          }
        },
      });
    },
    [registry]
  );

  return {
    isStreaming,
    triggerStream,
    stopStream,
  };
}
