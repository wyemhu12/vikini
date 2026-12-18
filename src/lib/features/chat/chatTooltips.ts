// /lib/features/chat/chatTooltips.ts
// Typed bilingual registry for Chat hover tooltips (title, 1-sentence description, practical example).

import type { TranslationKey } from "@/lib/utils/translations";

export interface ChatTooltipSpec {
  titleKey: TranslationKey;
  descKey: TranslationKey;
  exampleKey: TranslationKey;
}

export const CHAT_TOOLTIPS = {
  attach: {
    titleKey: "chatTipAttachTitle",
    descKey: "chatTipAttachDesc",
    exampleKey: "chatTipAttachEx",
  },
  tools: {
    titleKey: "chatTipToolsTitle",
    descKey: "chatTipToolsDesc",
    exampleKey: "chatTipToolsEx",
  },
  optionsMobile: {
    titleKey: "chatTipOptionsMobileTitle",
    descKey: "chatTipOptionsMobileDesc",
    exampleKey: "chatTipOptionsMobileEx",
  },
  webSearch: {
    titleKey: "chatTipWebSearchTitle",
    descKey: "chatTipWebSearchDesc",
    exampleKey: "chatTipWebSearchEx",
  },
  alwaysSearch: {
    titleKey: "chatTipAlwaysSearchTitle",
    descKey: "chatTipAlwaysSearchDesc",
    exampleKey: "chatTipAlwaysSearchEx",
  },
  autoRouter: {
    titleKey: "chatTipAutoRouterTitle",
    descKey: "chatTipAutoRouterDesc",
    exampleKey: "chatTipAutoRouterEx",
  },
  gem: {
    titleKey: "chatTipGemTitle",
    descKey: "chatTipGemDesc",
    exampleKey: "chatTipGemEx",
  },
  persona: {
    titleKey: "chatTipPersonaTitle",
    descKey: "chatTipPersonaDesc",
    exampleKey: "chatTipPersonaEx",
  },
  localSampling: {
    titleKey: "chatTipLocalSamplingTitle",
    descKey: "chatTipLocalSamplingDesc",
    exampleKey: "chatTipLocalSamplingEx",
  },
  modelSelector: {
    titleKey: "chatTipModelSelectorTitle",
    descKey: "chatTipModelSelectorDesc",
    exampleKey: "chatTipModelSelectorEx",
  },
  thinking: {
    titleKey: "chatTipThinkingTitle",
    descKey: "chatTipThinkingDesc",
    exampleKey: "chatTipThinkingEx",
  },
  voiceDictation: {
    titleKey: "chatTipVoiceDictationTitle",
    descKey: "chatTipVoiceDictationDesc",
    exampleKey: "chatTipVoiceDictationEx",
  },
  liveVoice: {
    titleKey: "chatTipLiveVoiceTitle",
    descKey: "chatTipLiveVoiceDesc",
    exampleKey: "chatTipLiveVoiceEx",
  },
  send: {
    titleKey: "chatTipSendTitle",
    descKey: "chatTipSendDesc",
    exampleKey: "chatTipSendEx",
  },
  stop: {
    titleKey: "chatTipStopTitle",
    descKey: "chatTipStopDesc",
    exampleKey: "chatTipStopEx",
  },
  copyMsg: {
    titleKey: "chatTipCopyMsgTitle",
    descKey: "chatTipCopyMsgDesc",
    exampleKey: "chatTipCopyMsgEx",
  },
  tts: {
    titleKey: "chatTipTtsTitle",
    descKey: "chatTipTtsDesc",
    exampleKey: "chatTipTtsEx",
  },
  regenerate: {
    titleKey: "chatTipRegenTitle",
    descKey: "chatTipRegenDesc",
    exampleKey: "chatTipRegenEx",
  },
  editMsg: {
    titleKey: "chatTipEditMsgTitle",
    descKey: "chatTipEditMsgDesc",
    exampleKey: "chatTipEditMsgEx",
  },
  branch: {
    titleKey: "chatTipBranchTitle",
    descKey: "chatTipBranchDesc",
    exampleKey: "chatTipBranchEx",
  },
  favorite: {
    titleKey: "chatTipFavoriteTitle",
    descKey: "chatTipFavoriteDesc",
    exampleKey: "chatTipFavoriteEx",
  },
  tag: {
    titleKey: "chatTipTagTitle",
    descKey: "chatTipTagDesc",
    exampleKey: "chatTipTagEx",
  },
  headerRename: {
    titleKey: "chatTipHeaderRenameTitle",
    descKey: "chatTipHeaderRenameDesc",
    exampleKey: "chatTipHeaderRenameEx",
  },
  headerDelete: {
    titleKey: "chatTipHeaderDeleteTitle",
    descKey: "chatTipHeaderDeleteDesc",
    exampleKey: "chatTipHeaderDeleteEx",
  },
} as const satisfies Record<string, ChatTooltipSpec>;

export type ChatTooltipId = keyof typeof CHAT_TOOLTIPS;
