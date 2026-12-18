// lib/utils/config.ts

// Re-export translations for backward compatibility
export {
  translations,
  tVi,
  tEn,
  type TranslationKey,
  type TranslationValue,
  type Translations,
  type TranslationSet,
} from "./translations";

export function pickFirstEnv(keys: string[]): string {
  for (const k of keys) {
    const v = process.env[k];
    if (v && String(v).trim()) return String(v).trim();
  }
  return "";
}
