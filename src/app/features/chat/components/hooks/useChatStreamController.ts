// /app/components/Chat/hooks/useChatStreamController.ts
"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { LocalStreamProgress, ThinkingStatsSnapshot } from "@/lib/features/chat/thinkingStats";
import type { StreamActivity } from "@/lib/features/chat/streamActivity";
import { useChatStreamStore } from "@/lib/features/chat/chatStreamStore";
import type { StreamPerfTracker } from "@/lib/utils/cwvTelemetry";
import {
  normalizeFrontendMessages,
  type AutoRouteMeta,
  type ChatFrontendMessage,
  type GeneratedChatImage,
  type StreamError,
} from "@/lib/features/chat/streamProtocol";
import { useLanguage } from "../../hooks/useLanguage";
import { useThinkingStats } from "./useThinkingStats";
import { useTypewriterBuffer } from "./useTypewriterBuffer";
import { useChatPartialPersistence } from "./useChatPartialPersistence";
import { useChatStreamReader } from "./useChatStreamReader";
import { useChatStreamExecution } from "./useChatStreamExecution";
import { useChatMessageActions } from "./useChatMessageActions";

export type { StreamError };

interface UseChatStreamControllerParams {
  isAuthed: boolean;
  selectedConversationId: string | null;
  setSelectedConversationId?: (id: string | null) => void;
  createConversation?: (options?: {
    onBeforeActivate?: (conversationId: string) => boolean | void;
  }) => Promise<{ id: string; [key: string]: unknown } | null>;
  refreshConversations?: () => Promise<void>;
  renameConversationOptimistic?: (id: string, title: string) => void;
  renameConversationFinal?: (id: string, title: string) => void;
  onWebSearchMeta?: (meta: {
    enabled?: boolean;
    available?: boolean;
    smartSuppressed?: boolean;
    raw?: unknown;
  }) => void;
  onStreamError?: (error: StreamError) => void;
  autoRouteEnabled?: boolean;
}

