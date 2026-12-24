// /lib/features/novelcrafter/stylePresets.ts
// Curated literary Style Studio presets, Style DNA resolver, and Anti-AI-Slop prose craft rules.

import type { TranslationKey } from "@/lib/utils/translations";
import type { NovelcrafterAiOutputLanguage, StoryBible } from "./types";

export const MAX_FEATURED_STYLE_EXEMPLAR_CHARS = 450 as const;
export const MAX_MATCH_STYLE_EXEMPLAR_CHARS = 600 as const;

export interface StylePresetDefinition {
  id: string;
  titleKey: TranslationKey;
  sampleKey: TranslationKey;
  dnaTagsKey: TranslationKey;
  promptRules: string;
  /** Concise English craft exemplar (<= 450 chars, zero &, <, >). */
  exemplarEn: string;
  /** Concise Vietnamese craft exemplar (<= 450 chars, zero &, <, >). */
  exemplarVi: string;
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
    exemplarEn:
      "Steam curled off the aluminum kettle and blurred the window latch. She folded the receipt twice, pressing the crease flat with her thumbnail until the ink smeared gray. Outside, a motorbike idled at the gate, then coughed into the rain. Neither of them turned the porch light on.",
    exemplarVi:
      "Hơi nước bốc khỏi ấm nhôm, làm mờ chốt cửa kính. Chị gấp tờ hóa đơn làm tư, miết móng tay dọc nếp giấy đến khi nét mực nhòe đi. Ngoài ngõ, tiếng xe máy gầm khẽ rồi tắt hẳn trong mưa. Hai người ngồi im giữa khoảng tối, không ai với tay bật công tắc.",
  },
  {
    id: "noir_thriller",
    titleKey: "ncStylePresetNoirTitle",
    sampleKey: "ncStylePresetNoirSample",
    dnaTagsKey: "ncStylePresetNoirTags",
    promptRules:
      "Crisp noir thriller voice: spare, taut sentences with sharp verbs and strong concrete nouns; stripped of excess adjectives; atmosphere built through shadow, sound, timing, and guarded subtext in dialogue.",
    exemplarEn:
      "The ceiling fan clicked on every fourth turn. He laid the envelope between the ashtray and the cold coffee cup, leaving his knuckles on the edge. Across the desk, the clerk checked the postmark once and did not blink. Two blocks down, a siren climbed a hill and died.",
    exemplarVi:
      "Cánh quạt trần khẽ kêu cạch mỗi vòng thứ tư. Anh đặt phong bì xuống giữa gạt tàn và ly cà phê nguội, ngón tay vẫn đè lên mép giấy. Đối diện bàn, gã nhân viên nhìn dấu bưu điện một lần rồi thôi. Cách đó hai con hẻm, tiếng còi hụ rít lên rồi tắt lịm.",
  },
  {
    id: "deep_psychological",
    titleKey: "ncStylePresetPsychTitle",
    sampleKey: "ncStylePresetPsychSample",
    dnaTagsKey: "ncStylePresetPsychTags",
    promptRules:
      "Deep psychological voice: close interiority filtering every physical detail through the character's bias, memory, and unspoken guilt; linger on small hesitations, contradictions between thought and speech, and quiet emotional tension.",
    exemplarEn:
      "The teacup was still warm when he picked it up, which meant she had only stepped away a minute ago—or wanted him to think so. He rehearsed the apology in his head, shaving off every word that sounded like blame. When the hallway floorboard creaked, he smiled too early.",
    exemplarVi:
      "Chén trà vẫn còn hơi ấm khi anh nhấc lên, nghĩa là cô mới rời đi chừng một phút—hoặc muốn anh tin như thế. Trong đầu, anh tập dượt lại lời xin lỗi, cắt bỏ từng chữ nghe giống đổ lỗi. Lúc tấm ván hành lang kẽo kẹt, anh đã gượng cười sớm mất một nhịp.",
  },
  {
    id: "lyrical_romance",
    titleKey: "ncStylePresetRomanceTitle",
    sampleKey: "ncStylePresetRomanceSample",
    dnaTagsKey: "ncStylePresetRomanceTags",
    promptRules:
      "Lyrical intimate romance voice: warm tactile imagery, heightened awareness of eye contact, breath, distance, and unspoken longing; natural vulnerable dialogue balanced with quiet yearning rather than melodrama.",
    exemplarEn:
      "Rain ticked along the awning while her sleeve brushed his wrist on the railing. Neither moved back. The streetlamp caught the damp line of hair behind her ear, and when she started to speak, she paused to watch the water spill off the gutter instead. The silence held more than the answer.",
    exemplarVi:
      "Mưa gõ nhẹ trên mái hiên khi tay áo cô khẽ chạm vào cổ tay anh nơi lan can. Không ai rụt lại. Ánh đèn đường đọng trên sợi tóc ẩm bên vành tai, và lúc cô định mở lời, cô lại nín lặng nhìn dòng nước trượt qua máng xối. Khoảng im ấy nói nhiều hơn câu trả lời.",
  },
  {
    id: "lush_fantasy",
    titleKey: "ncStylePresetFantasyTitle",
    sampleKey: "ncStylePresetFantasySample",
    dnaTagsKey: "ncStylePresetFantasyTags",
    promptRules:
      "Atmospheric fantasy voice: evocative worldbuilding woven seamlessly into character action and sensory texture (light, scent, material, myth); dignified yet natural rhythm without bloated archaic exposition.",
    exemplarEn:
      "Salt frost clung to the bronze bell as the tide crept over the causeway stones. Mira wiped ash from the rune seam with her sleeve and listened for the hollow hum beneath the mortar. Every harbor elder swore the gate slept until winter, yet the iron chain was already slick with heat.",
    exemplarVi:
      "Sương muối bám trắng chiếc chuông đồng khi con nước tràn lên dãy đá cổ. Mira lấy tay áo quệt tro khỏi khe cổ tự rồi áp tai nghe tiếng ngân rỗng vọng dưới lớp vữa. Bô lão đều bảo cánh cổng ngủ yên đến đông chí, thế mà sợi xích sắt đã ấm nóng dưới lòng bàn tay.",
  },
  {
    id: "atmospheric_horror",
    titleKey: "ncStylePresetHorrorTitle",
    sampleKey: "ncStylePresetHorrorSample",
    dnaTagsKey: "ncStylePresetHorrorTags",
    promptRules:
      "Creeping psychological horror voice: slow dread earned through uncanny normalcy, sensory wrongness, negative space, and abrupt rhythmic shifts; restrain gore and trust what remains unseen in the shadows.",
    exemplarEn:
      "Every clock in the hallway read ten past three, except the pendulum one behind the stairs had stopped mid-swing. The house smelled faintly of wet pennies and boiled cabbage. He counted the footsteps back to the bedroom door. There were fourteen planks going in, and fifteen coming out.",
    exemplarVi:
      "Chiếc đồng hồ nào trong hành lang cũng chỉ ba giờ mười, riêng con lắc sau cầu thang đã đứng chết giữa nhịp vung. Căn nhà phảng phất mùi sắt gỉ ướt và rau cải luộc nguội. Anh nhẩm đếm ván gỗ khi quay lại cửa phòng. Lúc vào mười bốn tấm, lúc ra lại thành mười lăm.",
  },
  {
    id: "warm_slice_of_life",
    titleKey: "ncStylePresetSliceTitle",
    sampleKey: "ncStylePresetSliceSample",
    dnaTagsKey: "ncStylePresetSliceTags",
    promptRules:
      "Warm slice-of-life voice: gentle observational humor, lively colloquial dialogue, specific food/weather/place textures, and understated tenderness found in ordinary routines.",
    exemplarEn:
      "Auntie shoved a plastic stool toward him before he even killed the engine, already complaining about the morning price of scallions. The broth carried star anise and roasted ginger down to the curb. Somewhere behind the noodle cart, a radio crackled through half a bolero song before someone smacked it back to life.",
    exemplarVi:
      "Dì đẩy chiếc ghế nhựa ra tận bậc thềm khi anh chưa kịp tắt máy xe, miệng vẫn ca thán giá hành lá sớm nay lại lên. Nồi nước lèo thơm mùi hồi nướng và gừng già lan xuống tận lề đường. Sau quầy mì, cái radio rè nửa bản nhạc cũ rồi im bặt khi ai đó gõ nhẹ lên vỏ.",
  },
  {
    id: "fast_action_adventure",
    titleKey: "ncStylePresetActionTitle",
    sampleKey: "ncStylePresetActionSample",
    dnaTagsKey: "ncStylePresetActionTags",
    promptRules:
      "Kinetic action-adventure voice: brisk forward momentum, clear spatial blocking, punchy active verbs, short urgent sentences during danger, and crisp stakes driving every beat.",
    exemplarEn:
      "The shutter slammed half a foot behind his heels. Sparks tore off the concrete pillar, stinging his cheek as he rolled behind the stacked crates. One magazine left, three yards to the stairwell door, and boots scraping fast down the ramp. He kicked the lantern sideways and ran into the dark.",
    exemplarVi:
      "Cánh cửa cuốn sập xuống ngay sau gót chân anh nửa gang tay. Tia lửa tóe ra trên cột bê tông, rát buốt bên má khi anh lăn gọn vào sau dãy thùng gỗ. Còn đúng một băng đạn, ba bước nữa tới lối cầu thang, tiếng giày đã dồn dập xuống dốc. Anh đá đổ ngọn đèn rồi lao vào khoảng tối.",
  },
] as const;

