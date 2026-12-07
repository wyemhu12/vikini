// /app/features/chat/components/hooks/useGemPersonaSync.ts
"use client";

import { useEffect } from "react";
import { useGemStore } from "../../../gems/stores/useGemStore";
import { usePersonaStore } from "../../../personas/stores/usePersonaStore";

/** Gem / persona info attached to a conversation */
interface AttachmentInfo {
  name: string;
  icon: string | null;
  color: string | null;
}

interface UseGemPersonaSyncOptions {
  patchConversationGem: (id: string, gem: AttachmentInfo | null) => void;
  patchConversationPersona: (id: string, persona: AttachmentInfo | null) => void;
  refreshConversations: () => Promise<void>;
  ensureConversationId?: () => Promise<string>;
}

/** Keeps the conversation list and Landing draft factory in sync with Gem/Persona modals. */
export function useGemPersonaSync({
  patchConversationGem,
  patchConversationPersona,
  refreshConversations,
  ensureConversationId,
}: UseGemPersonaSyncOptions): void {
  const setOnGemApplied = useGemStore((s) => s.setOnGemApplied);
  const setGemEnsureConversationId = useGemStore((s) => s.setEnsureConversationId);
  useEffect(() => {
    setOnGemApplied((conversationId: string, gem: AttachmentInfo | null) => {
      patchConversationGem(conversationId, gem);
      void refreshConversations();
    });
    return () => {
      if (useGemStore.getState().setOnGemApplied) {
        useGemStore.getState().setOnGemApplied(null);
      }
    };
  }, [setOnGemApplied, patchConversationGem, refreshConversations]);

  const setOnPersonaApplied = usePersonaStore((s) => s.setOnPersonaApplied);
  const setPersonaEnsureConversationId = usePersonaStore((s) => s.setEnsureConversationId);
  useEffect(() => {
    setOnPersonaApplied((conversationId: string, persona: AttachmentInfo | null) => {
      patchConversationPersona(conversationId, persona);
      void refreshConversations();
    });
    return () => {
      if (usePersonaStore.getState().setOnPersonaApplied) {
        usePersonaStore.getState().setOnPersonaApplied(null);
      }
    };
  }, [setOnPersonaApplied, patchConversationPersona, refreshConversations]);

  useEffect(() => {
    const fn = ensureConversationId ?? null;
    setGemEnsureConversationId(fn);
    setPersonaEnsureConversationId(fn);
    return () => {
      useGemStore.getState().setEnsureConversationId(null);
      usePersonaStore.getState().setEnsureConversationId(null);
    };
  }, [ensureConversationId, setGemEnsureConversationId, setPersonaEnsureConversationId]);
}
