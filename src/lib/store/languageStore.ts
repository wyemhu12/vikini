"use client";

import { useCallback, useMemo } from "react";
import { create } from "zustand";
import { translations, type TranslationKey } from "@/lib/utils/translations";

export const LANGS = ["vi", "en"] as const;

export type Language = (typeof LANGS)[number];
export type SupportedLanguage = Language;

// Define the store type
interface LanguageState {
  language: "vi" | "en";
  setLanguage: (lang: "vi" | "en") => void;
}

export const useLanguageStore = create<LanguageState>((set) => ({
  language: "en", // Default to English
  setLanguage: (lang) => set({ language: lang }),
}));

export function useLanguage() {
  const language = useLanguageStore((s) => s.language);
  const setLanguage = useLanguageStore((s) => s.setLanguage);

  const dict = useMemo(() => {
    return (translations?.[language] || translations?.en || {}) as Record<string, string>;
  }, [language]);

  const t = useCallback(
    (key: TranslationKey): string => {
      if (!key) return "";
      return (
        dict?.[key] ??
        (translations?.en as Record<string, string>)?.[key] ??
        (translations?.vi as Record<string, string>)?.[key] ??
        String(key)
      );
    },
    [dict]
  );

  return { language, setLanguage, t, langs: LANGS };
}
