import { create } from "zustand";
import { notifyGemApplied, type GemInfo } from "./gemHandlers";

interface GemStore {
  isOpen: boolean;
  contextConversationId: string | null;
  contextGemName: string | null;
  hasDirtyEditor: boolean;

  openGemModal: (conversationId?: string | null, gemName?: string | null) => void;
  closeGemModal: () => void;
  setHasDirtyEditor: (dirty: boolean) => void;
  triggerGemApplied: (conversationId: string, gem: GemInfo | null) => void;
}

export const useGemStore = create<GemStore>((set) => ({
  isOpen: false,
  contextConversationId: null,
  contextGemName: null,
  hasDirtyEditor: false,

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

  triggerGemApplied: (conversationId: string, gem: GemInfo | null) => {
    set({ contextGemName: gem?.name ?? null });
    notifyGemApplied(conversationId, gem);
  },
}));
