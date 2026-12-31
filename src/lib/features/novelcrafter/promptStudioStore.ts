// /lib/features/novelcrafter/promptStudioStore.ts
// Persisted Zustand store for Novelcrafter Prompt Studio (skipHydration + safeLocalStorage + Cloud Sync)

import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import { logger } from "@/lib/utils/logger";
import type { NovelcrafterPromptActionKey } from "./promptActions";
import {
  applyPreset,
  createCustomPreset,
  createDefaultPromptStudioSettings,
  deleteCustomPreset,
  hasCustomPromptStudioSettings,
  importCustomPreset,
  mergePromptStudioSettings,
  resetActionOverride,
  resetAllPromptOverrides,
  sanitizePromptStudioSettings,
  setActionOverride,
  setAiOutputLanguage as setAiOutputLanguageSetting,
  setShowPromptInspector as setPromptInspectorSetting,
  type CreateCustomPresetResult,
  type PromptActionOverride,
  type PromptOverrideMap,
  type PromptStudioSettings,
} from "./promptStudioSettings";
import type { NovelcrafterAiOutputLanguage } from "./storyConstants";

const storeLogger = logger.withContext("promptStudioStore");

export const PROMPT_STUDIO_STORAGE_KEY = "vikini:novelcrafter:prompt-studio" as const;
const CLOUD_SYNC_DEBOUNCE_MS = 800;

export type PromptStudioCloudSyncStatus = "idle" | "hydrating" | "saving" | "synced" | "error";

export interface PromptStudioStoreState {
  settings: PromptStudioSettings;
  persistErrorAt: number | null;
  ownerHash: string | null;
  cloudVersion: number | null;
  cloudSyncStatus: PromptStudioCloudSyncStatus;
  cloudSyncErrorAt: number | null;
  setActionOverride: (key: NovelcrafterPromptActionKey, next: PromptActionOverride) => void;
  resetActionOverride: (key: NovelcrafterPromptActionKey) => void;
  resetAllOverrides: () => void;
  applyPreset: (presetId: string) => void;
  createCustomPreset: (name: string) => CreateCustomPresetResult;
  importCustomPreset: (name: string, overrides: PromptOverrideMap) => CreateCustomPresetResult;
  deleteCustomPreset: (presetId: string) => void;
  setShowPromptInspector: (enabled: boolean) => void;
  setAiOutputLanguage: (language: NovelcrafterAiOutputLanguage) => void;
  clearPersistError: () => void;
  clearCloudSyncError: () => void;
  recordPersistError: (timestamp?: number) => void;
  setCloudSyncState: (patch: {
    ownerHash?: string | null;
    cloudVersion?: number | null;
    cloudSyncStatus?: PromptStudioCloudSyncStatus;
    cloudSyncErrorAt?: number | null;
    settings?: PromptStudioSettings;
  }) => void;
  resetCloudSession: (options?: { preserveUnmigratedLegacy?: boolean }) => void;
}

let isRecordingPersistError = false;
let isSuppressingLocalPersist = false;
let hydrateEpoch = 0;
let inFlightHydratePromise: Promise<void> | null = null;
let cloudSyncTimer: ReturnType<typeof setTimeout> | null = null;

function clearCloudSyncTimer(): void {
  if (cloudSyncTimer !== null) {
    clearTimeout(cloudSyncTimer);
    cloudSyncTimer = null;
  }
}

function normalizeOwnerHash(raw: unknown): string | null {
  return typeof raw === "string" && raw.trim().length > 0 ? raw.trim() : null;
}

function normalizeCloudVersion(raw: unknown): number | null {
  return typeof raw === "number" && Number.isInteger(raw) && raw >= 0 ? raw : null;
}

const safeLocalStorage: StateStorage = {
  getItem: (name: string): string | null => {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem(name);
      if (!raw) return null;
      JSON.parse(raw);
      return raw;
    } catch (err: unknown) {
      storeLogger.warn(
        "Corrupted or unreadable Prompt Studio storage, falling back to default:",
        err
      );
      return null;
    }
  },
  setItem: (name: string, value: string): void => {
    if (typeof window === "undefined" || isRecordingPersistError || isSuppressingLocalPersist) {
      return;
    }
    try {
      window.localStorage.setItem(name, value);
    } catch (err: unknown) {
      storeLogger.warn("Failed to persist Prompt Studio settings to localStorage:", err);
      isRecordingPersistError = true;
      try {
        usePromptStudioStore.getState().recordPersistError(Date.now());
      } finally {
        isRecordingPersistError = false;
      }
    }
  },
  removeItem: (name: string): void => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.removeItem(name);
    } catch (err: unknown) {
      storeLogger.warn("Failed to remove Prompt Studio storage key:", err);
    }
  },
};

