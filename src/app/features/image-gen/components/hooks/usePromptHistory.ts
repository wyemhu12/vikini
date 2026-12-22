"use client";

import { useState, useEffect, useCallback, useRef } from "react";

const HISTORY_KEY = "vikini-prompt-history";
const MAX_HISTORY = 30;

export function usePromptHistory() {
  const [promptHistory, setPromptHistory] = useState<string[]>([]);
  const historyRef = useRef<string[]>([]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(HISTORY_KEY);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const valid = parsed.filter((item): item is string => typeof item === "string");
          historyRef.current = valid;
          setPromptHistory(valid);
        }
      }
    } catch {
      /* ignore storage errors */
    }
  }, []);

  const addToPromptHistory = useCallback((p: string) => {
    setPromptHistory((prev) => {
      const deduped = prev.filter((h) => h !== p);
      const next = [p, ...deduped].slice(0, MAX_HISTORY);
      historyRef.current = next;
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      } catch {
        /* ignore quota / storage errors */
      }
      return next;
    });
  }, []);

  const clearPromptHistory = useCallback((): string[] => {
    const snapshot = [...historyRef.current];
    historyRef.current = [];
    setPromptHistory([]);
    try {
      localStorage.removeItem(HISTORY_KEY);
    } catch {
      /* ignore storage errors */
    }
    return snapshot;
  }, []);

  const restorePromptHistory = useCallback((items: readonly string[]) => {
    if (items.length === 0) return;
    setPromptHistory((prev) => {
      const seen = new Set<string>();
      const merged: string[] = [];
      // Keep any prompt added after clearing ahead of restored entries.
      for (const entry of [...prev, ...items]) {
        if (!seen.has(entry)) {
          seen.add(entry);
          merged.push(entry);
        }
      }
      const next = merged.slice(0, MAX_HISTORY);
      historyRef.current = next;
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      } catch {
        /* ignore quota / storage errors */
      }
      return next;
    });
  }, []);

  return { promptHistory, addToPromptHistory, clearPromptHistory, restorePromptHistory };
}
