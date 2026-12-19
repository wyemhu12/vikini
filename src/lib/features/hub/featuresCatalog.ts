// /lib/features/hub/featuresCatalog.ts
// Typed catalog of the 7 public Vikini Feature Heroes (excluding personal Local LLM),
// each with horizontal sub-feature slides, practical workflows, and FAQs.

import type { TranslationKey } from "@/lib/utils/translations";

export type FeatureIconId =
  | "message-square"
  | "audio-lines"
  | "mic"
  | "sparkles"
  | "image"
  | "book-open"
  | "shield-check";

export type FeatureAccentVariant = "indigo" | "violet" | "cyan" | "emerald" | "amber";

export type HeroVisualId =
  | "auto-router"
  | "multi-model"
  | "google-docs"
  | "live-duplex"
  | "live-vision"
  | "live-gems"
  | "image-8k-compare"
  | "image-inpaint"
  | "image-rgba-svg"
  | "novel-editor"
  | "novel-codex"
  | "novel-prompt-studio"
  | "novel-export"
  | "dictation-smart"
  | "dictation-everywhere"
  | "gems-versions"
  | "persona-tones"
  | "projects-rag"
  | "security-aes"
  | "security-ephemeral"
  | "security-byok";

export interface FeatureSlideEntry {
  id: string;
  visualId: HeroVisualId;
  tagKey: TranslationKey;
  titleKey: TranslationKey;
  descKey: TranslationKey;
  highlightKeys: readonly [TranslationKey, TranslationKey];
}

export interface FeatureHeroEntry {
  id: string;
  titleKey: TranslationKey;
  badgeKey: TranslationKey;
  headlineKey: TranslationKey;
  summaryKey: TranslationKey;
  ctaKey: TranslationKey;
  href: string;
  icon: FeatureIconId;
  accentVariant: FeatureAccentVariant;
  slides: readonly FeatureSlideEntry[];
}

export interface PracticalWorkflowEntry {
  id: string;
  titleKey: TranslationKey;
  chainKey: TranslationKey;
  descKey: TranslationKey;
  icon: FeatureIconId;
  accentVariant: FeatureAccentVariant;
}

export interface FeatureFaqEntry {
  id: string;
  questionKey: TranslationKey;
  answerKey: TranslationKey;
}

