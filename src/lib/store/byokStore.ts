"use client";

import { create } from "zustand";
import {
  formatRedactedError,
  purgeLegacyLocalByokKeys,
  type ByokStatusDto,
} from "@/lib/features/byok/byokHelpers";
import { logger } from "@/lib/utils/logger";

let mutationVersion = 0;
let inFlightFetch: Promise<ByokStatusDto | null> | null = null;

export function getByokMutationVersion(): number {
  return mutationVersion;
}

interface ByokStoreState {
  configured: boolean;
  keyHint: string | null;
  updatedAt: string | null;
  loaded: boolean;
  loading: boolean;
  error: string | null;
  fetchStatus: (options?: { force?: boolean }) => Promise<ByokStatusDto | null>;
  saveKey: (rawKey: string) => Promise<ByokStatusDto>;
  deleteKey: () => Promise<ByokStatusDto>;
  syncConfiguredFromServer: (configured: boolean, capturedVersion?: number) => void;
  reset: () => void;
}

const INITIAL_STATE = {
  configured: false,
  keyHint: null as string | null,
  updatedAt: null as string | null,
  loaded: false,
  loading: false,
  error: null as string | null,
};

async function parseByokResponse(res: Response): Promise<ByokStatusDto> {
  const json = (await res.json().catch(() => null)) as {
    success?: boolean;
    data?: ByokStatusDto;
    error?: { message?: string };
  } | null;

  if (!res.ok || !json?.success || !json.data) {
    throw new Error(json?.error?.message || `BYOK request failed (${res.status})`);
  }
  return json.data;
}

export const useByokStore = create<ByokStoreState>((set, get) => ({
  ...INITIAL_STATE,

  fetchStatus: async (options) => {
    purgeLegacyLocalByokKeys();
    if (!options?.force && get().loaded) {
      return {
        configured: get().configured,
        keyHint: get().keyHint,
        updatedAt: get().updatedAt,
      };
    }
    if (!options?.force && inFlightFetch) {
      return inFlightFetch;
    }

    const startVersion = mutationVersion;
    set({ loading: true, error: null });

    let promise: Promise<ByokStatusDto | null> | null = null;
    promise = (async (): Promise<ByokStatusDto | null> => {
      try {
        const res = await fetch("/api/user/byok", { cache: "no-store" });
        const status = await parseByokResponse(res);
        if (mutationVersion !== startVersion) return null;
        set({
          configured: status.configured,
          keyHint: status.keyHint,
          updatedAt: status.updatedAt,
          error: null,
        });
        return status;
      } catch (err: unknown) {
        const safeMsg = formatRedactedError(err);
        logger.error(`[byokStore] Failed to load BYOK status: ${safeMsg}`);
        if (mutationVersion === startVersion) {
          set({
            configured: false,
            keyHint: null,
            updatedAt: null,
            error: safeMsg,
          });
        }
        return null;
      } finally {
        if (mutationVersion === startVersion) {
          set({ loaded: true, loading: false });
        }
        if (promise !== null && inFlightFetch === promise) {
          inFlightFetch = null;
        }
      }
    })();

    inFlightFetch = promise;
    return promise;
  },

  saveKey: async (rawKey) => {
    purgeLegacyLocalByokKeys();
    const res = await fetch("/api/user/byok", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ apiKey: rawKey }),
    });
    const status = await parseByokResponse(res);
    mutationVersion += 1;
    inFlightFetch = null;
    set({
      configured: status.configured,
      keyHint: status.keyHint,
      updatedAt: status.updatedAt,
      loaded: true,
      loading: false,
      error: null,
    });
    return status;
  },

  deleteKey: async () => {
    purgeLegacyLocalByokKeys();
    const res = await fetch("/api/user/byok", {
      method: "DELETE",
      cache: "no-store",
    });
    const status = await parseByokResponse(res);
    mutationVersion += 1;
    inFlightFetch = null;
    set({
      configured: false,
      keyHint: null,
      updatedAt: null,
      loaded: true,
      loading: false,
      error: null,
    });
    return status;
  },

  syncConfiguredFromServer: (configured, capturedVersion) => {
    if (capturedVersion !== undefined && capturedVersion !== mutationVersion) {
      return;
    }
    set((prev) => ({
      configured,
      keyHint: configured ? prev.keyHint : null,
      updatedAt: configured ? prev.updatedAt : null,
    }));
  },

  reset: () => {
    mutationVersion += 1;
    inFlightFetch = null;
    purgeLegacyLocalByokKeys();
    set({ ...INITIAL_STATE });
  },
}));
