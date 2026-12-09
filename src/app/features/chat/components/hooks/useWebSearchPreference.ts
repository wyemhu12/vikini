// /app/features/chat/components/hooks/useWebSearchPreference.ts
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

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
 * Client-side preference store for Web Search & Always Search toggles.
 * - Persists to localStorage keys: vikini.webSearch & vikini.alwaysSearch ("1" | "0")
 * - Mirrors to cookies: webSearchEnabled & alwaysSearch ("1" | "0")
 * - Enforces bidirectional invariant: disabling webSearch disables alwaysSearch;
 *   enabling alwaysSearch enables webSearch.
 * - Tracks server-reported capability & effective enablement via SSE meta.
 */
export function useWebSearchPreference() {
  const [webSearchEnabled, setWebSearchEnabled] = useState(false);
  const [alwaysSearch, setAlwaysSearch] = useState(false);
  const [serverWebSearch, setServerWebSearch] = useState<boolean | null>(null); // null | boolean
  const [serverWebSearchAvailable, setServerWebSearchAvailable] = useState<boolean | null>(null); // null | boolean
  const webSearchRef = useRef(false);
  const alwaysSearchRef = useRef(false);

  const getCookie = useCallback((name: string): string | null => {
    if (typeof document === "undefined") return null;
    const cookies = document.cookie ? document.cookie.split("; ") : [];
    for (const c of cookies) {
      const [k, ...rest] = c.split("=");
      if (k === name) return decodeURIComponent(rest.join("="));
    }
    return null;
  }, []);

  const setCookie = useCallback((name: string, value: string): void => {
    if (typeof document === "undefined") return;

    const parts = [
      `${name}=${encodeURIComponent(value)}`,
      "path=/",
      "max-age=31536000",
      "samesite=lax",
    ];

    try {
      if (typeof window !== "undefined" && window.location?.protocol === "https:") {
        parts.push("secure");
      }
    } catch {
      // Ignore errors
    }

    document.cookie = parts.join("; ");
  }, []);

  const persistWebSearch = useCallback(
    (enabled: boolean): void => {
      const encoded = enabled ? "1" : "0";
      safeSetStorage("vikini.webSearch", encoded);
      setCookie("webSearchEnabled", encoded);
    },
    [setCookie]
  );

  const persistAlwaysSearch = useCallback(
    (enabled: boolean): void => {
      const encoded = enabled ? "1" : "0";
      safeSetStorage("vikini.alwaysSearch", encoded);
      setCookie("alwaysSearch", encoded);
    },
    [setCookie]
  );

  // Initialize preference from localStorage (preferred) then cookie, normalizing contradictory state.
  useEffect(() => {
    let initialWeb = false;
    const webLs = safeGetStorage("vikini.webSearch");
    if (webLs === "1" || webLs === "0") {
      initialWeb = webLs === "1";
      setCookie("webSearchEnabled", webLs);
    } else {
      const webCookie = getCookie("webSearchEnabled");
      if (webCookie === "1" || webCookie === "0") {
        initialWeb = webCookie === "1";
      }
    }

    const alwaysLs = safeGetStorage("vikini.alwaysSearch");
    const hasAlwaysLs = alwaysLs === "1" || alwaysLs === "0";
    const alwaysCookie = hasAlwaysLs ? null : getCookie("alwaysSearch");
    const rawAlways = hasAlwaysLs ? alwaysLs === "1" : alwaysCookie === "1";

    const effectiveAlways = initialWeb && rawAlways;
    const needsNormalize = !initialWeb && rawAlways;

    if (needsNormalize) {
      persistAlwaysSearch(false);
    } else if (hasAlwaysLs) {
      setCookie("alwaysSearch", effectiveAlways ? "1" : "0");
    }

    webSearchRef.current = initialWeb;
    alwaysSearchRef.current = effectiveAlways;
    setWebSearchEnabled(initialWeb);
    setAlwaysSearch(effectiveAlways);
  }, [getCookie, persistAlwaysSearch, setCookie]);

  const toggleWebSearch = useCallback(() => {
    const next = !webSearchRef.current;
    webSearchRef.current = next;
    setWebSearchEnabled(next);
    persistWebSearch(next);

    if (!next) {
      alwaysSearchRef.current = false;
      setAlwaysSearch(false);
      persistAlwaysSearch(false);
    }
  }, [persistAlwaysSearch, persistWebSearch]);

  const toggleAlwaysSearch = useCallback(() => {
    const next = !alwaysSearchRef.current;
    alwaysSearchRef.current = next;
    setAlwaysSearch(next);
    persistAlwaysSearch(next);

    if (next && !webSearchRef.current) {
      webSearchRef.current = true;
      setWebSearchEnabled(true);
      persistWebSearch(true);
    }
  }, [persistAlwaysSearch, persistWebSearch]);

  /** Applies web search meta reported by the server over SSE. */
  const applyServerMeta = useCallback(
    ({
      enabled,
      available,
      smartSuppressed,
    }: {
      enabled?: boolean;
      available?: boolean;
      smartSuppressed?: boolean;
    }) => {
      if (typeof available === "boolean") setServerWebSearchAvailable(available);
      if (smartSuppressed) return;
      if (typeof enabled === "boolean") setServerWebSearch(enabled);
    },
    []
  );

  const serverHint = useMemo(() => {
    return serverWebSearchAvailable === false
      ? " (server: feature OFF)"
      : serverWebSearch === false && webSearchEnabled
        ? " (server: OFF)"
        : "";
  }, [serverWebSearchAvailable, serverWebSearch, webSearchEnabled]);

  return {
    webSearchEnabled,
    toggleWebSearch,
    alwaysSearch,
    toggleAlwaysSearch,

    serverWebSearch,
    setServerWebSearch,
    serverWebSearchAvailable,
    setServerWebSearchAvailable,
    applyServerMeta,
    serverHint,
  };
}