export const FEATURES_CATALOG: readonly FeatureHeroEntry[] = [
  {
    id: "chat-router",
    titleKey: "featGroupChatTitle",
    badgeKey: "heroChatBadge",
    headlineKey: "heroChatHeadline",
    summaryKey: "featGroupChatSummary",
    ctaKey: "heroChatCta",
    href: "/",
    icon: "message-square",
    accentVariant: "indigo",
    slides: [
      {
        id: "auto-router",
        visualId: "auto-router",
        tagKey: "slideChatRouterTag",
        titleKey: "slideChatRouterTitle",
        descKey: "slideChatRouterDesc",
        highlightKeys: ["featGroupChatEx1", "slideChatRouterHl2"],
      },
      {
        id: "multi-model",
        visualId: "multi-model",
        tagKey: "slideChatModelsTag",
        titleKey: "slideChatModelsTitle",
        descKey: "slideChatModelsDesc",
        highlightKeys: ["slideChatModelsHl1", "slideChatModelsHl2"],
      },
      {
        id: "google-docs",
        visualId: "google-docs",
        tagKey: "slideChatDocsTag",
        titleKey: "slideChatDocsTitle",
        descKey: "slideChatDocsDesc",
        highlightKeys: ["featGroupChatEx2", "slideChatDocsHl2"],
      },
    ],
  },
  {
    id: "vikini-live",
    titleKey: "featGroupLiveTitle",
    badgeKey: "heroLiveBadge",
    headlineKey: "heroLiveHeadline",
    summaryKey: "featGroupLiveSummary",
    ctaKey: "heroLiveCta",
    href: "/",
    icon: "audio-lines",
    accentVariant: "violet",
    slides: [
      {
        id: "live-duplex",
        visualId: "live-duplex",
        tagKey: "slideLiveDuplexTag",
        titleKey: "slideLiveDuplexTitle",
        descKey: "slideLiveDuplexDesc",
        highlightKeys: ["featGroupLiveEx2", "slideLiveDuplexHl2"],
      },
      {
        id: "live-vision",
        visualId: "live-vision",
        tagKey: "slideLiveVisionTag",
        titleKey: "slideLiveVisionTitle",
        descKey: "slideLiveVisionDesc",
        highlightKeys: ["featGroupLiveEx1", "slideLiveVisionHl2"],
      },
      {
        id: "live-gems",
        visualId: "live-gems",
        tagKey: "slideLiveGemsTag",
        titleKey: "slideLiveGemsTitle",
        descKey: "slideLiveGemsDesc",
        highlightKeys: ["slideLiveGemsHl1", "slideLiveGemsHl2"],
      },
    ],
  },
  {
    id: "image-studio",
    titleKey: "featGroupImageTitle",
    badgeKey: "heroImageBadge",
    headlineKey: "heroImageHeadline",
    summaryKey: "featGroupImageSummary",
    ctaKey: "heroImageCta",
    href: "/images",
    icon: "image",
    accentVariant: "cyan",
    slides: [
      {
        id: "image-8k-compare",
        visualId: "image-8k-compare",
        tagKey: "slideImageCompareTag",
        titleKey: "slideImageCompareTitle",
        descKey: "slideImageCompareDesc",
        highlightKeys: ["featGroupImageEx1", "slideImageCompareHl2"],
      },
      {
        id: "image-inpaint",
        visualId: "image-inpaint",
        tagKey: "slideImageInpaintTag",
        titleKey: "slideImageInpaintTitle",
        descKey: "slideImageInpaintDesc",
        highlightKeys: ["slideImageInpaintHl1", "slideImageInpaintHl2"],
      },
      {
        id: "image-rgba-svg",
        visualId: "image-rgba-svg",
        tagKey: "slideImageRgbaTag",
        titleKey: "slideImageRgbaTitle",
        descKey: "slideImageRgbaDesc",
        highlightKeys: ["featGroupImageEx2", "slideImageRgbaHl2"],
      },
    ],
  },
  {
    id: "novelcrafter",
    titleKey: "featGroupNovelTitle",
    badgeKey: "heroNovelBadge",
    headlineKey: "heroNovelHeadline",
    summaryKey: "featGroupNovelSummary",
    ctaKey: "heroNovelCta",
    href: "/novelcrafter",
    icon: "book-open",
    accentVariant: "indigo",
    slides: [
      {
        id: "novel-editor",
        visualId: "novel-editor",
        tagKey: "slideNovelEditorTag",
        titleKey: "slideNovelEditorTitle",
        descKey: "slideNovelEditorDesc",
        highlightKeys: ["slideNovelEditorHl1", "slideNovelEditorHl2"],
      },
      {
        id: "novel-codex",
        visualId: "novel-codex",
        tagKey: "slideNovelCodexTag",
        titleKey: "slideNovelCodexTitle",
        descKey: "slideNovelCodexDesc",
        highlightKeys: ["slideNovelCodexHl1", "slideNovelCodexHl2"],
      },
      {
        id: "novel-prompt-studio",
        visualId: "novel-prompt-studio",
        tagKey: "slideNovelPromptTag",
        titleKey: "slideNovelPromptTitle",
        descKey: "slideNovelPromptDesc",
        highlightKeys: ["featGroupNovelEx1", "slideNovelPromptHl2"],
      },
      {
        id: "novel-export",
        visualId: "novel-export",
        tagKey: "slideNovelExportTag",
        titleKey: "slideNovelExportTitle",
        descKey: "slideNovelExportDesc",
        highlightKeys: ["featGroupNovelEx2", "slideNovelExportHl2"],
      },
    ],
  },
  {
    id: "smart-dictation",
    titleKey: "featGroupDictationTitle",
    badgeKey: "heroDictationBadge",
    headlineKey: "heroDictationHeadline",
    summaryKey: "featGroupDictationSummary",
    ctaKey: "heroDictationCta",
    href: "/",
    icon: "mic",
    accentVariant: "violet",
    slides: [
      {
        id: "dictation-smart",
        visualId: "dictation-smart",
        tagKey: "slideDictationSmartTag",
        titleKey: "slideDictationSmartTitle",
        descKey: "slideDictationSmartDesc",
        highlightKeys: ["slideDictationSmartHl1", "slideDictationSmartHl2"],
      },
      {
        id: "dictation-everywhere",
        visualId: "dictation-everywhere",
        tagKey: "slideDictationAllTag",
        titleKey: "slideDictationAllTitle",
        descKey: "slideDictationAllDesc",
        highlightKeys: ["featGroupDictationEx1", "featGroupDictationEx2"],
      },
    ],
  },
  {
    id: "gems-projects",
    titleKey: "featGroupGemsTitle",
    badgeKey: "heroGemsBadge",
    headlineKey: "heroGemsHeadline",
    summaryKey: "featGroupGemsSummary",
    ctaKey: "heroGemsCta",
    href: "/features/gems",
    icon: "sparkles",
    accentVariant: "emerald",
    slides: [
      {
        id: "gems-versions",
        visualId: "gems-versions",
        tagKey: "slideGemsVersionsTag",
        titleKey: "slideGemsVersionsTitle",
        descKey: "slideGemsVersionsDesc",
        highlightKeys: ["featGroupGemsEx1", "slideGemsVersionsHl2"],
      },
      {
        id: "persona-tones",
        visualId: "persona-tones",
        tagKey: "slidePersonaTag",
        titleKey: "slidePersonaTitle",
        descKey: "slidePersonaDesc",
        highlightKeys: ["featGroupGemsEx2", "slidePersonaHl2"],
      },
      {
        id: "projects-rag",
        visualId: "projects-rag",
        tagKey: "slideProjectsRagTag",
        titleKey: "slideProjectsRagTitle",
        descKey: "slideProjectsRagDesc",
        highlightKeys: ["featGroupProjectsEx1", "featGroupProjectsEx2"],
      },
    ],
  },
  {
    id: "security-byok",
    titleKey: "featGroupSecurityTitle",
    badgeKey: "heroSecurityBadge",
    headlineKey: "heroSecurityHeadline",
    summaryKey: "featGroupSecuritySummary",
    ctaKey: "heroSecurityCta",
    href: "/features?tab=limits",
    icon: "shield-check",
    accentVariant: "amber",
    slides: [
      {
        id: "security-aes",
        visualId: "security-aes",
        tagKey: "slideSecurityAesTag",
        titleKey: "slideSecurityAesTitle",
        descKey: "slideSecurityAesDesc",
        highlightKeys: ["featGroupSecurityEx2", "slideSecurityAesHl2"],
      },
      {
        id: "security-ephemeral",
        visualId: "security-ephemeral",
        tagKey: "slideSecurityTokenTag",
        titleKey: "slideSecurityTokenTitle",
        descKey: "slideSecurityTokenDesc",
        highlightKeys: ["slideSecurityTokenHl1", "slideSecurityTokenHl2"],
      },
      {
        id: "security-byok",
        visualId: "security-byok",
        tagKey: "slideSecurityByokTag",
        titleKey: "slideSecurityByokTitle",
        descKey: "slideSecurityByokDesc",
        highlightKeys: ["featGroupSecurityEx1", "slideSecurityByokHl2"],
      },
    ],
  },
] as const;

