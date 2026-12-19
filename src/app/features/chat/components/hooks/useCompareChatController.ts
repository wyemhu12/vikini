"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import {
  buildUserPromptPayload,
  buildWinnerMessagePayload,
  canChooseCandidate,
  createInitialCandidateState,
  pickDefaultCompareModelB,
  validateComparePair,
  type CompareCandidateSide,
  type CompareCandidateState,
  type CompareTurnState,
} from "@/lib/features/chat/compareChat";
import {
  generateClientMessageId,
  normalizeFrontendMessages,
  readStoredThinkingLevel,
  type ChatFrontendMessage,
} from "@/lib/features/chat/streamProtocol";
import { ensureStreamConversation } from "./chatStreamConversationHelper";
import { runCompareCandidateStream } from "./useCompareCandidateStream";
import {
  buildCandidateStreamCallbacks,
  checkQuotaForDualCompare,
  postCompareMessage,
  readStoredModelB,
  writeStoredModelB,
} from "./compareControllerHelpers";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import type { TranslationKey } from "@/lib/utils/translations";

export interface UseCompareChatControllerParams {
  currentModel: string;
  allowedModelIds: string[];
  selectedConversationId: string | null;
  setMessages: React.Dispatch<React.SetStateAction<ChatFrontendMessage[]>>;
  createConversation: (options?: {
    onBeforeActivate?: (conversationId: string) => boolean | void;
  }) => Promise<{ id: string; [key: string]: unknown } | null>;
  markConversationCreated: (id: string) => void;
  setSelectedConversationIdAndUrl: (id: string | null) => void;
  refreshConversations?: () => void | Promise<void>;
  t: (key: TranslationKey) => string;
}

