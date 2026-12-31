// /app/features/chat/components/hooks/useGemPersonaSync.ts
"use client";

import { useEffect } from "react";
import { setGemAppliedHandler, setGemEnsureConversationId } from "../../../gems/stores/gemHandlers";
import {
  setPersonaAppliedHandler,
  setPersonaEnsureConversationId,
} from "../../../personas/stores/personaHandlers";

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
  useEffect(() => {
    setGemAppliedHandler((conversationId: string, gem: AttachmentInfo | null) => {
      patchConversationGem(conversationId, gem);
      void refreshConversations();
    });
    return () => {
      setGemAppliedHandler(null);
    };
  }, [patchConversationGem, refreshConversations]);

  useEffect(() => {
    setPersonaAppliedHandler((conversationId: string, persona: AttachmentInfo | null) => {
      patchConversationPersona(conversationId, persona);
      void refreshConversations();
    });
    return () => {
      setPersonaAppliedHandler(null);
    };
  }, [patchConversationPersona, refreshConversations]);

  useEffect(() => {
    const fn = ensureConversationId ?? null;
    setGemEnsureConversationId(fn);
    setPersonaEnsureConversationId(fn);
    return () => {
      setGemEnsureConversationId(null);
      setPersonaEnsureConversationId(null);
    };
  }, [ensureConversationId]);
}
