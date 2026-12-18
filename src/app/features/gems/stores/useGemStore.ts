import { create } from "zustand";

interface GemInfo {
  name: string;
  icon: string | null;
  color: string | null;
}

interface GemStore {
  isOpen: boolean;
  contextConversationId: string | null;
  contextGemName: string | null;
  hasDirtyEditor: boolean;

  // Callback to patch gem optimistically after gem is applied
  onGemApplied: ((conversationId: string, gem: GemInfo | null) => void) | null;
  // Draft conversation factory registered while ChatApp is mounted
  ensureConversationId: (() => Promise<string>) | null;

  openGemModal: (conversationId?: string | null, gemName?: string | null) => void;
  closeGemModal: () => void;
  setHasDirtyEditor: (dirty: boolean) => void;
  setOnGemApplied: (
    callback: ((conversationId: string, gem: GemInfo | null) => void) | null
  ) => void;
  setEnsureConversationId: (callback: (() => Promise<string>) | null) => void;
  triggerGemApplied: (conversationId: string, gem: GemInfo | null) => void;
}

export const useGemStore = create<GemStore>((set, get) => ({
  isOpen: false,
  contextConversationId: null,
  contextGemName: null,
  hasDirtyEditor: false,
  onGemApplied: null,
  ensureConversationId: null,

  openGemModal: (conversationId = null, gemName = null) =>
    set({
      isOpen: true,
      contextConversationId: conversationId,
      contextGemName: gemName,
    }),

  closeGemModal: () =>
    set({
      isOpen: false,
      contextConversationId: null,
      contextGemName: null,
      hasDirtyEditor: false,
    }),

  setHasDirtyEditor: (dirty: boolean) => set({ hasDirtyEditor: dirty }),

  setOnGemApplied: (callback) => set({ onGemApplied: callback }),

  setEnsureConversationId: (callback) => set({ ensureConversationId: callback }),

  triggerGemApplied: (conversationId: string, gem: GemInfo | null) => {
    set({ contextGemName: gem?.name ?? null });
    const callback = get().onGemApplied;
    if (callback) callback(conversationId, gem);
  },
}));
