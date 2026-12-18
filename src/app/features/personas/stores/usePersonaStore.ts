import { create } from "zustand";

interface PersonaInfo {
  name: string;
  icon: string | null;
  color: string | null;
}

interface PersonaStore {
  isOpen: boolean;
  contextConversationId: string | null;
  contextPersonaName: string | null;
  hasDirtyEditor: boolean;

  // Callback to patch persona optimistically after persona is applied
  onPersonaApplied: ((conversationId: string, persona: PersonaInfo | null) => void) | null;
  // Draft conversation factory registered while ChatApp is mounted
  ensureConversationId: (() => Promise<string>) | null;

  openPersonaModal: (conversationId?: string | null, personaName?: string | null) => void;
  closePersonaModal: () => void;
  setHasDirtyEditor: (dirty: boolean) => void;
  setOnPersonaApplied: (
    callback: ((conversationId: string, persona: PersonaInfo | null) => void) | null
  ) => void;
  setEnsureConversationId: (callback: (() => Promise<string>) | null) => void;
  triggerPersonaApplied: (conversationId: string, persona: PersonaInfo | null) => void;
}

export const usePersonaStore = create<PersonaStore>((set, get) => ({
  isOpen: false,
  contextConversationId: null,
  contextPersonaName: null,
  hasDirtyEditor: false,
  onPersonaApplied: null,
  ensureConversationId: null,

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

  setOnPersonaApplied: (callback) => set({ onPersonaApplied: callback }),

  setEnsureConversationId: (callback) => set({ ensureConversationId: callback }),

  triggerPersonaApplied: (conversationId: string, persona: PersonaInfo | null) => {
    set({ contextPersonaName: persona?.name ?? null });
    const callback = get().onPersonaApplied;
    if (callback) callback(conversationId, persona);
  },
}));
