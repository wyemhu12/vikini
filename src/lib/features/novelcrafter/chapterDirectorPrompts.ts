// /lib/features/novelcrafter/chapterDirectorPrompts.ts
// Pure prompt builders, resilient XML parsers, and surgical prose appliers for 3 Next-Beat Choices & 1-Click AI Polish.

import { buildOutputLanguageRule } from "./outputContracts";
import { escapeXmlPromptText, unescapeXmlPromptText } from "./storyBibleSerializer";
import type { NovelcrafterAiOutputLanguage } from "./types";

export type NextBeatChoiceKind = "tension" | "twist" | "emotion";

export interface NextBeatChoice {
  id: string;
  kind: NextBeatChoiceKind;
  title: string;
  summary: string;
  beat: string;
}

export type PolishLayer = "pacing_emotion" | "dialogue_show" | "anti_slop";

export interface PolishEditItem {
  id: string;
  layer: PolishLayer;
  quote: string;
  reason: string;
  replacement: string;
}

export const ALL_POLISH_LAYERS: readonly PolishLayer[] = [
  "pacing_emotion",
  "dialogue_show",
  "anti_slop",
];

const POLISH_LAYER_RULES: Record<PolishLayer, string> = {
  pacing_emotion:
    "pacing_emotion: Fix rushed transitions, flat stakes, awkward emotional jumps, or weak character motivation.",
  dialogue_show:
    "dialogue_show: Make stiff dialogue sound natural with subtext; convert abstract telling ('felt sad/anxious') into concrete physical action and sensory cues.",
  anti_slop:
    "anti_slop: Cut AI clichés/translationese (e.g. 'tim đập thình thịch', 'một cảm giác kỳ lạ', 'ánh mắt sắc bén', 'heart pounded wildly'), trim filler words, break repetitive sentence openers, and remove any stray CJK/Hanzi or foreign-script characters leaked into the prose by replacing them with natural phrasing in the story's language.",
};

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const match = /^```(?:xml|markdown|md|text)?\s*\r?\n([\s\S]*?)\r?\n```$/i.exec(trimmed);
  return match ? match[1].trim() : trimmed;
}

function extractRawTag(block: string, tag: string): string {
  const regex = new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, "i");
  const match = regex.exec(block);
  return match ? match[1].trim() : "";
}

function extractAllRawTags(block: string, tag: string): string[] {
  const regex = new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, "gi");
  const out: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(block)) !== null) {
    const val = match[1].trim();
    if (val) out.push(val);
  }
  return out;
}

function extractTag(block: string, tag: string): string {
  const raw = extractRawTag(block, tag);
  return raw ? unescapeXmlPromptText(raw) : "";
}

function buildDirectorLanguageOrScriptRule(mode: NovelcrafterAiOutputLanguage | undefined): string {
  if (mode === "off") {
    return "Output in the exact same language and script as <preceding_prose>; never mix stray characters from other scripts or unrelated languages.";
  }
  return buildOutputLanguageRule(mode);
}

export function buildNextBeatChoicesDirective(params: {
  styleRules?: string;
  customInstruction?: string;
  aiOutputLanguage?: NovelcrafterAiOutputLanguage;
}): string {
  const styleRules = escapeXmlPromptText(params.styleRules?.trim() || "");
  const extra = escapeXmlPromptText(params.customInstruction?.trim() || "");
  return [
    "Based on the <story_bible> and <chapter_context>, suggest EXACTLY 3 distinct, compelling directions for what should happen NEXT right after the last paragraph.",
    "Include one choice for each kind:",
    "1. tension — escalate immediate conflict, chase, confrontation, or ticking-clock pressure.",
    "2. twist — reveal an unexpected yet earned secret, reversal, or hidden motive.",
    "3. emotion — deepen character vulnerability, subtext, unspoken bond, or quiet dread.",
    styleRules ? `Voice & Style Reminder: ${styleRules}` : "",
    extra ? `Author Focus Note: ${extra}` : "",
    "Output ONLY 3 <next_choice> XML blocks:",
    "<next_choice>",
    "<kind>tension</kind>",
    "<title>Short catchy title (3-6 words)</title>",
    "<summary>1 concise sentence describing what shifts in the story.</summary>",
    "<beat>Concrete actionable scene beat (1-2 sentences) ready to draft next.</beat>",
    "</next_choice>",
    buildDirectorLanguageOrScriptRule(params.aiOutputLanguage),
  ]
    .filter(Boolean)
    .join("\n");
}

function normalizeChoiceKind(raw: string, fallbackIndex: number): NextBeatChoiceKind {
  const lower = raw.trim().toLowerCase();
  if (lower.includes("twist") || lower.includes("reveal")) return "twist";
  if (lower.includes("emot") || lower.includes("psych") || lower.includes("tâm")) return "emotion";
  if (lower.includes("tens") || lower.includes("action") || lower.includes("kịch")) {
    return "tension";
  }
  const order: NextBeatChoiceKind[] = ["tension", "twist", "emotion"];
  return order[fallbackIndex % 3];
}