export const PRACTICAL_WORKFLOWS: readonly PracticalWorkflowEntry[] = [
  {
    id: "workflow-writing",
    titleKey: "workflowWritingTitle",
    chainKey: "workflowWritingChain",
    descKey: "workflowWritingDesc",
    icon: "book-open",
    accentVariant: "indigo",
  },
  {
    id: "workflow-debug",
    titleKey: "workflowDebugTitle",
    chainKey: "workflowDebugChain",
    descKey: "workflowDebugDesc",
    icon: "audio-lines",
    accentVariant: "violet",
  },
  {
    id: "workflow-assets",
    titleKey: "workflowAssetsTitle",
    chainKey: "workflowAssetsChain",
    descKey: "workflowAssetsDesc",
    icon: "image",
    accentVariant: "cyan",
  },
] as const;

export const FEATURES_FAQS: readonly FeatureFaqEntry[] = [
  {
    id: "faq-router",
    questionKey: "featuresFaqRouterQ",
    answerKey: "featuresFaqRouterA",
  },
  {
    id: "faq-what-is-byok",
    questionKey: "featuresFaqWhatIsByokQ",
    answerKey: "featuresFaqWhatIsByokA",
  },
  {
    id: "faq-byok",
    questionKey: "featuresFaqByokQ",
    answerKey: "featuresFaqByokA",
  },
  {
    id: "faq-security",
    questionKey: "featuresFaqSecurityQ",
    answerKey: "featuresFaqSecurityA",
  },
  {
    id: "faq-onboarding",
    questionKey: "featuresFaqOnboardingQ",
    answerKey: "featuresFaqOnboardingA",
  },
] as const;
