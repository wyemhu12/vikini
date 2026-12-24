// /lib/features/novelcrafter/promptStudioStore.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ensurePromptStudioHydrated,
  hydratePromptStudioFromCloud,
  PROMPT_STUDIO_STORAGE_KEY,
  usePromptStudioStore,
} from "./promptStudioStore";
import { createDefaultPromptStudioSettings } from "./promptStudioSettings";

describe("promptStudioStore (ST-09..ST-11)", () => {
  beforeEach(() => {
    usePromptStudioStore.getState().resetCloudSession();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("ST-09: catches QuotaExceededError inside safeLocalStorage.setItem without throwing and records persistErrorAt", () => {
    const fakeStorage = {
      getItem: vi.fn(() => null),
      setItem: vi.fn(() => {
        const err = new Error("QuotaExceededError");
        err.name = "QuotaExceededError";
        throw err;
      }),
      removeItem: vi.fn(),
    };
    vi.stubGlobal("window", { localStorage: fakeStorage });

    expect(() => {
      usePromptStudioStore.getState().setActionOverride("write:auto", {
        directive: "Trigger persist write",
      });
    }).not.toThrow();

    expect(usePromptStudioStore.getState().persistErrorAt).not.toBeNull();
  });

  it("ST-10: catches corrupted JSON in localStorage without crashing and falls back to defaults", async () => {
    const fakeStorage = {
      getItem: vi.fn(() => "{corrupted-json"),
      setItem: vi.fn(),
      removeItem: vi.fn(),
    };
    vi.stubGlobal("window", { localStorage: fakeStorage });

    await expect(ensurePromptStudioHydrated()).resolves.toBeUndefined();
    expect(usePromptStudioStore.getState().settings.activePresetId).toBeNull();
    expect(usePromptStudioStore.getState().settings.overrides).toEqual({});
  });

  it("ST-11: ensurePromptStudioHydrated rehydrates stored overrides before stream request reads store state", async () => {
    const persistedPayload = JSON.stringify({
      state: {
        settings: {
          activePresetId: "lean_context",
          overrides: {
            "write:auto": {
              directive: "Rehydrated custom directive",
            },
          },
          customPresets: [],
        },
      },
      version: 1,
    });

    const fakeStorage = {
      getItem: vi.fn((key: string) =>
        key === PROMPT_STUDIO_STORAGE_KEY ? persistedPayload : null
      ),
      setItem: vi.fn(),
      removeItem: vi.fn(),
    };
    vi.stubGlobal("window", { localStorage: fakeStorage });

    await ensurePromptStudioHydrated();
    expect(usePromptStudioStore.getState().settings.overrides["write:auto"]?.directive).toBe(
      "Rehydrated custom directive"
    );
  });

  it("TC-P3-10: toggles showPromptInspector cleanly through store action", () => {
    expect(usePromptStudioStore.getState().settings.showPromptInspector).toBe(false);
    usePromptStudioStore.getState().setShowPromptInspector(true);
    expect(usePromptStudioStore.getState().settings.showPromptInspector).toBe(true);
    usePromptStudioStore.getState().setShowPromptInspector(false);
    expect(usePromptStudioStore.getState().settings.showPromptInspector).toBe(false);
  });

  it("sets aiOutputLanguage cleanly across off, vi, and en", () => {
    expect(usePromptStudioStore.getState().settings.aiOutputLanguage).toBe("off");
    usePromptStudioStore.getState().setAiOutputLanguage("vi");
    expect(usePromptStudioStore.getState().settings.aiOutputLanguage).toBe("vi");
    usePromptStudioStore.getState().setAiOutputLanguage("en");
    expect(usePromptStudioStore.getState().settings.aiOutputLanguage).toBe("en");
    usePromptStudioStore.getState().setAiOutputLanguage("off");
    expect(usePromptStudioStore.getState().settings.aiOutputLanguage).toBe("off");
  });

  it("Phase 8B: preserves unmigrated legacy v1 localStorage on initial unauthenticated mount and clears post-8B ownerHash payloads", () => {
    const storeMap = new Map<string, string>();
    const fakeStorage = {
      getItem: vi.fn((k: string) => storeMap.get(k) ?? null),
      setItem: vi.fn((k: string, v: string) => {
        storeMap.set(k, v);
      }),
      removeItem: vi.fn((k: string) => {
        storeMap.delete(k);
      }),
    };
    vi.stubGlobal("window", { localStorage: fakeStorage });

    // 1. Legacy v1 preset (no ownerHash) MUST survive preserveUnmigratedLegacy: true
    const legacyV1 = JSON.stringify({
      state: {
        settings: {
          ...createDefaultPromptStudioSettings(),
          overrides: { "write:auto": { directive: "Keep my legacy preset" } },
        },
      },
      version: 1,
    });
    storeMap.set(PROMPT_STUDIO_STORAGE_KEY, legacyV1);

    usePromptStudioStore.getState().resetCloudSession({ preserveUnmigratedLegacy: true });
    expect(fakeStorage.getItem(PROMPT_STUDIO_STORAGE_KEY)).toBe(legacyV1);

    // 2. Post-8B payload with ownerHash MUST be wiped even on preserveUnmigratedLegacy: true
    const post8b = JSON.stringify({
      state: {
        settings: createDefaultPromptStudioSettings(),
        ownerHash: "abcdef1234567890",
        cloudVersion: 2,
      },
      version: 2,
    });
    storeMap.set(PROMPT_STUDIO_STORAGE_KEY, post8b);
    usePromptStudioStore.getState().resetCloudSession({ preserveUnmigratedLegacy: true });
    expect(fakeStorage.getItem(PROMPT_STUDIO_STORAGE_KEY)).toBeNull();

    // 3. Unconditional resetCloudSession() (logout) wipes legacy too
    storeMap.set(PROMPT_STUDIO_STORAGE_KEY, legacyV1);
    usePromptStudioStore.getState().resetCloudSession();
    expect(fakeStorage.getItem(PROMPT_STUDIO_STORAGE_KEY)).toBeNull();
  });

  it("Phase 8B: single-flight hydrate merges legacy v1 presets before reading state, handles 409 error metadata, and debounces edits", async () => {
    vi.useFakeTimers();
    const storeMap = new Map<string, string>();
    const legacyV1 = JSON.stringify({
      state: {
        settings: {
          ...createDefaultPromptStudioSettings(),
          overrides: { "write:auto": { directive: "Local legacy write" } },
        },
      },
      version: 1,
    });
    storeMap.set(PROMPT_STUDIO_STORAGE_KEY, legacyV1);
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => storeMap.get(k) ?? null,
        setItem: (k: string, v: string) => storeMap.set(k, v),
        removeItem: (k: string) => storeMap.delete(k),
      },
    });

    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (!init?.method || init.method === "GET") {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              exists: true,
              ownerHash: "1111222233334444",
              version: 1,
              updatedAt: "2026-12-23T00:00:00Z",
              settings: {
                ...createDefaultPromptStudioSettings(),
                overrides: { "expand:expand": { directive: "Cloud expand" } },
              },
            },
          }),
          { status: 200 }
        );
      }
      const body = JSON.parse(String(init.body)) as { expectedVersion: number };
      if (body.expectedVersion === 1) {
        // Simulate 409 conflict with metadata inside json.error
        return new Response(
          JSON.stringify({
            success: false,
            error: {
              code: "STALE_PROMPT_STUDIO_SETTINGS",
              message: "Conflict",
              serverVersion: 2,
              serverSettings: {
                ...createDefaultPromptStudioSettings(),
                overrides: { "expand:expand": { directive: "Cloud expand v2" } },
              },
            },
          }),
          { status: 409 }
        );
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            ownerHash: "1111222233334444",
            version: 3,
            updatedAt: "2026-12-23T01:00:00Z",
            settings: createDefaultPromptStudioSettings(),
          },
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    // Double invoke (React Strict Mode) fires strictly 1 GET
    await Promise.all([hydratePromptStudioFromCloud(), hydratePromptStudioFromCloud()]);
    const getCalls = fetchMock.mock.calls.filter((c) => !c[1]?.method || c[1].method === "GET");
    expect(getCalls).toHaveLength(1);
    expect(usePromptStudioStore.getState().settings.overrides["write:auto"]?.directive).toBe(
      "Local legacy write"
    );
    expect(usePromptStudioStore.getState().settings.overrides["expand:expand"]?.directive).toBe(
      "Cloud expand v2"
    );
    expect(usePromptStudioStore.getState().cloudVersion).toBe(3);

    // Debounced edit fires PUT after 800ms
    const putCountBefore = fetchMock.mock.calls.filter((c) => c[1]?.method === "PUT").length;
    usePromptStudioStore.getState().setShowPromptInspector(true);
    expect(fetchMock.mock.calls.filter((c) => c[1]?.method === "PUT").length).toBe(putCountBefore);
    await vi.advanceTimersByTimeAsync(850);
    expect(fetchMock.mock.calls.filter((c) => c[1]?.method === "PUT").length).toBe(
      putCountBefore + 1
    );
  });

  it("Phase 8B: discards local presets when remote ownerHash differs (cross-account isolation)", async () => {
    usePromptStudioStore.setState({
      ownerHash: "aaaa1111aaaa1111",
      cloudVersion: 2,
      settings: {
        ...createDefaultPromptStudioSettings(),
        overrides: { "write:auto": { directive: "Account A private preset" } },
      },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              success: true,
              data: {
                exists: false,
                ownerHash: "bbbb2222bbbb2222",
                version: 0,
                updatedAt: null,
                settings: createDefaultPromptStudioSettings(),
              },
            }),
            { status: 200 }
          )
      )
    );

    await hydratePromptStudioFromCloud();
    expect(usePromptStudioStore.getState().ownerHash).toBe("bbbb2222bbbb2222");
    expect(usePromptStudioStore.getState().settings.overrides).toEqual({});
  });
});
