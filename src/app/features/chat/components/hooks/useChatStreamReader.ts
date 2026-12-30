"use client";

import { useCallback } from "react";
import {
  parseSSEEvent,
  safeArray,
  splitSSEFrames,
  type ParsedSSEEvent,
  type StreamError,
} from "@/lib/features/chat/streamProtocol";
import {
  reduceStreamActivityFromMeta,
  reduceStreamActivityOnThinking,
  reduceStreamActivityOnToken,
} from "@/lib/features/chat/streamActivity";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import { createRafTextAccumulator } from "@/lib/utils/rafBatcher";
import { resolveStreamErrorMessage } from "../StreamErrorBanner";
import type { UseChatStreamReaderParams } from "./chatStreamHookTypes";

export type { UseChatStreamReaderParams };

export function useChatStreamReader(params: UseChatStreamReaderParams) {
  const {
    setSelectedConversationId,
    refreshConversations,
    renameConversationOptimistic,
    renameConversationFinal,
    onWebSearchMeta,
    onStreamError,
    activeConvIdRef,
    prevConversationIdRef,
    localSourcesRef,
    localRagSourcesRef,
    localUrlContextRef,
    hasStreamErrorRef,
    lastStreamErrorRef,
    accumulatedThinkingRef,
    emptyAnswerReasonRef,
    streamingAutoRouteRef,
    setStreamingAutoRoute,
    localGeneratedImagesRef,
    setStreamingGeneratedImages,
    setStreamingSources,
    setStreamingRagSources,
    setStreamingUrlContext,
    setStreamingThinking,
    setStreamingLocalProgress,
    setStreamingActivity,
    setStreamError,
    startTypewriter,
    appendToTypewriterBuffer,
    markThinking,
    markAnswer,
    perfTrackerRef,
    t,
  } = params;

  const handleStreamMetaEvent = useCallback(
    async (
      data: ParsedSSEEvent["data"],
      localSources: { current: unknown[] },
      localUrlContext: { current: unknown[] }
    ) => {
      if (data?.type === "conversationCreated" && data?.conversation?.id) {
        activeConvIdRef.current = data.conversation.id;
        prevConversationIdRef.current = data.conversation.id;
        setSelectedConversationId?.(data.conversation.id);
        await refreshConversations?.();
      }
      if (data?.type === "optimisticTitle" && data?.title) {
        renameConversationOptimistic?.(data.conversationId || "", data.title || "New Chat");
      }
      if (data?.type === "finalTitle" && data?.title) {
        renameConversationFinal?.(data.conversationId || "", data.title || "New Chat");
      }
      if (data?.type === "sources") {
        const sources = safeArray(data?.sources);
        setStreamingSources(sources);
        localSources.current = sources;
        localSourcesRef.current = sources;
      }
      if (data?.type === "ragSources" && Array.isArray(data?.sources)) {
        const sources = safeArray(data?.sources);
        setStreamingRagSources(sources);
        localRagSourcesRef.current = sources;
      }
      if (data?.type === "urlContext") {
        const urls = safeArray(data?.urls);
        setStreamingUrlContext(urls);
        localUrlContext.current = urls;
        localUrlContextRef.current = urls;
      }
      if (data?.type === "webSearch") {
        const enabled = typeof data?.enabled === "boolean" ? data.enabled : undefined;
        const available = typeof data?.available === "boolean" ? data.available : undefined;
        const smartSuppressed =
          typeof data?.smartSuppressed === "boolean" ? data.smartSuppressed : undefined;
        if (typeof onWebSearchMeta === "function") {
          onWebSearchMeta({ enabled, available, smartSuppressed, raw: data });
        }
      }
      if (data?.type === "model" && data?.autoRoute && typeof data.autoRoute === "object") {
        if (streamingAutoRouteRef) {
          streamingAutoRouteRef.current = data.autoRoute;
        }
        setStreamingAutoRoute?.(data.autoRoute);
      }
      if (
        data?.type === "generatedImage" &&
        data?.image &&
        typeof data.image === "object" &&
        typeof data.image.url === "string" &&
        data.image.url.trim().length > 0 &&
        typeof data.image.prompt === "string" &&
        data.image.prompt.trim().length > 0
      ) {
        const nextImg = data.image;
        if (localGeneratedImagesRef) {
          localGeneratedImagesRef.current = [...localGeneratedImagesRef.current, nextImg];
        }
        setStreamingGeneratedImages?.((prev) => [...prev, nextImg]);
      }
      if (data?.type === "gem" && typeof data.error === "string" && data.error.trim().length > 0) {
        logger.error("[ChatStream] Failed to load GEM instructions:", {
          gemId: data.gemId ?? null,
          error: data.error,
        });
        toast.error(t("gemStreamLoadFailed"));
      }
      if (
        data?.type === "emptyAnswerNotice" &&
        (data.reason === "length" || data.reason === "no_content")
      ) {
        emptyAnswerReasonRef.current = data.reason;
      }
      if (data?.type === "localQueue" && typeof data.position === "number") {
        setStreamingLocalProgress({ type: "localQueue", position: data.position });
      }
      if (
        data?.type === "localPromptProgress" &&
        typeof data.total === "number" &&
        typeof data.processed === "number"
      ) {
        setStreamingLocalProgress({
          type: "localPromptProgress",
          total: data.total,
          cache: typeof data.cache === "number" ? data.cache : 0,
          processed: data.processed,
          time_ms: typeof data.time_ms === "number" ? data.time_ms : 0,
        });
      }
      setStreamingActivity((prev) => reduceStreamActivityFromMeta(prev, data) ?? prev);
    },
    [
      activeConvIdRef,
      emptyAnswerReasonRef,
      localGeneratedImagesRef,
      localRagSourcesRef,
      localSourcesRef,
      localUrlContextRef,
      onWebSearchMeta,
      prevConversationIdRef,
      refreshConversations,
      renameConversationFinal,
      renameConversationOptimistic,
      setSelectedConversationId,
      setStreamingActivity,
      setStreamingAutoRoute,
      setStreamingGeneratedImages,
      setStreamingLocalProgress,
      setStreamingRagSources,
      setStreamingSources,
      setStreamingUrlContext,
      streamingAutoRouteRef,
      t,
    ]
  );

  const processStreamResponse = useCallback(
    async (
      reader: ReadableStreamDefaultReader<Uint8Array>,
      localSources: { current: unknown[] },
      localUrlContext: { current: unknown[] }
    ): Promise<void> => {
      const decoder = new TextDecoder();
      let buffer = "";
      let isFirstToken = true;
      let isThinkingActive = false;
      const thinkingAccumulator = createRafTextAccumulator((delta) => {
        setStreamingThinking((prev) => (prev || "") + delta);
        markThinking(delta);
      });

      const processFrame = async (part: string) => {
        const parsed = parseSSEEvent(part);
        if (!parsed) return;

        const { event, data } = parsed;

        if (event === "token") {
          const tok = data?.t || "";
          if (tok) {
            if (isThinkingActive) {
              thinkingAccumulator.flush();
              isThinkingActive = false;
              markAnswer();
            }
            if (isFirstToken) {
              isFirstToken = false;
              thinkingAccumulator.flush();
              markAnswer();
              setStreamingLocalProgress(null);
              startTypewriter();
            }
            perfTrackerRef?.current?.markToken();
            setStreamingActivity((prev) => reduceStreamActivityOnToken(prev) ?? prev);
            appendToTypewriterBuffer(tok);
          }
        }

        if (event === "thinking") {
          const thinkingChunk = typeof data?.thinking === "string" ? data.thinking : "";
          if (thinkingChunk) {
            isThinkingActive = true;
            accumulatedThinkingRef.current += thinkingChunk;
            perfTrackerRef?.current?.markFirstThinking();
            thinkingAccumulator.push(thinkingChunk);
            setStreamingLocalProgress(null);
            setStreamingActivity((prev) => reduceStreamActivityOnThinking(prev) ?? prev);
          }
        }

        if (event === "meta") {
          await handleStreamMetaEvent(data, localSources, localUrlContext);
        }

        if (event === "error") {
          const errorData: StreamError = {
            message:
              data?.message || (typeof data?.error === "string" ? data.error : "") || t("error"),
            code: data?.code,
            status: typeof data?.status === "number" ? data.status : undefined,
            isTokenLimit: data?.isTokenLimit,
            tokenInfo: data?.tokenInfo,
            isRateLimit: typeof data?.isRateLimit === "boolean" ? data.isRateLimit : undefined,
            retryAfter: typeof data?.retryAfter === "number" ? data.retryAfter : undefined,
          };
          hasStreamErrorRef.current = true;
          lastStreamErrorRef.current = errorData;
          setStreamError(errorData);
          onStreamError?.(errorData);
          toast.error(resolveStreamErrorMessage(errorData, t));
        }
      };

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const { frames, remainder } = splitSSEFrames(buffer);
          buffer = remainder;

          for (const frame of frames) {
            await processFrame(frame);
          }
        }

        // Flush final multi-byte UTF-8 sequence and trailing SSE frame without trailing blank line
        buffer += decoder.decode();
        if (buffer.trim()) {
          const { frames, remainder } = splitSSEFrames(buffer);
          for (const frame of frames) {
            await processFrame(frame);
          }
          if (remainder.trim()) {
            await processFrame(remainder);
          }
        }
        thinkingAccumulator.flush();
      } finally {
        thinkingAccumulator.cancel();
        if (typeof reader.releaseLock === "function") {
          reader.releaseLock();
        }
      }
    },
    [
      accumulatedThinkingRef,
      appendToTypewriterBuffer,
      handleStreamMetaEvent,
      hasStreamErrorRef,
      lastStreamErrorRef,
      markAnswer,
      markThinking,
      onStreamError,
      perfTrackerRef,
      setStreamError,
      setStreamingActivity,
      setStreamingLocalProgress,
      setStreamingThinking,
      startTypewriter,
      t,
    ]
  );

  return { handleStreamMetaEvent, processStreamResponse };
}
