import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { useGemPersonaSync } from "./useGemPersonaSync";
import { useGemStore } from "../../../gems/stores/useGemStore";
import { usePersonaStore } from "../../../personas/stores/usePersonaStore";

describe("useGemPersonaSync (TC-GEM-08, NP-06)", () => {
  beforeEach(() => {
    useGemStore.getState().setOnGemApplied(null);
    useGemStore.getState().setEnsureConversationId(null);
    usePersonaStore.getState().setOnPersonaApplied(null);
    usePersonaStore.getState().setEnsureConversationId(null);
  });

  it("TC-GEM-08 / NP-06: registers ensureConversationId on both stores on mount, does not reset when refreshConversations changes, and clears both to null on unmount", () => {
    const patchConversationGem = vi.fn();
    const patchConversationPersona = vi.fn();
    const refresh1 = vi.fn().mockResolvedValue(undefined);
    const refresh2 = vi.fn().mockResolvedValue(undefined);
    const ensureConversationId = vi.fn().mockResolvedValue("conv-draft-1");

    const gemSetSpy = vi.spyOn(useGemStore.getState(), "setEnsureConversationId");
    const personaSetSpy = vi.spyOn(usePersonaStore.getState(), "setEnsureConversationId");

    try {
      const { rerender, unmount } = renderHook(
        ({ refresh }: { refresh: () => Promise<void> }) =>
          useGemPersonaSync({
            patchConversationGem,
            patchConversationPersona,
            refreshConversations: refresh,
            ensureConversationId,
          }),
        { initialProps: { refresh: refresh1 } }
      );

      expect(useGemStore.getState().ensureConversationId).toBe(ensureConversationId);
      expect(usePersonaStore.getState().ensureConversationId).toBe(ensureConversationId);

      // Rerendering with a new refreshConversations ref must NOT reset ensureConversationId (split useEffect)
      gemSetSpy.mockClear();
      personaSetSpy.mockClear();
      rerender({ refresh: refresh2 });

      expect(useGemStore.getState().ensureConversationId).toBe(ensureConversationId);
      expect(usePersonaStore.getState().ensureConversationId).toBe(ensureConversationId);
      expect(gemSetSpy).not.toHaveBeenCalled();
      expect(personaSetSpy).not.toHaveBeenCalled();

      // Unmount must clear ensureConversationId on BOTH stores to prevent stale closures on standalone pages
      unmount();

      expect(useGemStore.getState().ensureConversationId).toBeNull();
      expect(usePersonaStore.getState().ensureConversationId).toBeNull();
      expect(useGemStore.getState().onGemApplied).toBeNull();
      expect(usePersonaStore.getState().onPersonaApplied).toBeNull();
    } finally {
      gemSetSpy.mockRestore();
      personaSetSpy.mockRestore();
    }
  });

  it("keeps ensureConversationId as null when omitted", () => {
    const { unmount } = renderHook(() =>
      useGemPersonaSync({
        patchConversationGem: vi.fn(),
        patchConversationPersona: vi.fn(),
        refreshConversations: vi.fn().mockResolvedValue(undefined),
      })
    );

    expect(useGemStore.getState().ensureConversationId).toBeNull();
    expect(usePersonaStore.getState().ensureConversationId).toBeNull();

    unmount();
    expect(useGemStore.getState().ensureConversationId).toBeNull();
    expect(usePersonaStore.getState().ensureConversationId).toBeNull();
  });
});