const STYLE_PRESET_MAP = new Map<string, StylePresetDefinition>(
  STYLE_PRESETS.map((preset) => [preset.id, preset])
);

export function getStylePresetById(id?: string): StylePresetDefinition | undefined {
  if (!id) return undefined;
  return STYLE_PRESET_MAP.get(id.trim());
}

/**
 * Vietnamese-specific letters/diacritics (đ/Đ, ơ/ư, tone-stacked vowels) that avoid false positives
 * on French/Spanish loanwords such as "café" or "résumé".
 */
const VIETNAMESE_SPECIFIC_CHARS_RE =
  /[đĐăĂâÂơƠưƯảẢãÃạẠắẮằẰẳẲẵẴặẶấẤầẦẩẨẫẪậẬẻẺẽẼẹẸếẾềỀểỂễỄệỆỉỈĩĨịỊỏỎõÕọỌốỐồỒổỔỗỖộỘớỚờỜởỞỡỠợỢủỦũŨụỤứỨừỪửỬữỮựỰỳỲỷỶỹỸỵỴ]/g;

export function detectDominantTextLanguage(text: string): "vi" | "en" {
  const sample = text.trim();
  if (!sample) return "en";
  const matches = sample.match(VIETNAMESE_SPECIFIC_CHARS_RE);
  if (!matches) return "en";
  const ratio = matches.length / Math.max(1, sample.length);
  return matches.length >= 2 || ratio >= 0.015 ? "vi" : "en";
}

