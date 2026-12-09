"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isStrataLocalModel } from "@/lib/core/modelRegistry";

const STORAGE_KEY = "vikini.autoRouter";

function safeGetStorage(key: string): string | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeSetStorage(key: string, value: string): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage quota or private-mode security errors
  }
}

/**
 * Client-side preference store for Auto Model & Thinking Router.
 * Persists to `localStorage` (`vikini.autoRouter`, default off) and
 * reports effective status disabled when local Strata model is active.
 */
export function useAutoRouterPreference(currentModel?: string) {
  const [autoRouterEnabled, setAutoRouterEnabled] = useState(false);
  const enabledRef = useRef(false);

  useEffect(() => {
    const stored = safeGetStorage(STORAGE_KEY);
    const initial = stored === "1";
    enabledRef.current = initial;
    setAutoRouterEnabled(initial);
  }, []);

  const toggleAutoRouter = useCallback(() => {
    const next = !enabledRef.current;
    enabledRef.current = next;
    setAutoRouterEnabled(next);
    safeSetStorage(STORAGE_KEY, next ? "1" : "0");
  }, []);

  const isLocal = Boolean(currentModel && isStrataLocalModel(currentModel));
  const effectiveAutoRouter = autoRouterEnabled && !isLocal;

  return {
    autoRouterEnabled,
    effectiveAutoRouter,
    isAutoRouterDisabledByLocal: isLocal,
    toggleAutoRouter,
  };
}
