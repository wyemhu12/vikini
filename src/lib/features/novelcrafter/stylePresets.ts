// /lib/features/novelcrafter/stylePresets.ts
// Curated literary Style Studio presets, Style DNA resolver, and Anti-AI-Slop prose craft rules.

import type { TranslationKey } from "@/lib/utils/translations";
import type { StoryBible } from "./types";

export interface StylePresetDefinition {
  id: string;
  titleKey: TranslationKey;
  sampleKey: TranslationKey;
  dnaTagsKey: TranslationKey;
  promptRules: string;
}

export const DEFAULT_STYLE_PRESET_ID = "modern_viet_literary" as const;

export const STYLE_PRESETS: readonly StylePresetDefinition[] = [
  {
    id: "modern_viet_literary",
    titleKey: "ncStylePresetModernLitTitle",
    sampleKey: "ncStylePresetModernLitSample",
    dnaTagsKey: "ncStylePresetModernLitTags",
    promptRules:
      "Modern literary fiction voice: restrained, vivid sensory details anchored in everyday life; alternate short grounded sentences with flowing reflective cadence; let emotions surface through subtle gestures, pauses, and silences rather than explicit labels.",
  },
  {
    id: "noir_thriller",
    titleKey: "ncStylePresetNoirTitle",
    sampleKey: "ncStylePresetNoirSample",
    dnaTagsKey: "ncStylePresetNoirTags",
    promptRules:
      "Crisp noir thriller voice: spare, taut sentences with sharp verbs and strong concrete nouns; stripped of excess adjectives; atmosphere built through shadow, sound, timing, and guarded subtext in dialogue.",
  },
  {
    id: "deep_psychological",
    titleKey: "ncStylePresetPsychTitle",
    sampleKey: "ncStylePresetPsychSample",
    dnaTagsKey: "ncStylePresetPsychTags",
    promptRules:
      "Deep psychological voice: close interiority filtering every physical detail through the character's bias, memory, and unspoken guilt; linger on small hesitations, contradictions between thought and speech, and quiet emotional tension.",
  },
  {
    id: "lyrical_romance",
    titleKey: "ncStylePresetRomanceTitle",
    sampleKey: "ncStylePresetRomanceSample",
    dnaTagsKey: "ncStylePresetRomanceTags",
    promptRules:
      "Lyrical intimate romance voice: warm tactile imagery, heightened awareness of eye contact, breath, distance, and unspoken longing; natural vulnerable dialogue balanced with quiet yearning rather than melodrama.",
  },
  {
    id: "lush_fantasy",
    titleKey: "ncStylePresetFantasyTitle",
    sampleKey: "ncStylePresetFantasySample",
    dnaTagsKey: "ncStylePresetFantasyTags",
    promptRules:
      "Atmospheric fantasy voice: evocative worldbuilding woven seamlessly into character action and sensory texture (light, scent, material, myth); dignified yet natural rhythm without bloated archaic exposition.",
  },
  {
    id: "atmospheric_horror",
    titleKey: "ncStylePresetHorrorTitle",
    sampleKey: "ncStylePresetHorrorSample",
    dnaTagsKey: "ncStylePresetHorrorTags",
    promptRules:
      "Creeping psychological horror voice: slow dread earned through uncanny normalcy, sensory wrongness, negative space, and abrupt rhythmic shifts; restrain gore and trust what remains unseen in the shadows.",
  },
  {
    id: "warm_slice_of_life",
    titleKey: "ncStylePresetSliceTitle",
    sampleKey: "ncStylePresetSliceSample",
    dnaTagsKey: "ncStylePresetSliceTags",
    promptRules:
      "Warm slice-of-life voice: gentle observational humor, lively colloquial dialogue, specific food/weather/place textures, and understated tenderness found in ordinary routines.",
  },
  {
    id: "fast_action_adventure",
    titleKey: "ncStylePresetActionTitle",
    sampleKey: "ncStylePresetActionSample",
    dnaTagsKey: "ncStylePresetActionTags",
    promptRules:
      "Kinetic action-adventure voice: brisk forward momentum, clear spatial blocking, punchy active verbs, short urgent sentences during danger, and crisp stakes driving every beat.",
  },
] as const;

const STYLE_PRESET_MAP = new Map<string, StylePresetDefinition>(
  STYLE_PRESETS.map((preset) => [preset.id, preset])
);

export function getStylePresetById(id?: string): StylePresetDefinition | undefined {
  if (!id) return undefined;
  return STYLE_PRESET_MAP.get(id.trim());
}

export const ANTI_AI_SLOP_RULES = [
  "PROSE CRAFT (ANTI-AI-SLOP):",
  "- Show emotion through concrete physical actions, sensory cues, and subtext rather than naming abstract feelings.",
  "- Vary sentence length and paragraph rhythm naturally; avoid repetitive structures and robotic transitions.",
  "- Write distinct, natural character dialogue with interruptions, pauses, and unspoken tension—no expository speechifying.",
  "- Ban cliché AI filler and translationese (e.g., 'tim đập thình thịch', 'một cảm giác kỳ lạ', 'ánh mắt sắc bén', 'một nụ cười bí ẩn', 'khẽ mỉm cười đầy ẩn ý', 'a shiver ran down', 'heart pounded wildly', 'eyes flashed', 'a testament to').",
  "- Never conclude a passage with preachy moralizing, theme-explaining summaries, or tidy wrap-up reflections.",
].join("\n");

export function resolveEffectiveStylePrompt(
  storyBible: Pick<
    StoryBible,
    "style" | "styleMode" | "stylePresetId" | "styleDna" | "antiAiSlop" | "styleVisibleToAI"
  >
): string {
  if (storyBible.styleVisibleToAI === false) {
    return "";
  }

  const customNotes = storyBible.style.trim();
  const mode = storyBible.styleMode || "custom";

  if (mode === "featured") {
    const preset =
      getStylePresetById(storyBible.stylePresetId) ??
      getStylePresetById(DEFAULT_STYLE_PRESET_ID)!;
    return [preset.promptRules, customNotes].filter(Boolean).join("\n\n");
  }

  if (mode === "match") {
    const dna = storyBible.styleDna?.trim() || "";
    return [dna, customNotes].filter(Boolean).join("\n\n");
  }

  return customNotes;
}

export function shouldApplyAntiAiSlop(
  storyBible: Pick<StoryBible, "antiAiSlop" | "styleVisibleToAI">
): boolean {
  if (storyBible.styleVisibleToAI === false) return false;
  return storyBible.antiAiSlop !== false;
}