/**
 * Slices a user-supplied style sample to at most maxChars cleanly at a sentence/line/word boundary.
 */
export function sliceStyleSampleExcerpt(
  rawSample: string,
  maxChars: number = MAX_MATCH_STYLE_EXEMPLAR_CHARS
): string {
  const trimmed = rawSample.trim();
  if (!trimmed || maxChars <= 0) return "";
  if (trimmed.length <= maxChars) return trimmed;

  const sliced = trimmed.slice(0, maxChars);
  const floor = Math.floor(maxChars * 0.5);
  const boundaryCandidates = [
    sliced.lastIndexOf("\n"),
    sliced.lastIndexOf(". "),
    sliced.lastIndexOf("! "),
    sliced.lastIndexOf("? "),
    sliced.lastIndexOf(".\n"),
  ];
  const bestBoundary = Math.max(...boundaryCandidates);
  if (bestBoundary >= floor) {
    return sliced.slice(0, bestBoundary + 1).trim();
  }
  const lastSpace = sliced.lastIndexOf(" ");
  if (lastSpace >= floor) {
    return sliced.slice(0, lastSpace).trim();
  }
  return sliced.trim();
}

export function resolveStyleExemplar(
  storyBible: Pick<
    StoryBible,
    | "styleMode"
    | "stylePresetId"
    | "styleSample"
    | "styleVisibleToAI"
    | "synopsis"
    | "braindump"
    | "style"
  >,
  options?: { languageHint?: NovelcrafterAiOutputLanguage; contextText?: string }
): string {
  if (storyBible.styleVisibleToAI === false) return "";
  const mode = storyBible.styleMode || "custom";

  if (mode === "featured") {
    const preset =
      getStylePresetById(storyBible.stylePresetId) ?? getStylePresetById(DEFAULT_STYLE_PRESET_ID)!;
    const lang =
      options?.languageHint === "vi" || options?.languageHint === "en"
        ? options.languageHint
        : detectDominantTextLanguage(
            [options?.contextText, storyBible.synopsis, storyBible.braindump, storyBible.style]
              .filter(Boolean)
              .join("\n")
          );
    const chosen = lang === "vi" ? preset.exemplarVi : preset.exemplarEn;
    return chosen.slice(0, MAX_FEATURED_STYLE_EXEMPLAR_CHARS);
  }

  if (mode === "match") {
    return sliceStyleSampleExcerpt(storyBible.styleSample ?? "", MAX_MATCH_STYLE_EXEMPLAR_CHARS);
  }

  return "";
}

export const ANTI_AI_SLOP_RULES = [
  "PROSE CRAFT (ANTI-AI-SLOP):",
  "- Show emotion through concrete physical actions, sensory cues, and subtext rather than naming abstract feelings.",
  "- Vary sentence length and paragraph rhythm naturally; avoid repetitive structures and robotic transitions.",
  "- Write distinct, natural character dialogue with interruptions, pauses, and unspoken tension—no expository speechifying.",
  "- Ban cliché AI filler and stiff calques (e.g., 'palpable', 'tapestry', 'beacon', 'symphony', 'testament to', 'unspoken', 'washed over', 'a shiver ran down', 'heart pounded wildly', 'eyes flashed', 'tim đập thình thịch', 'một cảm giác kỳ lạ', 'ánh mắt sắc bén', 'một nụ cười bí ẩn', 'khẽ mỉm cười đầy ẩn ý', 'khóe môi nhếch lên', 'hơi thở khựng lại', 'một tia sáng lóe lên trong mắt', 'không biết nói gì').",
  "- Script purity: write in one clean natural script—never emit stray Hanzi/CJK characters, garbled tokens, or broken calques.",
  "- Neutrality for dark or mature fiction: depict morally gray, flawed, violent, or bleak scenes realistically without sanitizing, lecturing, or appending moral takeaways or silver-lining summaries.",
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
      getStylePresetById(storyBible.stylePresetId) ?? getStylePresetById(DEFAULT_STYLE_PRESET_ID)!;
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
