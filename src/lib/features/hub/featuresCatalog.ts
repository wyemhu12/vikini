// /lib/features/hub/featuresCatalog.ts
// Typed catalog of the 9 core Vikini feature groups with bilingual copy & real-world examples.

import type { TranslationKey } from "@/lib/utils/translations";

export type FeatureIconId =
  | "message-square"
  | "audio-lines"
  | "mic"
  | "sparkles"
  | "folder-kanban"
  | "image"
  | "book-open"
  | "cpu"
  | "shield-check";

export interface FeatureCatalogEntry {
  id: string;
  titleKey: TranslationKey;
  summaryKey: TranslationKey;
  exampleKeys: readonly [TranslationKey, TranslationKey];
  href: string;
  icon: FeatureIconId;
}

export const FEATURES_CATALOG: readonly FeatureCatalogEntry[] = [
  {
    id: "chat-router",
    titleKey: "featGroupChatTitle",
    summaryKey: "featGroupChatSummary",
    exampleKeys: ["featGroupChatEx1", "featGroupChatEx2"],
    href: "/",
    icon: "message-square",
  },
  {
    id: "vikini-live",
    titleKey: "featGroupLiveTitle",
    summaryKey: "featGroupLiveSummary",
    exampleKeys: ["featGroupLiveEx1", "featGroupLiveEx2"],
    href: "/",
    icon: "audio-lines",
  },
  {
    id: "smart-dictation",
    titleKey: "featGroupDictationTitle",
    summaryKey: "featGroupDictationSummary",
    exampleKeys: ["featGroupDictationEx1", "featGroupDictationEx2"],
    href: "/",
    icon: "mic",
  },
  {
    id: "gems-personas",
    titleKey: "featGroupGemsTitle",
    summaryKey: "featGroupGemsSummary",
    exampleKeys: ["featGroupGemsEx1", "featGroupGemsEx2"],
    href: "/features/gems",
    icon: "sparkles",
  },
  {
    id: "projects-rag",
    titleKey: "featGroupProjectsTitle",
    summaryKey: "featGroupProjectsSummary",
    exampleKeys: ["featGroupProjectsEx1", "featGroupProjectsEx2"],
    href: "/",
    icon: "folder-kanban",
  },
  {
    id: "image-studio",
    titleKey: "featGroupImageTitle",
    summaryKey: "featGroupImageSummary",
    exampleKeys: ["featGroupImageEx1", "featGroupImageEx2"],
    href: "/images",
    icon: "image",
  },
  {
    id: "novelcrafter",
    titleKey: "featGroupNovelTitle",
    summaryKey: "featGroupNovelSummary",
    exampleKeys: ["featGroupNovelEx1", "featGroupNovelEx2"],
    href: "/novelcrafter",
    icon: "book-open",
  },
  {
    id: "strata-local",
    titleKey: "featGroupLocalTitle",
    summaryKey: "featGroupLocalSummary",
    exampleKeys: ["featGroupLocalEx1", "featGroupLocalEx2"],
    href: "/",
    icon: "cpu",
  },
  {
    id: "security-byok",
    titleKey: "featGroupSecurityTitle",
    summaryKey: "featGroupSecuritySummary",
    exampleKeys: ["featGroupSecurityEx1", "featGroupSecurityEx2"],
    href: "/features?tab=limits",
    icon: "shield-check",
  },
] as const;