export function useChatStreamController({
  isAuthed,
  selectedConversationId,
  setSelectedConversationId,
  createConversation,
  refreshConversations,
  renameConversationOptimistic,
  renameConversationFinal,
  onWebSearchMeta,
  onStreamError,
  autoRouteEnabled,
}: UseChatStreamControllerParams) {
  const { t } = useLanguage();
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);

  const thinkingStatsSnapshotRef = useRef<ThinkingStatsSnapshot | null>(null);
  const handleThinkingStatsChange = useCallback((next: ThinkingStatsSnapshot | null) => {
    thinkingStatsSnapshotRef.current = next;
    useChatStreamStore.getState().setStreamingThinkingStats(next);
  }, []);

  const {
    markThinking,
    markAnswer,
    reset: resetThinkingStats,
  } = useThinkingStats({ onStatsChange: handleThinkingStatsChange });

  const [messages, setMessages] = useState<ChatFrontendMessage[]>([]);
  const [contextMessagesCount, setContextMessagesCount] = useState(0);
  const [input, setInput] = useState("");
  const [creatingConversation, setCreatingConversation] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [streamError, setStreamError] = useState<StreamError | null>(null);

  // Concurrency, persistence & teardown refs
  const messagesRef = useRef<ChatFrontendMessage[]>([]);
  const abortControllerRef = useRef<AbortController | null>(null);
  const loadAbortRef = useRef<AbortController | null>(null);
  const activeConvIdRef = useRef<string | null>(selectedConversationId);
  const isUnmountedRef = useRef<boolean>(false);
  const streamingAssistantRef = useRef<string | null>(null);
  const currentClientMessageIdRef = useRef<string | null>(null);
  const currentTruncateClientMessageIdRef = useRef<string | null>(null);
  const localSourcesRef = useRef<unknown[]>([]);
  const localRagSourcesRef = useRef<unknown[]>([]);
  const localUrlContextRef = useRef<unknown[]>([]);
  const hasStreamErrorRef = useRef<boolean>(false);
  const lastStreamErrorRef = useRef<StreamError | null>(null);
  const accumulatedAssistantRef = useRef<string>("");
  const accumulatedThinkingRef = useRef<string>("");
  const emptyAnswerReasonRef = useRef<"length" | "no_content" | null>(null);
  const streamingAutoRouteRef = useRef<AutoRouteMeta | null>(null);
  const localGeneratedImagesRef = useRef<GeneratedChatImage[]>([]);
  const prevConversationIdRef = useRef<string | null>(null);
  const perfTrackerRef = useRef<StreamPerfTracker | null>(null);

  const setStreamingAssistant = useCallback<Dispatch<SetStateAction<string | null>>>((next) => {
    const store = useChatStreamStore.getState();
    store.setStreamingAssistant(next);
    streamingAssistantRef.current = useChatStreamStore.getState().streamingAssistant;
  }, []);

  const setStreamingThinking = useCallback<Dispatch<SetStateAction<string>>>((next) => {
    useChatStreamStore.getState().setStreamingThinking(next);
  }, []);

  const setStreamingLocalProgress = useCallback<
    Dispatch<SetStateAction<LocalStreamProgress | null>>
  >((next) => {
    useChatStreamStore.getState().setStreamingLocalProgress(next);
  }, []);

  const setStreamingActivity = useCallback<Dispatch<SetStateAction<StreamActivity | null>>>(
    (next) => {
      useChatStreamStore.getState().setStreamingActivity(next);
    },
    []
  );

  const setStreamingSources = useCallback<Dispatch<SetStateAction<unknown[]>>>((next) => {
    useChatStreamStore.getState().setStreamingSources(next);
  }, []);

  const setStreamingRagSources = useCallback<Dispatch<SetStateAction<unknown[]>>>((next) => {
    useChatStreamStore.getState().setStreamingRagSources(next);
  }, []);

  const setStreamingUrlContext = useCallback<Dispatch<SetStateAction<unknown[]>>>((next) => {
    useChatStreamStore.getState().setStreamingUrlContext(next);
  }, []);

  const setStreamingAutoRoute = useCallback<Dispatch<SetStateAction<AutoRouteMeta | null>>>(
    (next) => {
      useChatStreamStore.getState().setStreamingAutoRoute(next);
    },
    []
  );

  const setStreamingGeneratedImages = useCallback<Dispatch<SetStateAction<GeneratedChatImage[]>>>(
    (next) => {
      useChatStreamStore.getState().setStreamingGeneratedImages(next);
    },
    []
  );

  useEffect(() => {
    activeConvIdRef.current = selectedConversationId;
  }, [selectedConversationId]);

  const onTypewriterChunk = useCallback((chunk: string) => {
    const store = useChatStreamStore.getState();
    store.appendStreamingAssistant(chunk);
    streamingAssistantRef.current = useChatStreamStore.getState().streamingAssistant;
  }, []);

  const {
    startTypewriter,
    stopTypewriter,
    appendToTypewriterBuffer: rawAppendToTypewriter,
    resetBuffer: resetTypewriterBuffer,
  } = useTypewriterBuffer(onTypewriterChunk);

  const appendToTypewriterBuffer = useCallback(
    (token: string) => {
      accumulatedAssistantRef.current += token;
      rawAppendToTypewriter(token);
    },
    [rawAppendToTypewriter]
  );

  const renderedMessages = useMemo(() => normalizeFrontendMessages(messages), [messages]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const abortMessageLoad = useCallback(() => {
    loadAbortRef.current?.abort();
    loadAbortRef.current = null;
    if (!isUnmountedRef.current) {
      setLoadingMessages(false);
    }
  }, []);

  // Abort active SSE fetch, stop typewriter, and clear singleton store safely on unmount (Strict-Mode resilient)
  useEffect(() => {
    isUnmountedRef.current = false;
    return () => {
      isUnmountedRef.current = true;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      if (loadAbortRef.current) {
        loadAbortRef.current.abort();
        loadAbortRef.current = null;
        prevConversationIdRef.current = null;
      }
      stopTypewriter(false);
      resetTypewriterBuffer();
      resetThinkingStats();
      perfTrackerRef.current = null;
      streamingAssistantRef.current = null;
      useChatStreamStore.getState().resetStreamingState(null, null);
    };
  }, [stopTypewriter, resetTypewriterBuffer, resetThinkingStats]);

  const persistence = useChatPartialPersistence({
    selectedConversationId,
    activeConvIdRef,
    isUnmountedRef,
    messagesRef,
    streamingAssistantRef,
    accumulatedAssistantRef,
    accumulatedThinkingRef,
    currentClientMessageIdRef,
    localSourcesRef,
    localRagSourcesRef,
    localUrlContextRef,
    emptyAnswerReasonRef,
    thinkingStatsSnapshotRef,
    streamingAutoRouteRef,
    setStreamingAutoRoute,
    localGeneratedImagesRef,
    setStreamingGeneratedImages,
    setMessages,
    setContextMessagesCount,
    setIsStreaming,
    setStreamingAssistant,
    setStreamingThinking,
    setStreamingLocalProgress,
    setStreamingActivity,
    setStreamingSources,
    setStreamingRagSources,
    setStreamingUrlContext,
    stopTypewriter,
    markAnswer,
  });

  const reader = useChatStreamReader({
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
  });

  const execution = useChatStreamExecution({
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
    finalizeAssistantMessage: persistence.finalizeAssistantMessage,
    reloadMessagesAfterStream: persistence.reloadMessagesAfterStream,
    processStreamResponse: reader.processStreamResponse,
    perfTrackerRef,
    t,
  });

  const actions = useChatMessageActions({
    selectedConversationId,
    isStreaming,
    messagesRef,
    activeConvIdRef,
    prevConversationIdRef,
    loadAbortRef,
    isUnmountedRef,
    tRef,
    setSelectedConversationId,
    createConversation,
    setMessages,
    setContextMessagesCount,
    setInput,
    setLoadingMessages,
    setRegenerating,
    abortMessageLoad,
    cancelStream: execution.cancelStream,
    coreSend: execution.coreSend,
    waitForPartialMessageSaved: persistence.waitForPartialMessageSaved,
  });

  const clearStreamError = useCallback(() => setStreamError(null), []);

  return {
    messages,
    renderedMessages,
    contextMessagesCount,
    input,
    setInput,
    creatingConversation,
    loadingMessages,
    isStreaming,
    regenerating,
    streamError,
    clearStreamError,
    resetChatUI: actions.resetChatUI,
    handleNewChat: actions.handleNewChat,
    handleSelectConversation: actions.handleSelectConversation,
    markConversationCreated: actions.markConversationCreated,
    handleSend: execution.handleSend,
    handleRegenerate: actions.handleRegenerate,
    handleEdit: actions.handleEdit,
    handleStop: execution.handleStop,
    handleContinue: actions.handleContinue,
    retrySave: persistence.retrySave,
    setMessages,
  };
}
