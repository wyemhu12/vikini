import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { LEGACY_BYOK_LOCAL_STORAGE_KEYS } from "@/lib/features/byok/byokHelpers";
import { getByokMutationVersion, useByokStore } from "./byokStore";

vi.mock("@/lib/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

describe("byokStore (TC-BYOK-07)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    useByokStore.getState().reset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("dedupes concurrent fetchStatus calls and marks loaded=true in finally", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: { configured: true, keyHint: "AIza...9x2Q", updatedAt: "2026-12-18T12:00:00Z" },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    window.localStorage.setItem(LEGACY_BYOK_LOCAL_STORAGE_KEYS[0], "legacy-plaintext");
    const [r1, r2] = await Promise.all([
      useByokStore.getState().fetchStatus(),
      useByokStore.getState().fetchStatus(),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(LEGACY_BYOK_LOCAL_STORAGE_KEYS[0])).toBeNull();
    expect(r1?.configured).toBe(true);
    expect(r2?.keyHint).toBe("AIza...9x2Q");
    expect(useByokStore.getState().loaded).toBe(true);
    expect(useByokStore.getState().loading).toBe(false);
  });

  it("fails closed on fetch error while still setting loaded=true", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        json: async () => ({ success: false, error: { message: "Vault offline" } }),
      })
    );

    const status = await useByokStore.getState().fetchStatus();
    expect(status).toBeNull();
    expect(useByokStore.getState().configured).toBe(false);
    expect(useByokStore.getState().loaded).toBe(true);
    expect(useByokStore.getState().loading).toBe(false);
    expect(useByokStore.getState().error).toBe("Vault offline");
  });

  it("blocks stale syncConfiguredFromServer using mutationVersion and does not set loaded=true", async () => {
    const staleVersion = getByokMutationVersion();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: { configured: true, keyHint: "AIza...1111", updatedAt: "2026-12-18T12:00:00Z" },
        }),
      })
    );

    await useByokStore.getState().saveKey("AIzaSyValidStoreTestKey_12345678901111");
    expect(useByokStore.getState().configured).toBe(true);

    // Stale payload from before saveKey is ignored
    useByokStore.getState().syncConfiguredFromServer(false, staleVersion);
    expect(useByokStore.getState().configured).toBe(true);

    // Current version sync updates configured without forcing loaded=true after reset
    useByokStore.getState().reset();
    const freshVersion = getByokMutationVersion();
    useByokStore.getState().syncConfiguredFromServer(true, freshVersion);
    expect(useByokStore.getState().configured).toBe(true);
    expect(useByokStore.getState().loaded).toBe(false);
  });

  it("atomically purges legacy localStorage keys and clears state on reset", () => {
    for (const k of LEGACY_BYOK_LOCAL_STORAGE_KEYS) {
      window.localStorage.setItem(k, "secret");
    }
    useByokStore.setState({ configured: true, keyHint: "AIza...1234", loaded: true });

    useByokStore.getState().reset();
    expect(useByokStore.getState().configured).toBe(false);
    expect(useByokStore.getState().keyHint).toBeNull();
    expect(useByokStore.getState().loaded).toBe(false);
    for (const k of LEGACY_BYOK_LOCAL_STORAGE_KEYS) {
      expect(window.localStorage.getItem(k)).toBeNull();
    }
  });
});
