import { useSyncExternalStore } from "react";

export interface GemInfo {
  name: string;
  icon: string | null;
  color: string | null;
}

export type GemAppliedHandler = (conversationId: string, gem: GemInfo | null) => void;
export type GemEnsureConversationIdFn = () => Promise<string>;

let gemAppliedHandler: GemAppliedHandler | null = null;
let gemEnsureConversationId: GemEnsureConversationIdFn | null = null;
const ensureListeners = new Set<() => void>();

function notifyEnsureListeners(): void {
  for (const listener of ensureListeners) {
    listener();
  }
}

export function setGemAppliedHandler(fn: GemAppliedHandler | null): void {
  gemAppliedHandler = fn;
}

export function getGemAppliedHandler(): GemAppliedHandler | null {
  return gemAppliedHandler;
}

export function notifyGemApplied(conversationId: string, gem: GemInfo | null): void {
  gemAppliedHandler?.(conversationId, gem);
}

export function setGemEnsureConversationId(fn: GemEnsureConversationIdFn | null): void {
  if (gemEnsureConversationId === fn) return;
  const hadFn = gemEnsureConversationId !== null;
  gemEnsureConversationId = fn;
  const hasFn = fn !== null;
  if (hadFn !== hasFn) {
    notifyEnsureListeners();
  }
}

export function getGemEnsureConversationId(): GemEnsureConversationIdFn | null {
  return gemEnsureConversationId;
}

function subscribeEnsure(listener: () => void): () => void {
  ensureListeners.add(listener);
  return () => {
    ensureListeners.delete(listener);
  };
}

/**
 * SSR-safe boolean snapshot for whether a draft conversation factory is registered (D5-F03).
 */
export function useHasGemEnsureConversationId(): boolean {
  return useSyncExternalStore(
    subscribeEnsure,
    () => gemEnsureConversationId !== null,
    () => false
  );
}