function settingsDiffer(a: PromptStudioSettings, b: PromptStudioSettings): boolean {
  return JSON.stringify(a) !== JSON.stringify(b);
}

interface CloudGetResponse {
  success?: boolean;
  data?: {
    exists: boolean;
    ownerHash: string;
    settings: PromptStudioSettings;
    version: number;
    updatedAt: string | null;
  };
  error?: { message?: string; code?: string };
}

interface CloudPutResponse {
  success?: boolean;
  data?: {
    ownerHash: string;
    settings: PromptStudioSettings;
    version: number;
    updatedAt: string | null;
  };
  error?: {
    message?: string;
    code?: string;
    serverSettings?: PromptStudioSettings;
    serverVersion?: number;
    updatedAt?: string | null;
  };
}

async function pushPromptStudioToCloud(
  settingsToSave: PromptStudioSettings,
  expectedVersion: number,
  epoch: number,
  allowConflictRetry = true
): Promise<boolean> {
  usePromptStudioStore.getState().setCloudSyncState({
    cloudSyncStatus: "saving",
    cloudSyncErrorAt: null,
  });
  try {
    const res = await fetch("/api/novelcrafter/prompt-studio", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({
        settings: settingsToSave,
        expectedVersion,
      }),
    });
    const json = (await res.json().catch(() => null)) as CloudPutResponse | null;
    if (epoch !== hydrateEpoch) return false;

    if (res.status === 409 && json?.error?.code === "STALE_PROMPT_STUDIO_SETTINGS") {
      if (
        allowConflictRetry &&
        json.error.serverSettings &&
        typeof json.error.serverVersion === "number"
      ) {
        const merged = mergePromptStudioSettings(
          usePromptStudioStore.getState().settings,
          sanitizePromptStudioSettings(json.error.serverSettings)
        );
        usePromptStudioStore.getState().setCloudSyncState({
          settings: merged,
          cloudVersion: json.error.serverVersion,
        });
        return pushPromptStudioToCloud(merged, json.error.serverVersion, epoch, false);
      }
      usePromptStudioStore.getState().setCloudSyncState({
        cloudSyncStatus: "error",
        cloudSyncErrorAt: Date.now(),
      });
      return false;
    }

    if (!res.ok || !json?.success || !json.data) {
      throw new Error(json?.error?.message || `Cloud sync failed (${res.status})`);
    }

    if (epoch !== hydrateEpoch) return false;
    usePromptStudioStore.getState().setCloudSyncState({
      ownerHash: json.data.ownerHash,
      cloudVersion: json.data.version,
      cloudSyncStatus: "synced",
      cloudSyncErrorAt: null,
    });
    return true;
  } catch (err: unknown) {
    if (epoch !== hydrateEpoch) return false;
    storeLogger.warn("Prompt Studio cloud sync failed:", err);
    usePromptStudioStore.getState().setCloudSyncState({
      cloudSyncStatus: "error",
      cloudSyncErrorAt: Date.now(),
    });
    return false;
  }
}

function scheduleCloudSync(): void {
  const { ownerHash } = usePromptStudioStore.getState();
  if (!ownerHash) return;
  clearCloudSyncTimer();
  const scheduledEpoch = hydrateEpoch;
  cloudSyncTimer = setTimeout(() => {
    cloudSyncTimer = null;
    if (scheduledEpoch !== hydrateEpoch) return;
    const state = usePromptStudioStore.getState();
    if (!state.ownerHash) return;
    void pushPromptStudioToCloud(state.settings, state.cloudVersion ?? 0, scheduledEpoch);
  }, CLOUD_SYNC_DEBOUNCE_MS);
}

