import { create } from "zustand";
import { notifyPersonaApplied, type PersonaInfo } from "./personaHandlers";

interface PersonaStore {
  isOpen: boolean;
  contextConversationId: string | null;
  contextPersonaName: string | null;
  hasDirtyEditor: boolean;

  openPersonaModal: (conversationId?: string | null, personaName?: string | null) => void;
  closePersonaModal: () => void;
  setHasDirtyEditor: (dirty: boolean) => void;
  triggerPersonaApplied: (conversationId: string, persona: PersonaInfo | null) => void;
}

export const usePersonaStore = create<PersonaStore>((set) => ({
  isOpen: false,
  contextConversationId: null,
  contextPersonaName: null,
  hasDirtyEditor: false,

  openPersonaModal: (conversationId = null, personaName = null) =>
    set({
      isOpen: true,
      contextConversationId: conversationId,
      contextPersonaName: personaName,
    }),

  closePersonaModal: () =>
    set({
      isOpen: false,
      contextConversationId: null,
      contextPersonaName: null,
      hasDirtyEditor: false,
    }),

  setHasDirtyEditor: (dirty: boolean) => set({ hasDirtyEditor: dirty }),

  triggerPersonaApplied: (conversationId: string, persona: PersonaInfo | null) => {
    set({ contextPersonaName: persona?.name ?? null });
    notifyPersonaApplied(conversationId, persona);
  },
}));