export function useCompareChatController({
  currentModel,
  allowedModelIds,
  selectedConversationId,
  setMessages,
  createConversation,
  markConversationCreated,
  setSelectedConversationIdAndUrl,
  refreshConversations,
  t,
}: UseCompareChatControllerParams) {
  const [compareMode, setCompareMode] = useState(false);
  const [compareModelB, setCompareModelB] = useState<string>("");
  const [compareTurn, setCompareTurn] = useState<CompareTurnState | null>(null);
  const [, setCreatingCompareConv] = useState(false);

  const epochRef = useRef(0);
  const isUnmountedRef = useRef(false);
  const abortARef = useRef<AbortController | null>(null);
  const abortBRef = useRef<AbortController | null>(null);
  const prevModelARef = useRef<string>(currentModel);
  const activeConvIdRef = useRef<string | null>(selectedConversationId);
  const prevConversationIdRef = useRef<string | null>(selectedConversationId);
  const prevPropConvIdRef = useRef<string | null>(selectedConversationId);

  const isComparing = Boolean(
    compareTurn &&
    (compareTurn.candidates.a.status === "streaming" ||
      compareTurn.candidates.b.status === "streaming" ||
      compareTurn.committingSide !== null)
  );

  const abortBoth = useCallback(() => {
    abortARef.current?.abort();
    abortBRef.current?.abort();
    abortARef.current = null;
    abortBRef.current = null;
  }, []);

  useEffect(() => {
    isUnmountedRef.current = false;
    return () => {
      isUnmountedRef.current = true;
      epochRef.current += 1;
      abortBoth();
    };
  }, [abortBoth]);

  useEffect(() => {
    const prevProp = prevPropConvIdRef.current;
    prevPropConvIdRef.current = selectedConversationId;
    if (prevProp === selectedConversationId) return;
    prevConversationIdRef.current = activeConvIdRef.current;
    activeConvIdRef.current = selectedConversationId;
    if (
      compareTurn &&
      (!selectedConversationId || compareTurn.conversationId !== selectedConversationId)
    ) {
      epochRef.current += 1;
      abortBoth();
      setCompareTurn(null);
    }
  }, [selectedConversationId, compareTurn, abortBoth]);

  useEffect(() => {
    const prevA = prevModelARef.current;
    prevModelARef.current = currentModel;
    if (!compareMode || isComparing || !currentModel) return;
    if (compareModelB && compareModelB !== currentModel) return;

    const preferred =
      compareModelB === currentModel && prevA && prevA !== currentModel
        ? prevA
        : readStoredModelB();
    const nextB = pickDefaultCompareModelB(currentModel, allowedModelIds, preferred);
    if (nextB) {
      setCompareModelB(nextB);
      writeStoredModelB(nextB);
      if (compareModelB === currentModel) toast.info(t("compareChatModelSwapped"));
    }
  }, [compareMode, isComparing, currentModel, compareModelB, allowedModelIds, t]);

  const toggleCompareMode = useCallback(() => {
    if (isComparing) return;
    setCompareMode((prev) => {
      const next = !prev;
      if (!next) return false;
      const nextB = pickDefaultCompareModelB(
        currentModel,
        allowedModelIds,
        compareModelB || readStoredModelB()
      );
      if (!nextB) {
        toast.error(t("compareChatInvalidPair"));
        return false;
      }
      setCompareModelB(nextB);
      writeStoredModelB(nextB);
      return true;
    });
  }, [isComparing, currentModel, allowedModelIds, compareModelB, t]);

  const handleSelectModelB = useCallback(
    (modelId: string) => {
      if (isComparing) return;
      if (modelId === currentModel) {
        toast.error(t("compareChatDuplicateModels"));
        return;
      }
      setCompareModelB(modelId);
      writeStoredModelB(modelId);
    },
    [isComparing, currentModel, t]
  );

  const patchCandidate = useCallback(
    (
      epoch: number,
      side: CompareCandidateSide,
      updater: (c: CompareCandidateState) => CompareCandidateState
    ) => {
      setCompareTurn((prev) =>
        prev && prev.epoch === epoch
          ? { ...prev, candidates: { ...prev.candidates, [side]: updater(prev.candidates[side]) } }
          : prev
      );
    },
    []
  );

  const stopCandidate = useCallback((side: CompareCandidateSide) => {
    if (side === "a") abortARef.current?.abort();
    else abortBRef.current?.abort();
  }, []);

  const stopAll = useCallback(() => abortBoth(), [abortBoth]);

  const dismissCompare = useCallback(() => {
    epochRef.current += 1;
    abortBoth();
    setCompareTurn(null);
  }, [abortBoth]);

  const sendCompare = useCallback(
    async (
      rawText: string,
      opts?: { fileIds?: string[]; strataSampling?: unknown }
    ): Promise<boolean> => {
      const trimmed = rawText.trim();
      if (!trimmed || isComparing) return false;

      const pair = validateComparePair(currentModel, compareModelB);
      if (!pair.ok) {
        toast.error(
          t(
            pair.reason === "duplicate_models"
              ? "compareChatDuplicateModels"
              : "compareChatInvalidPair"
          )
        );
        return false;
      }
      if ((await checkQuotaForDualCompare()) === "insufficient") {
        toast.error(t("compareChatInsufficientQuota"));
        return false;
      }

      epochRef.current += 1;
      const myEpoch = epochRef.current;
      abortBoth();
      const controllerA = new AbortController();
      const controllerB = new AbortController();
      abortARef.current = controllerA;
      abortBRef.current = controllerB;
      const isStale = () => isUnmountedRef.current || epochRef.current !== myEpoch;

      const convId = await ensureStreamConversation({
        controller: controllerA,
        selectedConversationId,
        activeConvIdRef,
        prevConversationIdRef,
        isUnmountedRef,
        abortControllerRef: abortARef,
        setCreatingConversation: setCreatingCompareConv,
        setSelectedConversationId: setSelectedConversationIdAndUrl,
        createConversation: (options) =>
          createConversation({
            onBeforeActivate: (id) => {
              const allowed = options?.onBeforeActivate?.(id);
              if (allowed === false) return false;
              markConversationCreated(id);
              return true;
            },
          }),
      });
      if (!convId || isStale()) return false;

      const userClientMessageId = generateClientMessageId();
      try {
        const savedUser = await postCompareMessage(
          buildUserPromptPayload({
            conversationId: convId,
            content: trimmed,
            clientMessageId: userClientMessageId,
            fileIds: opts?.fileIds,
          }),
          t("compareChatUserSaveError")
        );
        if (isStale()) return false;
        const normalizedUser = normalizeFrontendMessages([savedUser])[0];
        if (normalizedUser) setMessages((prev) => [...prev, normalizedUser]);
      } catch (err: unknown) {
        logger.error("[compareChat] Failed to save user prompt:", err);
        toast.error(t("compareChatUserSaveError"));
        return false;
      }

      const now = Date.now();
      const candidateA = createInitialCandidateState(
        "a",
        pair.modelA,
        generateClientMessageId(),
        now
      );
      const candidateB = createInitialCandidateState(
        "b",
        pair.modelB,
        generateClientMessageId(),
        now
      );
      setCompareTurn({
        epoch: myEpoch,
        conversationId: convId,
        prompt: trimmed,
        userClientMessageId,
        candidates: { a: candidateA, b: candidateB },
        committingSide: null,
      });

      const thinkingLevel = readStoredThinkingLevel();
      const base = {
        conversationId: convId,
        content: trimmed,
        thinkingLevel,
        strataSampling: opts?.strataSampling,
        fileIds: opts?.fileIds,
        isStale,
      };
      void Promise.allSettled([
        runCompareCandidateStream({
          ...base,
          clientMessageId: candidateA.clientMessageId,
          modelOverride: pair.modelA,
          signal: controllerA.signal,
          callbacks: buildCandidateStreamCallbacks(myEpoch, "a", patchCandidate),
        }),
        runCompareCandidateStream({
          ...base,
          clientMessageId: candidateB.clientMessageId,
          modelOverride: pair.modelB,
          signal: controllerB.signal,
          callbacks: buildCandidateStreamCallbacks(myEpoch, "b", patchCandidate),
        }),
      ]);
      return true;
    },
    [
      isComparing,
      currentModel,
      compareModelB,
      selectedConversationId,
      createConversation,
      markConversationCreated,
      setSelectedConversationIdAndUrl,
      setMessages,
      abortBoth,
      patchCandidate,
      t,
    ]
  );

  const chooseWinner = useCallback(
    async (side: CompareCandidateSide) => {
      if (!compareTurn || compareTurn.committingSide !== null) return;
      const winner = compareTurn.candidates[side];
      const partner = compareTurn.candidates[side === "a" ? "b" : "a"];
      if (!canChooseCandidate(winner)) return;

      abortBoth();
      const activeEpoch = compareTurn.epoch;
      setCompareTurn((prev) =>
        prev && prev.epoch === activeEpoch ? { ...prev, committingSide: side } : prev
      );

      try {
        const savedWinner = await postCompareMessage(
          buildWinnerMessagePayload({
            conversationId: compareTurn.conversationId,
            winner,
            partner,
          }),
          t("compareChatWinnerSaveError")
        );
        if (isUnmountedRef.current || epochRef.current !== activeEpoch) return;
        const normalizedWinner = normalizeFrontendMessages([savedWinner])[0];
        if (normalizedWinner) setMessages((prev) => [...prev, normalizedWinner]);
        setCompareTurn(null);
        toast.success(t("compareChatWinnerSaved"));
        void refreshConversations?.();
      } catch (err: unknown) {
        logger.error("[compareChat] Failed to commit winner:", err);
        if (!isUnmountedRef.current && epochRef.current === activeEpoch) {
          setCompareTurn((prev) =>
            prev && prev.epoch === activeEpoch ? { ...prev, committingSide: null } : prev
          );
        }
        toast.error(t("compareChatWinnerSaveError"));
      }
    },
    [compareTurn, abortBoth, setMessages, refreshConversations, t]
  );

  return {
    compareMode,
    compareModelB,
    compareTurn,
    isComparing,
    toggleCompareMode,
    handleSelectModelB,
    sendCompare,
    stopCandidate,
    stopAll,
    chooseWinner,
    dismissCompare,
  };
}
