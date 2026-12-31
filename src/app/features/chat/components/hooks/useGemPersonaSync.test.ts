import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { useGemPersonaSync } from "./useGemPersonaSync";
import * as gemHandlers from "../../../gems/stores/gemHandlers";
import * as personaHandlers from "../../../personas/stores/personaHandlers";

describe("useGemPersonaSync (TC-GEM-08, NP-06)", () => {
  beforeEach(() => {
    gemHandlers.setGemAppliedHandler(null);
    gemHandlers.setGemEnsureConversationId(null);
    personaHandlers.setPersonaAppliedHandler(null);
    personaHandlers.setPersonaEnsureConversationId(null);
  });

  it("TC-GEM-08 / NP-06: registers ensureConversationId on both registries on mount, does not reset when refreshConversations changes, and clears both to null on unmount", () => {
    const patchConversationGem = vi.fn();
    const patchConversationPersona = vi.fn();
    const refresh1 = vi.fn().mockResolvedValue(undefined);
    const refresh2 = vi.fn().mockResolvedValue(undefined);
    const ensureConversationId = vi.fn().mockResolvedValue("conv-draft-1");

    const gemSetSpy = vi.spyOn(gemHandlers, "setGemEnsureConversationId");
    const personaSetSpy = vi.spyOn(personaHandlers, "setPersonaEnsureConversationId");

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

      expect(gemHandlers.getGemEnsureConversationId()).toBe(ensureConversationId);
      expect(personaHandlers.getPersonaEnsureConversationId()).toBe(ensureConversationId);

      // Rerendering with a new refreshConversations ref must NOT reset ensureConversationId (split useEffect)
      gemSetSpy.mockClear();
      personaSetSpy.mockClear();
      rerender({ refresh: refresh2 });

      expect(gemHandlers.getGemEnsureConversationId()).toBe(ensureConversationId);
      expect(personaHandlers.getPersonaEnsureConversationId()).toBe(ensureConversationId);
      expect(gemSetSpy).not.toHaveBeenCalled();
      expect(personaSetSpy).not.toHaveBeenCalled();

      // Unmount must clear ensureConversationId on BOTH registries to prevent stale closures on standalone pages
      unmount();

      expect(gemHandlers.getGemEnsureConversationId()).toBeNull();
      expect(personaHandlers.getPersonaEnsureConversationId()).toBeNull();
      expect(gemHandlers.getGemAppliedHandler()).toBeNull();
      expect(personaHandlers.getPersonaAppliedHandler()).toBeNull();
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

    expect(gemHandlers.getGemEnsureConversationId()).toBeNull();
    expect(personaHandlers.getPersonaEnsureConversationId()).toBeNull();

    unmount();
    expect(gemHandlers.getGemEnsureConversationId()).toBeNull();
    expect(personaHandlers.getPersonaEnsureConversationId()).toBeNull();
  });
});
