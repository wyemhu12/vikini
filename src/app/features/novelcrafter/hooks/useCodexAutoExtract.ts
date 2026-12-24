// /app/features/novelcrafter/hooks/useCodexAutoExtract.ts
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  applySelectedCodexProposals,
  type CodexExtractProposals,
} from "@/lib/features/novelcrafter/codexExtract";
import type { CodexEntry } from "@/lib/features/novelcrafter/codexSchemas";
import type { NovelcrafterChapter } from "@/lib/features/novelcrafter/types";
import { toast } from "@/lib/store/toastStore";

interface UseCodexAutoExtractOptions {
  conversationId: string | null;
  ensureActiveStory: () => Promise<string | null>;
  model: string;
  activeChapterId: string;
  chapters: readonly NovelcrafterChapter[];
  existingEntries: readonly CodexEntry[];
  onCommitEntries: (nextEntries: CodexEntry[]) => void;
  successMessageTemplate: (count: number) => string;
  invalidJsonErrorMessage?: string;
  fallbackErrorMessage: string;
}

export function useCodexAutoExtract(opts: UseCodexAutoExtractOptions) {
  const [isOpen, setIsOpen] = useState(false);
  const [scope, setScope] = useState<"chapter" | "story">("chapter");
  const [isScanning, setIsScanning] = useState(false);
  const [proposals, setProposals] = useState<CodexExtractProposals | null>(null);
  const [truncatedChaptersCount, setTruncatedChaptersCount] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedNewIds, setSelectedNewIds] = useState<Set<string>>(new Set());
  const [selectedUpdateIds, setSelectedUpdateIds] = useState<Set<string>>(new Set());
  const abortRef = useRef<AbortController | null>(null);
  const prevConversationIdRef = useRef<string | null>(opts.conversationId);
  const isPromotingRef = useRef(false);
  const promotedStoryIdRef = useRef<string | null>(null);

  useEffect(() => {
    const prev = prevConversationIdRef.current;
    prevConversationIdRef.current = opts.conversationId;
    if (prev === opts.conversationId) return;
    const isDraftPromotion =
      prev === null &&
      opts.conversationId !== null &&
      (isPromotingRef.current || promotedStoryIdRef.current === opts.conversationId);
    if (promotedStoryIdRef.current === opts.conversationId) {
      promotedStoryIdRef.current = null;
    }
    if (isDraftPromotion) return;
    abortRef.current?.abort();
    abortRef.current = null;
    setIsScanning(false);
    setProposals(null);
    setTruncatedChaptersCount(0);
    setErrorMessage(null);
    setSelectedNewIds(new Set());
    setSelectedUpdateIds(new Set());
  }, [opts.conversationId]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  const closeModal = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsOpen(false);
    setIsScanning(false);
  }, []);

  const openModal = useCallback(() => {
    setErrorMessage(null);
    setIsOpen(true);
  }, []);

  const runScan = useCallback(
    async (targetScope: "chapter" | "story") => {
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;
      setScope(targetScope);
      setIsScanning(true);
      setErrorMessage(null);
      setProposals(null);

      try {
        let convoId = opts.conversationId;
        if (!convoId) {
          isPromotingRef.current = true;
          promotedStoryIdRef.current = null;
          try {
            convoId = await opts.ensureActiveStory();
            if (convoId && prevConversationIdRef.current === null) {
              promotedStoryIdRef.current = convoId;
            }
          } finally {
            isPromotingRef.current = false;
          }
        }
        if (abortRef.current !== ac || ac.signal.aborted || !convoId) {
          return;
        }

        const scanChapters =
          targetScope === "chapter"
            ? opts.chapters.filter((ch) => ch.id === opts.activeChapterId)
            : [...opts.chapters];

        const res = await fetch("/api/novelcrafter/codex-extract", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: ac.signal,
          body: JSON.stringify({
            conversationId: convoId,
            model: opts.model,
            scope: targetScope,
            chapters: scanChapters.map((ch) => ({
              id: ch.id,
              title: ch.title,
              content: ch.content,
            })),
            existingEntries: opts.existingEntries.map((e) => ({
              id: e.id,
              category: e.category,
              name: e.name,
              aliases: e.aliases,
              summary: e.summary,
            })),
          }),
        });

        const json = (await res.json()) as {
          success: boolean;
          data?: { proposals: CodexExtractProposals; truncatedChaptersCount?: number };
          error?: { message?: string; code?: string };
        };

        if (abortRef.current !== ac || ac.signal.aborted) {
          return;
        }
        if (!convoId) {
          setErrorMessage(opts.fallbackErrorMessage);
          toast.error(opts.fallbackErrorMessage);
          return;
        }

        if (!res.ok || !json.success || !json.data) {
          if (json.error?.code === "CODEX_EXTRACT_INVALID_JSON") {
            throw new Error(opts.invalidJsonErrorMessage ?? opts.fallbackErrorMessage);
          }
          if (res.status >= 500) {
            throw new Error(opts.fallbackErrorMessage);
          }
          throw new Error(json.error?.message || opts.fallbackErrorMessage);
        }

        const nextProposals = json.data.proposals;
        setProposals(nextProposals);
        setTruncatedChaptersCount(json.data.truncatedChaptersCount ?? 0);
        setSelectedNewIds(new Set(nextProposals.newEntries.map((n) => n.tempId)));
        setSelectedUpdateIds(new Set(nextProposals.updates.map((u) => u.proposalId)));
      } catch (err: unknown) {
        if (
          abortRef.current !== ac ||
          ac.signal.aborted ||
          (err instanceof Error && err.name === "AbortError")
        ) {
          return;
        }
        const msg = err instanceof Error ? err.message : opts.fallbackErrorMessage;
        setErrorMessage(msg);
        toast.error(msg);
      } finally {
        if (abortRef.current === ac) {
          abortRef.current = null;
          setIsScanning(false);
        }
      }
    },
    [opts]
  );

  const applySelected = useCallback(() => {
    if (!proposals) return;
    const count = selectedNewIds.size + selectedUpdateIds.size;
    if (count === 0) return;
    const merged = applySelectedCodexProposals({
      existingEntries: opts.existingEntries,
      proposals,
      selectedNewIds,
      selectedUpdateIds,
    });
    opts.onCommitEntries(merged);
    toast.success(opts.successMessageTemplate(count));
    setIsOpen(false);
  }, [opts, proposals, selectedNewIds, selectedUpdateIds]);

  return {
    isOpen,
    scope,
    isScanning,
    proposals,
    truncatedChaptersCount,
    errorMessage,
    selectedNewIds,
    selectedUpdateIds,
    openModal,
    closeModal,
    runScan,
    toggleNewId: (id: string) =>
      setSelectedNewIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    toggleUpdateId: (id: string) =>
      setSelectedUpdateIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    applySelected,
  };
}