export const usePromptStudioStore = create<PromptStudioStoreState>()(
  persist(
    (set, get) => ({
      settings: createDefaultPromptStudioSettings(),
      persistErrorAt: null,
      ownerHash: null,
      cloudVersion: null,
      cloudSyncStatus: "idle",
      cloudSyncErrorAt: null,
      setActionOverride: (key, next) => {
        set((state) => ({
          persistErrorAt: null,
          settings: setActionOverride(state.settings, key, next),
        }));
        scheduleCloudSync();
      },
      resetActionOverride: (key) => {
        set((state) => ({
          persistErrorAt: null,
          settings: resetActionOverride(state.settings, key),
        }));
        scheduleCloudSync();
      },
      resetAllOverrides: () => {
        set((state) => ({
          persistErrorAt: null,
          settings: resetAllPromptOverrides(state.settings),
        }));
        scheduleCloudSync();
      },
      applyPreset: (presetId) => {
        set((state) => ({
          persistErrorAt: null,
          settings: applyPreset(state.settings, presetId),
        }));
        scheduleCloudSync();
      },
      createCustomPreset: (name) => {
        set({ persistErrorAt: null });
        const result = createCustomPreset(get().settings, name);
        if (result.ok) {
          set({ settings: result.settings });
          scheduleCloudSync();
        }
        return result;
      },
      importCustomPreset: (name, overrides) => {
        set({ persistErrorAt: null });
        const result = importCustomPreset(get().settings, name, overrides);
        if (result.ok) {
          set({ settings: result.settings });
          scheduleCloudSync();
        }
        return result;
      },
      deleteCustomPreset: (presetId) => {
        set((state) => ({
          persistErrorAt: null,
          settings: deleteCustomPreset(state.settings, presetId),
        }));
        scheduleCloudSync();
      },
      setShowPromptInspector: (enabled) => {
        set((state) => ({
          persistErrorAt: null,
          settings: setPromptInspectorSetting(state.settings, enabled),
        }));
        scheduleCloudSync();
      },
      setAiOutputLanguage: (language) => {
        set((state) => ({
          persistErrorAt: null,
          settings: setAiOutputLanguageSetting(state.settings, language),
        }));
        scheduleCloudSync();
      },
      clearPersistError: () => set({ persistErrorAt: null }),
      clearCloudSyncError: () => set({ cloudSyncErrorAt: null }),
      recordPersistError: (timestamp = Date.now()) => set({ persistErrorAt: timestamp }),
      setCloudSyncState: (patch) => set(patch),
      resetCloudSession: (options) => {
        hydrateEpoch += 1;
        clearCloudSyncTimer();
        inFlightHydratePromise = null;

        isSuppressingLocalPersist = true;
        try {
          set({
            settings: createDefaultPromptStudioSettings(),
            persistErrorAt: null,
            ownerHash: null,
            cloudVersion: null,
            cloudSyncStatus: "idle",
            cloudSyncErrorAt: null,
          });
        } finally {
          isSuppressingLocalPersist = false;
        }

        if (!options?.preserveUnmigratedLegacy) {
          safeLocalStorage.removeItem(PROMPT_STUDIO_STORAGE_KEY);
          return;
        }

        if (typeof window === "undefined") return;
        const raw = safeLocalStorage.getItem(PROMPT_STUDIO_STORAGE_KEY);
        if (typeof raw !== "string" || !raw) return;
        try {
          const parsed = JSON.parse(raw) as { state?: { ownerHash?: unknown } } | null;
          const storedOwnerHash = normalizeOwnerHash(parsed?.state?.ownerHash);
          if (storedOwnerHash) {
            safeLocalStorage.removeItem(PROMPT_STUDIO_STORAGE_KEY);
          }
        } catch {
          safeLocalStorage.removeItem(PROMPT_STUDIO_STORAGE_KEY);
        }
      },
    }),
    {
      name: PROMPT_STUDIO_STORAGE_KEY,
      version: 2,
      storage: createJSONStorage(() => safeLocalStorage),
      skipHydration: true,
      partialize: (state) => ({
        settings: state.settings,
        ownerHash: state.ownerHash,
        cloudVersion: state.cloudVersion,
      }),
      migrate: (persisted) => {
        const p = (persisted ?? {}) as {
          settings?: unknown;
          ownerHash?: unknown;
          cloudVersion?: unknown;
        };
        return {
          settings: sanitizePromptStudioSettings(p.settings),
          ownerHash: normalizeOwnerHash(p.ownerHash),
          cloudVersion: normalizeCloudVersion(p.cloudVersion),
        };
      },
      merge: (persisted, currentState) => {
        const p = (persisted ?? {}) as {
          settings?: unknown;
          ownerHash?: unknown;
          cloudVersion?: unknown;
        };
        return {
          ...currentState,
          settings: sanitizePromptStudioSettings(p.settings),
          ownerHash: normalizeOwnerHash(p.ownerHash),
          cloudVersion: normalizeCloudVersion(p.cloudVersion),
        };
      },
    }
  )
);

/**
 * Re-reads localStorage into the Zustand store so edits made in another tab
 * (/novelcrafter/prompts) are always picked up before starting a stream.
 */
