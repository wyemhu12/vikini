import type { TranslationKey } from "@/lib/utils/translations";
import {
  isOpenUncensoredImageModel,
  OPENUNCENSORED_IMAGE_MAX_PROMPT_CHARS,
  type ImageAspectRatioValue,
  type OpenUncensoredImageModelId,
} from "./modelCapabilities";

export interface PromptKeywordGroup {
  id: string;
  labelKey: TranslationKey;
  keywords: readonly string[];
}

export interface UncensoredSamplePrompt {
  id: string;
  titleKey: TranslationKey;
  suggestedAspectRatio: ImageAspectRatioValue;
  prompt: string;
}

export interface UncensoredPromptGuideSpec {
  modelId: OpenUncensoredImageModelId;
  titleKey: TranslationKey;
  subtitleKey: TranslationKey;
  formulaKey: TranslationKey;
  tipKeys: readonly TranslationKey[];
  avoidTipKey: TranslationKey;
  keywordGroups: readonly PromptKeywordGroup[];
  samples: readonly UncensoredSamplePrompt[];
}

const UNCENSORED_PROMPT_GUIDES: Readonly<
  Record<OpenUncensoredImageModelId, UncensoredPromptGuideSpec>
> = {
  "lustify-v8": {
    modelId: "lustify-v8",
    titleKey: "uncensoredGuideTitleLustify",
    subtitleKey: "uncensoredGuideSubtitleLustify",
    formulaKey: "uncensoredGuideFormulaLustify",
    tipKeys: [
      "uncensoredGuideTipLustify1",
      "uncensoredGuideTipLustify2",
      "uncensoredGuideTipLustify3",
      "uncensoredGuideTipLustify4",
    ],
    avoidTipKey: "uncensoredGuideAvoidLustify",
    keywordGroups: [
      {
        id: "camera-lens",
        labelKey: "uncensoredCatCameraLens",
        keywords: [
          "shot on 35mm film",
          "85mm portrait lens",
          "f/1.8 shallow depth of field",
          "candid photograph",
          "natural film grain",
          "raw photo",
        ],
      },
      {
        id: "framing-angle",
        labelKey: "uncensoredCatFramingAngle",
        keywords: [
          "close-up portrait",
          "medium shot",
          "cowboy shot",
          "full-body shot",
          "over-the-shoulder",
          "profile view",
          "low angle",
        ],
      },
      {
        id: "lighting-atmosphere",
        labelKey: "uncensoredCatLightingAtmo",
        keywords: [
          "golden hour sunlight",
          "soft window light",
          "cinematic rim light",
          "volumetric lighting",
          "moody chiaroscuro",
          "warm tungsten glow",
          "neon reflections",
        ],
      },
      {
        id: "skin-realism",
        labelKey: "uncensoredCatSkinRealism",
        keywords: [
          "detailed skin pores",
          "natural skin texture",
          "subsurface scattering",
          "flyaway hair strands",
          "subtle imperfections",
          "unretouched authentic look",
        ],
      },
      {
        id: "setting-vibe",
        labelKey: "uncensoredCatSettingVibe",
        keywords: [
          "editorial fashion photography",
          "analog 90s snapshot",
          "rainy city street at night",
          "minimalist daylight studio",
          "vintage cinema still",
        ],
      },
    ],
    samples: [
      {
        id: "lustify-golden-editorial",
        titleKey: "uncensoredSampleLustify1",
        suggestedAspectRatio: "2:3",
        prompt:
          "Editorial portrait of a woman in her late twenties wearing a tailored linen blazer on a quiet Mediterranean balcony, looking slightly off-camera, medium shot, golden hour sunlight, 85mm portrait lens, f/1.8 shallow depth of field, detailed skin pores, natural skin texture, flyaway hair strands, natural film grain, raw photo",
      },
      {
        id: "lustify-rainy-street",
        titleKey: "uncensoredSampleLustify2",
        suggestedAspectRatio: "16:9",
        prompt:
          "Candid street photograph of a lone traveler in a dark matte leather jacket pausing under a glowing storefront awning on a rainy Tokyo alley, wet asphalt catching neon reflections, cowboy shot, shot on 35mm film, warm tungsten glow mixed with cool cyan ambience, subtle imperfections, natural film grain, vintage cinema still",
      },
      {
        id: "lustify-window-portrait",
        titleKey: "uncensoredSampleLustify3",
        suggestedAspectRatio: "1:1",
        prompt:
          "Intimate close-up portrait of a young man in a textured charcoal knit sweater seated beside a tall frosted window, calm thoughtful expression, soft window light sculpting cheekbones, subsurface scattering, detailed skin pores, unretouched authentic look, 85mm portrait lens, minimalist daylight studio, raw photo",
      },
      {
        id: "lustify-analog-cinema",
        titleKey: "uncensoredSampleLustify4",
        suggestedAspectRatio: "9:16",
        prompt:
          "Moody analog cinema still of a violinist resting between rehearsals inside an empty wood-paneled theater, low angle, full-body shot, volumetric lighting through dusty stage rafters, moody chiaroscuro, crisp fabric folds, analog 90s snapshot aesthetic, shot on 35mm film, natural film grain",
      },
    ],
  },
  chroma: {
    modelId: "chroma",
    titleKey: "uncensoredGuideTitleChroma",
    subtitleKey: "uncensoredGuideSubtitleChroma",
    formulaKey: "uncensoredGuideFormulaChroma",
    tipKeys: [
      "uncensoredGuideTipChroma1",
      "uncensoredGuideTipChroma2",
      "uncensoredGuideTipChroma3",
      "uncensoredGuideTipChroma4",
    ],
    avoidTipKey: "uncensoredGuideAvoidChroma",
    keywordGroups: [
      {
        id: "composition-camera",
        labelKey: "uncensoredCatComposition",
        keywords: [
          "wide establishing shot",
          "centered symmetrical composition",
          "dynamic low-angle perspective",
          "rule-of-thirds framing",
          "soft foreground bokeh",
        ],
      },
      {
        id: "art-medium",
        labelKey: "uncensoredCatArtMedium",
        keywords: [
          "oil painting on textured canvas",
          "editorial documentary photography",
          "dark fantasy concept art",
          "expressive watercolor ink wash",
          "cyberpunk neo-noir illustration",
          "surreal dreamcore atmosphere",
        ],
      },
      {
        id: "lighting-palette",
        labelKey: "uncensoredCatLightingPalette",
        keywords: [
          "diffused overcast daylight",
          "dramatic chiaroscuro shadows",
          "bioluminescent ambient glow",
          "muted earthy color palette",
          "high-contrast neon rim lighting",
        ],
      },
      {
        id: "surface-detail",
        labelKey: "uncensoredCatSurfaceDetail",
        keywords: [
          "natural imperfections",
          "weathered stone and moss",
          "hand-brushed impasto strokes",
          "crisp fabric folds",
          "atmospheric mist and dust motes",
        ],
      },
      {
        id: "natural-qualifiers",
        labelKey: "uncensoredCatQualifiers",
        keywords: [
          "captured candidly mid-motion",
          "with realistic shadows and reflections",
          "rich environmental storytelling",
          "unfiltered natural lighting",
        ],
      },
    ],
    samples: [
      {
        id: "chroma-candid-street",
        titleKey: "uncensoredSampleChroma1",
        suggestedAspectRatio: "3:2",
        prompt:
          "An editorial documentary photograph of a late-night noodle stall tucked beneath an elevated train line. Steam curls upward into warm hanging bulbs as a chef plates a bowl, while two commuters sit on worn plastic stools in the foreground. Captured candidly mid-motion with diffused overcast night haze, wet concrete showing realistic shadows and reflections, and natural imperfections across weathered signs.",
      },
      {
        id: "chroma-dark-cathedral",
        titleKey: "uncensoredSampleChroma2",
        suggestedAspectRatio: "16:9",
        prompt:
          "Dark fantasy concept art of a colossal ruined gothic cathedral submerged in shallow misty water. A lone cloaked wanderer holding a dim lantern stands on a cracked stone causeway in the lower center, framed in a wide establishing shot with dramatic chiaroscuro shadows. Weathered stone and moss climb towering broken arches as atmospheric mist and dust motes drift through pale moonlight beams.",
      },
      {
        id: "chroma-dreamcore-atrium",
        titleKey: "uncensoredSampleChroma3",
        suggestedAspectRatio: "1:1",
        prompt:
          "A surreal dreamcore photograph of an abandoned glass botanical atrium overgrown with pale ferns and floating paper lanterns. In a centered symmetrical composition, warm afternoon sunlight pours through dusty vaulted panes over a reflective tiled floor. Muted earthy color palette balanced with unfiltered natural lighting and delicate soft foreground bokeh.",
      },
      {
        id: "chroma-oil-editorial",
        titleKey: "uncensoredSampleChroma4",
        suggestedAspectRatio: "2:3",
        prompt:
          "An oil painting on textured canvas depicting a thoughtful astronomer standing beside a brass telescope in an open rooftop conservatory at twilight. Hand-brushed impasto strokes define the crisp fabric folds of a heavy wool coat and the glowing indigo sky behind. Rule-of-thirds framing with rich environmental storytelling, subtle candlelight warmth, and natural shadows.",
      },
    ],
  },
};

