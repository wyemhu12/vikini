"use client";

import { useCallback } from "react";
import { logger } from "@/lib/utils/logger";
import {
  appendUserMessageWithTruncate,
  clearStreamRuntimeState,
  isExecutionAborted,
  readStoredThinkingLevelPreference,
  recordStreamExecutionError,
  requestChatStream,
  resetStreamExecutionRefs,
  type CoreSendOptions,
  type StreamError,
} from "@/lib/features/chat/streamProtocol";
import {
  createInitialStreamActivity,
  type StreamActivity,
} from "@/lib/features/chat/streamActivity";
import { useChatStreamStore } from "@/lib/features/chat/chatStreamStore";
import { toast } from "@/lib/store/toastStore";
import { createStreamPerfTracker } from "@/lib/utils/cwvTelemetry";
import { resolveStreamErrorMessage } from "../StreamErrorBanner";
import { ensureStreamConversation } from "./chatStreamConversationHelper";
import { readStoredStrataSampling } from "./useStrataSampling";
import type { UseChatStreamExecutionParams } from "./chatStreamHookTypes";

export type { UseChatStreamExecutionParams };

export function useChatStreamExecution(params: UseChatStreamExecutionParams) {
  const {
    isAuthed,
    creatingConversation,
    selectedConversationId,
    input,
    autoRouteEnabled,
    setSelectedConversationId,
    createConversation,
    onStreamError,
    abortControllerRef,
    activeConvIdRef,
    prevConversationIdRef,
    messagesRef,
    isUnmountedRef,
    abortMessageLoad,
    currentClientMessageIdRef,
    currentTruncateClientMessageIdRef,
    localSourcesRef,
    localRagSourcesRef,
    localUrlContextRef,
    hasStreamErrorRef,
    lastStreamErrorRef,
    accumulatedAssistantRef,
    accumulatedThinkingRef,
    emptyAnswerReasonRef,
    streamingAutoRouteRef,
    localGeneratedImagesRef,
    setInput,
    setCreatingConversation,
    setIsStreaming,
    setRegenerating,
    setMessages,
    setStreamingAssistant,
    setStreamingAutoRoute,
    setStreamingGeneratedImages,
    setStreamingThinking,
    setStreamingLocalProgress,
    setStreamingActivity,
    setStreamingSources,
    setStreamingRagSources,
    setStreamingUrlContext,
    setStreamError,
    stopTypewriter,
    resetTypewriterBuffer,
    resetThinkingStats,
    finalizeAssistantMessage,
    reloadMessagesAfterStream,
    processStreamResponse,
    perfTrackerRef,
    t,
  } = params;

  const clearStreamBuffers = useCallback(
    (
      assistantValue: string | null,
      activityValue: StreamActivity | null = null,
      stopWriter = false
    ) => {
      if (stopWriter) {
        stopTypewriter(false);
        resetTypewriterBuffer();
        if (streamingAutoRouteRef) streamingAutoRouteRef.current = null;
        if (localGeneratedImagesRef) localGeneratedImagesRef.current = [];
      }
      clearStreamRuntimeState({
        assistantValue,
        activityValue,
        resetThinkingStats,
        setStreamingLocalProgress,
        setStreamingActivity,
        setStreamingAssistant,
        setStreamingThinking,
        setStreamingSources,
        setStreamingRagSources,
        setStreamingUrlContext,
        setStreamingAutoRoute,
        setStreamingGeneratedImages,
      });
    },
    [
      localGeneratedImagesRef,
      resetThinkingStats,
      resetTypewriterBuffer,
      setStreamingActivity,
      setStreamingAssistant,
      setStreamingAutoRoute,
      setStreamingGeneratedImages,
      setStreamingLocalProgress,
      setStreamingRagSources,
      setStreamingSources,
      setStreamingThinking,
      setStreamingUrlContext,
      stopTypewriter,
      streamingAutoRouteRef,
    ]
  );

  const cancelStream = useCallback(
    (commitPartial = false) => {
      const targetConvId = activeConvIdRef.current || selectedConversationId;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      useChatStreamStore.getState().setStreamStatus("stopped");

      if (commitPartial) {
        perfTrackerRef?.current?.finish("aborted");
        if (perfTrackerRef) perfTrackerRef.current = null;
        const syncPromise = finalizeAssistantMessage("aborted", targetConvId);
        if (targetConvId) {
          void syncPromise.then(() => {
            if (!isUnmountedRef.current && activeConvIdRef.current === targetConvId) {
              void reloadMessagesAfterStream(targetConvId);
            }
          });
        }
      } else {
        perfTrackerRef?.current?.finish("aborted");
        if (perfTrackerRef) perfTrackerRef.current = null;
        clearStreamBuffers(null, null, true);
        setIsStreaming(false);
        setRegenerating(false);
      }
    },
    [
      abortControllerRef,
      activeConvIdRef,
      clearStreamBuffers,
      finalizeAssistantMessage,
      isUnmountedRef,
      perfTrackerRef,
      reloadMessagesAfterStream,
      selectedConversationId,
      setIsStreaming,
      setRegenerating,
    ]
  );

  const coreSend = useCallback(
    async (text: string, options: CoreSendOptions = {}) => {
      if (!isAuthed || creatingConversation || !text.trim()) return;

      const { truncateFromIndex, fileIds } = options;
      const signal = resetStreamExecutionRefs(
        {
          abortControllerRef,
          currentClientMessageIdRef,
          currentTruncateClientMessageIdRef,
          localSourcesRef,
          localRagSourcesRef,
          localUrlContextRef,
          hasStreamErrorRef,
          lastStreamErrorRef,
          accumulatedAssistantRef,
          accumulatedThinkingRef,
          emptyAnswerReasonRef,
          streamingAutoRouteRef,
          localGeneratedImagesRef,
        },
        options.truncateClientMessageId
      );
      const controller = abortControllerRef.current;
      if (!controller) return;
      abortMessageLoad();

      let convId: string | null = selectedConversationId;
      let didPrepareMessages = false;
      let didStartStream = false;
      let preSendMessages = messagesRef.current;
      setIsStreaming(true);
      useChatStreamStore.getState().setStreamStatus("streaming");

      if (perfTrackerRef) {
        perfTrackerRef.current = createStreamPerfTracker();
        perfTrackerRef.current.markRequestStart();
      }

      const rollbackPreStream = () => {
        if (perfTrackerRef) {
          perfTrackerRef.current?.finish("error");
          perfTrackerRef.current = null;
        }
        if (isUnmountedRef.current) return;
        clearStreamBuffers(null, null, true);
        useChatStreamStore.getState().setStreamStatus("error");
        setMessages(preSendMessages);
        if (!options.regenerate && !options.skipUserAppend && !options.skipRestoreInput) {
          setInput((cur) => (cur ? cur : text));
        }
      };

      const reportError = (error: StreamError) => {
        recordStreamExecutionError({
          error,
          hasStreamErrorRef,
          lastStreamErrorRef,
          setStreamError,
          onStreamError,
          notifyError: (err) => toast.error(resolveStreamErrorMessage(err, t)),
        });
      };

      try {
        convId = await ensureStreamConversation({
          controller,
          selectedConversationId,
          activeConvIdRef,
          prevConversationIdRef,
          isUnmountedRef,
          abortControllerRef,
          setCreatingConversation,
          setSelectedConversationId,
          createConversation,
        });
        if (isExecutionAborted(isUnmountedRef, abortControllerRef, controller)) return;
        if (!convId && createConversation) {
          useChatStreamStore.getState().setStreamStatus("idle");
          return;
        }

        preSendMessages = messagesRef.current;
        didPrepareMessages = true;
        setInput("");
        clearStreamBuffers("", createInitialStreamActivity());

        if (typeof truncateFromIndex === "number") {
          setMessages((prev) => prev.slice(0, truncateFromIndex));
        }
        if (!options.skipUserAppend) {
          setMessages((prev) =>
            appendUserMessageWithTruncate(prev, text, { truncateFromIndex, fileIds })
          );
        }

        const thinkingLevel = readStoredThinkingLevelPreference();
        const streamResult = await requestChatStream({
          conversationId: convId,
          content: text,
          clientMessageId: currentClientMessageIdRef.current,
          truncateMessageId: options.truncateMessageId,
          truncateClientMessageId: options.truncateClientMessageId,
          regenerate: Boolean(options.regenerate),
          skipSaveUserMessage: options.skipSaveUserMessage,
          thinkingLevel,
          strataSampling: readStoredStrataSampling(
            Boolean(thinkingLevel && thinkingLevel !== "off")
          ),
          fileIds,
          autoRoute: autoRouteEnabled,
          signal,
        });
        if (isExecutionAborted(isUnmountedRef, abortControllerRef, controller)) return;

        if (!streamResult.ok) {
          reportError(streamResult.error);
          rollbackPreStream();
          return;
        }

        didStartStream = true;
        await processStreamResponse(streamResult.reader, { current: [] }, { current: [] });
        stopTypewriter(true);

        await new Promise((resolve) => setTimeout(resolve, 30));
        if (isExecutionAborted(isUnmountedRef, abortControllerRef, controller)) return;

        const effectiveConvId = activeConvIdRef.current || convId;
        const finalStatus = hasStreamErrorRef.current ? "error" : "complete";
        useChatStreamStore
          .getState()
          .setStreamStatus(hasStreamErrorRef.current ? "error" : "completed");
        perfTrackerRef?.current?.finish(finalStatus);
        if (perfTrackerRef) perfTrackerRef.current = null;
        await finalizeAssistantMessage(finalStatus, effectiveConvId);
        await reloadMessagesAfterStream(effectiveConvId);
      } catch (e: unknown) {
        perfTrackerRef?.current?.finish("error");
        if (perfTrackerRef) perfTrackerRef.current = null;
        const errName = e instanceof Error ? e.name : (e as { name?: string } | null)?.name;
        if (
          errName !== "AbortError" &&
          !isExecutionAborted(isUnmountedRef, abortControllerRef, controller)
        ) {
          logger.error("Stream error:", e);
          useChatStreamStore.getState().setStreamStatus("error");
          if (!hasStreamErrorRef.current) {
            reportError({ message: t("streamNetworkError"), code: "NETWORK_ERROR" });
          }
          if (didPrepareMessages) {
            if (didStartStream) {
              void finalizeAssistantMessage("error", activeConvIdRef.current || convId);
            } else {
              rollbackPreStream();
            }
          }
        }
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
          if (!isUnmountedRef.current) setIsStreaming(false);
        }
      }
    },
    [
      abortControllerRef,
      abortMessageLoad,
      accumulatedAssistantRef,
      accumulatedThinkingRef,
      activeConvIdRef,
      autoRouteEnabled,
      clearStreamBuffers,
      createConversation,
      creatingConversation,
      currentClientMessageIdRef,
      currentTruncateClientMessageIdRef,
      emptyAnswerReasonRef,
      finalizeAssistantMessage,
      hasStreamErrorRef,
      isAuthed,
      isUnmountedRef,
      lastStreamErrorRef,
      localGeneratedImagesRef,
      localRagSourcesRef,
      localSourcesRef,
      localUrlContextRef,
      messagesRef,
      onStreamError,
      perfTrackerRef,
      prevConversationIdRef,
      processStreamResponse,
      reloadMessagesAfterStream,
      selectedConversationId,
      setCreatingConversation,
      setInput,
      setIsStreaming,
      setMessages,
      setSelectedConversationId,
      setStreamError,
      stopTypewriter,
      streamingAutoRouteRef,
      t,
    ]
  );

  const handleSend = useCallback(
    (text?: string, fileIds?: string[]) => {
      void coreSend(text ?? input, fileIds ? { fileIds } : {});
    },
    [coreSend, input]
  );

  const handleStop = useCallback(() => cancelStream(true), [cancelStream]);

  return { cancelStream, coreSend, handleSend, handleStop };
}