export function parseNextBeatChoicesOutput(raw: string): NextBeatChoice[] {
  const cleaned = stripCodeFences(raw);
  const blocks = extractAllRawTags(cleaned, "next_choice");
  const choices: NextBeatChoice[] = [];

  for (let i = 0; i < blocks.length && choices.length < 3; i += 1) {
    const block = blocks[i];
    const title = extractTag(block, "title").slice(0, 120);
    const summary = extractTag(block, "summary").slice(0, 260);
    const beat = extractTag(block, "beat").slice(0, 500) || summary;
    if (!title || !beat) continue;
    choices.push({
      id: `choice-${choices.length + 1}`,
      kind: normalizeChoiceKind(extractTag(block, "kind"), choices.length),
      title,
      summary: summary || beat,
      beat,
    });
  }
  return choices;
}

export function buildChapterPolishDirective(params: {
  layers: readonly PolishLayer[];
  styleRules?: string;
  customInstruction?: string;
  aiOutputLanguage?: NovelcrafterAiOutputLanguage;
}): string {
  const activeLayers = params.layers.length > 0 ? params.layers : ALL_POLISH_LAYERS;
  const styleRules = escapeXmlPromptText(params.styleRules?.trim() || "");
  const extra = escapeXmlPromptText(params.customInstruction?.trim() || "");
  const layerLines = activeLayers.map((layer) => `- ${POLISH_LAYER_RULES[layer]}`);

  return [
    "Act as a meticulous fiction line editor polishing <preceding_prose> in place.",
    "Focus ONLY on these selected editing layers:",
    ...layerLines,
    styleRules ? `Voice & Style Target: ${styleRules}` : "",
    extra ? `Author Direction: ${extra}` : "",
    "Return 0 to 8 high-impact, surgical edits using ONLY <polish_edit> XML blocks:",
    "<polish_edit>",
    "<layer>anti_slop</layer>",
    "<quote>Exact verbatim sentence or phrase copied directly from <preceding_prose></quote>",
    "<reason>Concise 1-sentence reason for this improvement.</reason>",
    "<replacement>Upgraded replacement prose keeping exact character names, POV, tense, and plot meaning.</replacement>",
    "</polish_edit>",
    "CRITICAL: Every <quote> MUST be an exact character-for-character substring of <preceding_prose> so it can be replaced in 1 click.",
    "If the prose is already clean and strong with zero worthwhile edits, output ONLY <polish_ok>Short 1-2 sentence praise</polish_ok>.",
    buildDirectorLanguageOrScriptRule(params.aiOutputLanguage),
  ]
    .filter(Boolean)
    .join("\n");
}

function normalizePolishLayer(raw: string): PolishLayer {
  const lower = raw.trim().toLowerCase();
  if (lower.includes("pac") || lower.includes("emot")) return "pacing_emotion";
  if (lower.includes("dial") || lower.includes("show")) return "dialogue_show";
  return "anti_slop";
}

export function parseChapterPolishOutput(
  raw: string,
  chapterProse: string
): { edits: PolishEditItem[]; okNote?: string } {
  const cleaned = stripCodeFences(raw);
  const okNote = extractTag(cleaned, "polish_ok");
  const blocks = extractAllRawTags(cleaned, "polish_edit");
  const edits: PolishEditItem[] = [];
  const seenQuotes = new Set<string>();

  for (let i = 0; i < blocks.length && edits.length < 10; i += 1) {
    const block = blocks[i];
    const quote = extractTag(block, "quote");
    const replacement = extractTag(block, "replacement");
    const reason = extractTag(block, "reason").slice(0, 300);
    if (!quote || !replacement) continue;
    if (quote.trim() === replacement.trim()) continue;
    if (seenQuotes.has(quote)) continue;
    if (!chapterProse.includes(quote)) continue;

    seenQuotes.add(quote);
    edits.push({
      id: `polish-${edits.length + 1}`,
      layer: normalizePolishLayer(extractTag(block, "layer")),
      quote,
      reason,
      replacement,
    });
  }

  return {
    edits,
    ...(edits.length === 0 && okNote ? { okNote } : {}),
  };
}

export function applyPolishEditToProse(
  prose: string,
  edit: Pick<PolishEditItem, "quote" | "replacement">
): { nextProse: string; applied: boolean } {
  if (!edit.quote) return { nextProse: prose, applied: false };
  const idx = prose.indexOf(edit.quote);
  if (idx === -1) return { nextProse: prose, applied: false };
  return {
    nextProse: `${prose.slice(0, idx)}${edit.replacement}${prose.slice(idx + edit.quote.length)}`,
    applied: true,
  };
}

export function applyAllPolishEdits(
  prose: string,
  edits: readonly Pick<PolishEditItem, "quote" | "replacement">[]
): { nextProse: string; appliedCount: number } {
  let nextProse = prose;
  let appliedCount = 0;
  for (const edit of edits) {
    const res = applyPolishEditToProse(nextProse, edit);
    if (res.applied) {
      nextProse = res.nextProse;
      appliedCount += 1;
    }
  }
  return { nextProse, appliedCount };
}