export async function ensurePromptStudioHydrated(): Promise<void> {
  try {
    await usePromptStudioStore.persist.rehydrate();
  } catch (err: unknown) {
    storeLogger.warn("Failed to rehydrate Prompt Studio store:", err);
  }
}

/**
 * Single-flight cloud hydration & first-sync merge for authenticated users.
 * Always awaits localStorage rehydration BEFORE reading current store state.
 */
export async function hydratePromptStudioFromCloud(): Promise<void> {
  if (inFlightHydratePromise) return inFlightHydratePromise;

  const epoch = hydrateEpoch;
  let runRef: Promise<void> | null = null;
  const run = (async (): Promise<void> => {
    await ensurePromptStudioHydrated();
    if (epoch !== hydrateEpoch) return;

    usePromptStudioStore.getState().setCloudSyncState({
      cloudSyncStatus: "hydrating",
      cloudSyncErrorAt: null,
    });

    try {
      const res = await fetch("/api/novelcrafter/prompt-studio", { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as CloudGetResponse | null;
      if (epoch !== hydrateEpoch) return;
      if (!res.ok || !json?.success || !json.data) {
        throw new Error(json?.error?.message || `Failed to load Prompt Studio (${res.status})`);
      }

      const remote = json.data;
      const remoteSettings = sanitizePromptStudioSettings(remote.settings);
      const local = usePromptStudioStore.getState();

      // Cross-account isolation: if persisted localStorage belongs to another user, discard it.
      if (local.ownerHash !== null && local.ownerHash !== remote.ownerHash) {
        usePromptStudioStore.getState().setCloudSyncState({
          settings: remoteSettings,
          ownerHash: remote.ownerHash,
          cloudVersion: remote.exists ? remote.version : 0,
          cloudSyncStatus: "synced",
          cloudSyncErrorAt: null,
        });
        return;
      }

      if (!remote.exists) {
        const hasLocalCustom = hasCustomPromptStudioSettings(local.settings);
        if (hasLocalCustom) {
          // Keep cloudVersion null until initial PUT expectedVersion: 0 succeeds so offline retry still merges.
          usePromptStudioStore.getState().setCloudSyncState({
            ownerHash: remote.ownerHash,
            cloudVersion: null,
          });
          await pushPromptStudioToCloud(local.settings, 0, epoch);
        } else {
          usePromptStudioStore.getState().setCloudSyncState({
            ownerHash: remote.ownerHash,
            cloudVersion: 0,
            cloudSyncStatus: "synced",
            cloudSyncErrorAt: null,
          });
        }
        return;
      }

      // First sync or retry after failed initial offline PUT -> merge local + cloud without dropping presets.
      if (local.cloudVersion === null || local.cloudVersion === 0) {
        const merged = mergePromptStudioSettings(local.settings, remoteSettings);
        usePromptStudioStore.getState().setCloudSyncState({
          settings: merged,
          ownerHash: remote.ownerHash,
          cloudVersion: remote.version,
          cloudSyncStatus: "synced",
          cloudSyncErrorAt: null,
        });
        if (settingsDiffer(merged, remoteSettings)) {
          await pushPromptStudioToCloud(merged, remote.version, epoch);
        }
        return;
      }

      if (remote.version > local.cloudVersion) {
        usePromptStudioStore.getState().setCloudSyncState({
          settings: remoteSettings,
          ownerHash: remote.ownerHash,
          cloudVersion: remote.version,
          cloudSyncStatus: "synced",
          cloudSyncErrorAt: null,
        });
        return;
      }

      usePromptStudioStore.getState().setCloudSyncState({
        ownerHash: remote.ownerHash,
        cloudSyncStatus: "synced",
        cloudSyncErrorAt: null,
      });
    } catch (err: unknown) {
      if (epoch !== hydrateEpoch) return;
      storeLogger.warn("Prompt Studio cloud hydration failed:", err);
      usePromptStudioStore.getState().setCloudSyncState({
        cloudSyncStatus: "error",
        cloudSyncErrorAt: Date.now(),
      });
    } finally {
      if (inFlightHydratePromise === runRef) {
        inFlightHydratePromise = null;
      }
    }
  })();

  runRef = run;
  inFlightHydratePromise = run;
  return run;
}

export function subscribePromptStudioWindowSync(): () => void {
  if (typeof window === "undefined") return () => {};
  const sync = () => {
    void ensurePromptStudioHydrated();
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === PROMPT_STUDIO_STORAGE_KEY || e.key === null) sync();
  };
  sync();
  window.addEventListener("focus", sync);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener("focus", sync);
    window.removeEventListener("storage", onStorage);
  };
}