export function getUncensoredPromptGuide(modelId: unknown): UncensoredPromptGuideSpec | null {
  if (!isOpenUncensoredImageModel(modelId)) return null;
  return UNCENSORED_PROMPT_GUIDES[modelId];
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildKeywordMatchRegex(keyword: string): RegExp {
  const escaped = escapeRegex(keyword.trim());
  return new RegExp(`(^|[,;\\n]\\s*)(${escaped})(?=\\s*(?:[,;\\n]|$))`, "i");
}

export function hasPromptKeyword(currentPrompt: string, keyword: string): boolean {
  const cleanKw = keyword.trim();
  if (!cleanKw || !currentPrompt.trim()) return false;
  return buildKeywordMatchRegex(cleanKw).test(currentPrompt);
}

function removePromptKeyword(currentPrompt: string, cleanKw: string): string {
  const target = cleanKw.toLowerCase();
  const lines = currentPrompt.split(/\r?\n/);
  const rebuiltLines: string[] = [];

  for (const line of lines) {
    const segments: Array<{ text: string; sep: string }> = [];
    const tokenRegex = /([^,;]+)([,;]?)/g;
    let match: RegExpExecArray | null;
    while ((match = tokenRegex.exec(line)) !== null) {
      const text = match[1].trim();
      const sep = match[2] ?? "";
      if (text.length > 0 && text.toLowerCase() !== target) {
        segments.push({ text, sep });
      }
    }
    if (segments.length > 0) {
      const rebuilt = segments
        .map((seg, idx) => (idx < segments.length - 1 ? `${seg.text}${seg.sep || ","} ` : seg.text))
        .join("");
      rebuiltLines.push(rebuilt);
    }
  }

  return rebuiltLines.join("\n");
}

export function togglePromptKeyword(
  currentPrompt: string,
  keyword: string,
  maxChars: number = OPENUNCENSORED_IMAGE_MAX_PROMPT_CHARS
): { nextPrompt: string; action: "added" | "removed" | "limit_exceeded" } {
  const cleanKw = keyword.trim();
  if (!cleanKw) return { nextPrompt: currentPrompt, action: "removed" };

  const trimmed = currentPrompt.trim();
  if (hasPromptKeyword(trimmed, cleanKw)) {
    return { nextPrompt: removePromptKeyword(trimmed, cleanKw), action: "removed" };
  }

  const candidate = trimmed ? `${trimmed.replace(/[,;\s]+$/, "")}, ${cleanKw}` : cleanKw;
  if (candidate.length > maxChars) {
    return { nextPrompt: currentPrompt, action: "limit_exceeded" };
  }

  return { nextPrompt: candidate, action: "added" };
}
