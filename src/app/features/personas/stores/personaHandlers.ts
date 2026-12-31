import { useSyncExternalStore } from "react";

export interface PersonaInfo {
  name: string;
  icon: string | null;
  color: string | null;
}

export type PersonaAppliedHandler = (conversationId: string, persona: PersonaInfo | null) => void;
export type PersonaEnsureConversationIdFn = () => Promise<string>;

let personaAppliedHandler: PersonaAppliedHandler | null = null;
let personaEnsureConversationId: PersonaEnsureConversationIdFn | null = null;
const ensureListeners = new Set<() => void>();

function notifyEnsureListeners(): void {
  for (const listener of ensureListeners) {
    listener();
  }
}

export function setPersonaAppliedHandler(fn: PersonaAppliedHandler | null): void {
  personaAppliedHandler = fn;
}

export function getPersonaAppliedHandler(): PersonaAppliedHandler | null {
  return personaAppliedHandler;
}

export function notifyPersonaApplied(conversationId: string, persona: PersonaInfo | null): void {
  personaAppliedHandler?.(conversationId, persona);
}

export function setPersonaEnsureConversationId(fn: PersonaEnsureConversationIdFn | null): void {
  if (personaEnsureConversationId === fn) return;
  const hadFn = personaEnsureConversationId !== null;
  personaEnsureConversationId = fn;
  const hasFn = fn !== null;
  if (hadFn !== hasFn) {
    notifyEnsureListeners();
  }
}

export function getPersonaEnsureConversationId(): PersonaEnsureConversationIdFn | null {
  return personaEnsureConversationId;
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
export function useHasPersonaEnsureConversationId(): boolean {
  return useSyncExternalStore(
    subscribeEnsure,
    () => personaEnsureConversationId !== null,
    () => false
  );
}
