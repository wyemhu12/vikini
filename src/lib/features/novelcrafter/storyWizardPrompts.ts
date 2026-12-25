// /lib/features/novelcrafter/storyWizardPrompts.ts
// Pure prompt builders, resilient XML parsers, and blueprint applier for Style DNA & Guided AI Story Wizard.

import {
  CODEX_CATEGORIES,
  MAX_CODEX_DESCRIPTION_CHARS,
  MAX_CODEX_ENTRIES,
  MAX_CODEX_SUMMARY_CHARS,
  type CodexCategory,
  type CodexEntry,
} from "./codexSchemas";
import { buildOutputLanguageRule } from "./outputContracts";
import { escapeXmlPromptText, unescapeXmlPromptText } from "./storyBibleSerializer";
import {
  MAX_CHAPTER_SUMMARY_CHARS,
  MAX_STYLE_DNA_CHARS,
  MAX_STYLE_SAMPLE_CHARS,
  MAX_TARGET_CHAPTER_WORDS,
  MIN_TARGET_CHAPTER_WORDS,
  type NovelcrafterAiOutputLanguage,
  type NovelcrafterChapter,
  type NovelcrafterStoryFormat,
  type NovelcrafterStoryState,
  type StoryBibleOutlineItem,
} from "./types";

export interface ParsedStyleDna {
  summary: string;
  tags: string[];
  rules: string;
  formattedDna: string;
}

export interface WizardInterviewQuestion {
  id: string;
  question: string;
  options: string[];
}

export interface BlueprintCodexItem {
  category: CodexCategory;
  name: string;
  role: string;
  summary: string;
  description: string;
}

export interface BlueprintChapterItem {
  title: string;
  summary: string;
  beats: string;
}

export interface ParsedStoryBlueprint {
  title: string;
  genre: string;
  synopsis: string;
  codexEntries: BlueprintCodexItem[];
  chapters: BlueprintChapterItem[];
}

export interface WizardSeedConfig {
  idea: string;
  storyFormat: NovelcrafterStoryFormat;
  targetChapterWords: number;
  stylePresetId?: string;
}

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

function extractAllTags(block: string, tag: string): string[] {
  return extractAllRawTags(block, tag).map(unescapeXmlPromptText);
}

function buildWizardLanguageOrScriptRule(
  mode: NovelcrafterAiOutputLanguage | undefined,
  sourceTag: "<style_sample>" | "<story_idea>"
): string {
  if (mode === "off") {
    return `Output in the exact same language and script as ${sourceTag}; never mix stray characters from other scripts or unrelated languages.`;
  }
  return buildOutputLanguageRule(mode);
}

function formatStoryFormatLabel(storyFormat: NovelcrafterStoryFormat): string {
  switch (storyFormat) {
    case "one_shot":
      return "One-Shot (single complete story in 1 chapter)";
    case "short_series":
      return "Short Series (4 to 10 tightly paced chapters)";
    case "novella":
      return "Novella (11 to 20 chapters)";
    case "novel":
      return "Full Novel (20+ chapters)";
  }
}

export function buildStyleDnaDirective(
  sampleText: string,
  aiOutputLanguage?: NovelcrafterAiOutputLanguage
): string {
  const safeSample = escapeXmlPromptText(sampleText.trim().slice(0, MAX_STYLE_SAMPLE_CHARS));
  return [
    "Analyze the literary voice and craft of the sample passage in <style_sample>.",
    "Extract reusable Style DNA guidelines so future scenes replicate the author's rhythm, imagery, dialogue subtext, and emotional tone WITHOUT copying plot events or proper names.",
    "Output ONLY the following XML block with no extra commentary:",
    "<style_dna>",
    "<summary>2-3 concise sentences describing the voice, tone, and narrative distance.</summary>",
    "<tags>Tag 1 | Tag 2 | Tag 3 | Tag 4</tags>",
    "<rules>4-6 crisp bullet lines covering sentence cadence, sensory density, dialogue style, vocabulary register, and pacing rules.</rules>",
    "</style_dna>",
    safeSample ? `<style_sample>\n${safeSample}\n</style_sample>` : "",
    buildWizardLanguageOrScriptRule(aiOutputLanguage, "<style_sample>"),
  ]
    .filter(Boolean)
    .join("\n");
}

export function parseStyleDnaOutput(raw: string): ParsedStyleDna {
  const cleaned = stripCodeFences(raw);
  const dnaBlock = extractRawTag(cleaned, "style_dna") || cleaned;
  const summary = extractTag(dnaBlock, "summary");
  const tagsRaw = extractTag(dnaBlock, "tags");
  const rules = extractTag(dnaBlock, "rules");

  const tags = tagsRaw
    .split(/[|•,;\n]+/)
    .map((item) => item.replace(/^[-*\d.)\s]+/, "").trim())
    .filter(Boolean)
    .slice(0, 6);

  const fallbackText = !summary && !rules ? unescapeXmlPromptText(cleaned) : "";
  const formattedDna = [
    summary,
    tags.length > 0 ? `Style Tags: ${tags.join(" | ")}` : "",
    rules,
    fallbackText,
  ]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, MAX_STYLE_DNA_CHARS);

  return {
    summary,
    tags,
    rules: rules || fallbackText,
    formattedDna,
  };
}

export function buildWizardInterviewDirective(params: {
  idea: string;
  storyFormat: NovelcrafterStoryFormat;
  targetChapterWords: number;
  genre?: string;
  extraNotes?: string;
  aiOutputLanguage?: NovelcrafterAiOutputLanguage;
}): string {
  const idea = escapeXmlPromptText(params.idea.trim());
  const genre = escapeXmlPromptText(params.genre?.trim() || "");
  const notes = escapeXmlPromptText(params.extraNotes?.trim() || "");
  return [
    "You are a supportive fiction story architect helping a beginner author turn a raw idea into a compelling story.",
    `Story Format: ${formatStoryFormatLabel(params.storyFormat)}`,
    `Target Length Per Chapter: ~${params.targetChapterWords} words`,
    genre ? `Genre Hint: ${genre}` : "",
    idea ? `<story_idea>\n${idea}\n</story_idea>` : "",
    "Stay strictly faithful to the premise, characters, setting, and conflict in <story_idea>; never invent an unrelated story.",
    notes ? `Author Direction: ${notes}` : "",
    "Ask 3 to 4 crisp, high-leverage multiple-choice questions that unlock the best plot conflict, protagonist flaw/motivation, turning point or twist, and ending emotional vibe.",
    "Give EXACTLY 3 concrete, imaginative, ready-to-pick options for each question so the beginner only has to click.",
    "Output ONLY XML blocks using this exact structure:",
    "<interview_question>",
    "<question>Short clear question</question>",
    "<option>Concrete option 1</option>",
    "<option>Concrete option 2</option>",
    "<option>Concrete option 3</option>",
    "</interview_question>",
    buildWizardLanguageOrScriptRule(params.aiOutputLanguage, "<story_idea>"),
  ]
    .filter(Boolean)
    .join("\n");
}

export function parseWizardInterviewOutput(raw: string): WizardInterviewQuestion[] {
  const cleaned = stripCodeFences(raw);
  const blocks = extractAllRawTags(cleaned, "interview_question");
  const questions: WizardInterviewQuestion[] = [];

  for (let i = 0; i < blocks.length && questions.length < 5; i += 1) {
    const question = extractTag(blocks[i], "question").slice(0, 260);
    const options = extractAllTags(blocks[i], "option")
      .map((opt) => opt.slice(0, 220))
      .slice(0, 4);
    if (question && options.length >= 2) {
      questions.push({
        id: `q-${questions.length + 1}`,
        question,
        options,
      });
    }
  }
  return questions;
}

export function buildWizardBlueprintDirective(params: {
  idea: string;
  storyFormat: NovelcrafterStoryFormat;
  targetChapterWords: number;
  genre?: string;
  extraNotes?: string;
  styleRules?: string;
  aiOutputLanguage?: NovelcrafterAiOutputLanguage;
}): string {
  const idea = escapeXmlPromptText(params.idea.trim());
  const genre = escapeXmlPromptText(params.genre?.trim() || "");
  const notes = escapeXmlPromptText(params.extraNotes?.trim() || "");
  const styleRules = escapeXmlPromptText(params.styleRules?.trim() || "");
  const beatsHint =
    params.targetChapterWords >= 3500
      ? "6 to 8 vivid scene beats per chapter (paced for 3,500–5,000 rich words)"
      : params.targetChapterWords >= 2200
        ? "5 to 6 vivid scene beats per chapter (paced for 2,500–3,500 rich words)"
        : "4 to 5 vivid scene beats per chapter";

  return [
    "You are an expert fiction story architect creating a complete, ready-to-draft story blueprint for a beginner author.",
    `Story Format: ${formatStoryFormatLabel(params.storyFormat)}`,
    `Target Length Per Chapter: ~${params.targetChapterWords} words`,
    genre ? `Genre Hint: ${genre}` : "",
    styleRules ? `Voice & Style Guidance: ${styleRules}` : "",
    idea ? `<story_idea>\n${idea}\n</story_idea>` : "",
    notes ? `<author_choices>\n${notes}\n</author_choices>` : "",
    "Requirements:",
    "- Stay strictly faithful to the premise, characters, setting, and conflict in <story_idea>; never replace it with an unrelated story.",
    "- Respect the exact chapter count requested in <author_choices> (and output EXACTLY 1 chapter when Story Format is One-Shot).",
    "- Design 3 to 6 memorable, grounded Codex entries (characters with flaw/desire/voice, key locations, or critical items/lore).",
    `- Write ${beatsHint}; each beat starts with '- ' and describes concrete action, conflict, and emotional turn (no vague summaries).`,
    "- Keep internal planning concise and move promptly into emitting the <story_blueprint> XML block.",
    "Output ONLY one <story_blueprint> XML block using this exact structure:",
    "<story_blueprint>",
    "<title>Evocative Story Title</title>",
    "<genre>Genre & Subgenre</genre>",
    "<synopsis>Engaging 1-2 paragraph synopsis covering setup, escalation, twist/climax, and ending tone.</synopsis>",
    "<codex_entry>",
    "<category>character</category>",
    "<name>Name</name>",
    "<role>Short Role</role>",
    "<summary>1-sentence hook</summary>",
    "<description>Concise personality, flaw, motivation, voice, and sensory details.</description>",
    "</codex_entry>",
    "<chapter>",
    "<title>Chapter Title</title>",
    "<summary>2-3 sentence chapter arc summary.</summary>",
    "<beats>",
    "- Beat 1: ...",
    "- Beat 2: ...",
    "</beats>",
    "</chapter>",
    "</story_blueprint>",
    buildWizardLanguageOrScriptRule(params.aiOutputLanguage, "<story_idea>"),
  ]
    .filter(Boolean)
    .join("\n");
}

function normalizeCodexCategory(raw: string): CodexCategory {
  const lower = raw.trim().toLowerCase();
  if ((CODEX_CATEGORIES as readonly string[]).includes(lower)) {
    return lower as CodexCategory;
  }
  if (lower.includes("loc") || lower.includes("place") || lower.includes("setting")) {
    return "location";
  }
  if (lower.includes("fac") || lower.includes("org") || lower.includes("group")) {
    return "faction";
  }
  if (lower.includes("item") || lower.includes("artifact") || lower.includes("object")) {
    return "item";
  }
  if (lower.includes("sub") || lower.includes("arc") || lower.includes("plot")) {
    return "subplot";
  }
  if (lower.includes("lore") || lower.includes("world") || lower.includes("magic")) {
    return "lore";
  }
  return "character";
}

export function parseStoryBlueprintOutput(raw: string): ParsedStoryBlueprint | null {
  const cleaned = stripCodeFences(raw);
  const root = extractRawTag(cleaned, "story_blueprint") || cleaned;
  const title = extractTag(root, "title").slice(0, 200);
  const genre = extractTag(root, "genre").slice(0, 2_000);
  const synopsis = extractTag(root, "synopsis").slice(0, 30_000);

  const codexBlocks = extractAllRawTags(root, "codex_entry");
  const codexEntries: BlueprintCodexItem[] = [];
  for (let i = 0; i < codexBlocks.length && codexEntries.length < 12; i += 1) {
    const block = codexBlocks[i];
    const name = extractTag(block, "name").slice(0, 150);
    if (!name) continue;
    codexEntries.push({
      category: normalizeCodexCategory(extractTag(block, "category")),
      name,
      role: extractTag(block, "role").slice(0, 150),
      summary: extractTag(block, "summary").slice(0, MAX_CODEX_SUMMARY_CHARS),
      description: extractTag(block, "description").slice(0, MAX_CODEX_DESCRIPTION_CHARS),
    });
  }

  const chapterBlocks = extractAllRawTags(root, "chapter");
  const chapters: BlueprintChapterItem[] = [];
  for (let i = 0; i < chapterBlocks.length && chapters.length < 25; i += 1) {
    const block = chapterBlocks[i];
    const chTitle = extractTag(block, "title").slice(0, 200) || `Chapter ${i + 1}`;
    const chSummary = extractTag(block, "summary").slice(0, MAX_CHAPTER_SUMMARY_CHARS);
    const chBeats = extractTag(block, "beats")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => (line.startsWith("-") ? line : `- ${line}`))
      .join("\n")
      .slice(0, 30_000);
    if (chTitle || chSummary || chBeats) {
      chapters.push({ title: chTitle, summary: chSummary, beats: chBeats });
    }
  }

  if (chapters.length === 0 && !synopsis) {
    return null;
  }

  return {
    title,
    genre,
    synopsis,
    codexEntries,
    chapters,
  };
}

export function applyBlueprintToStoryState(
  baseState: NovelcrafterStoryState,
  blueprint: ParsedStoryBlueprint,
  config: WizardSeedConfig
): NovelcrafterStoryState {
  const now = Date.now();
  const clampedTargetWords = Math.min(
    MAX_TARGET_CHAPTER_WORDS,
    Math.max(MIN_TARGET_CHAPTER_WORDS, Math.round(config.targetChapterWords))
  );

  const nextChapters: NovelcrafterChapter[] =
    blueprint.chapters.length > 0
      ? blueprint.chapters.map((ch, idx) => ({
          id: `ch-${idx + 1}`,
          version: 1,
          title: ch.title || `Chapter ${idx + 1}`,
          scenes: ch.beats,
          extraInstructions: "",
          ...(ch.summary ? { summary: ch.summary } : {}),
          content: "",
          feedbackItems: [],
          updatedAt: now + idx,
        }))
      : [
          {
            ...baseState.chapters[0],
            id: "ch-1",
            version: 1,
            updatedAt: now,
          },
        ];

  const outlineItems: StoryBibleOutlineItem[] = nextChapters.map((ch, idx) => ({
    id: `out-wiz-${idx + 1}`,
    type: "chapter",
    title: ch.title,
    summary: ch.summary ?? "",
    linkedChapterId: ch.id,
  }));

  const outlineText = nextChapters
    .map((ch, idx) => `${idx + 1}. ${ch.title}${ch.summary ? `: ${ch.summary}` : ""}`)
    .join("\n");

  const codexEntries: CodexEntry[] = blueprint.codexEntries
    .slice(0, MAX_CODEX_ENTRIES)
    .map((entry, idx) => ({
      id: `codex-wiz-${idx + 1}`,
      category: entry.category,
      name: entry.name,
      role: entry.role,
      summary: entry.summary,
      description: entry.description,
      visibleToAI: true,
      alwaysInclude: config.storyFormat === "one_shot" ? true : idx < 4,
      privateNotesVisibleToAI: false,
    }));

  return {
    ...baseState,
    activeChapterId: nextChapters[0].id,
    chapters: nextChapters,
    storyBible: {
      ...baseState.storyBible,
      braindump: config.idea.trim() || baseState.storyBible.braindump,
      genre: blueprint.genre || baseState.storyBible.genre,
      synopsis: blueprint.synopsis || baseState.storyBible.synopsis,
      outline: outlineText || baseState.storyBible.outline,
      outlineItems,
      codexEntries,
      codexMigrated: true,
      storyFormat: config.storyFormat,
      targetChapterWords: clampedTargetWords,
      ...(config.stylePresetId
        ? { styleMode: "featured" as const, stylePresetId: config.stylePresetId }
        : {}),
      antiAiSlop: baseState.storyBible.antiAiSlop ?? true,
    },
    updatedAt: Math.max(now, baseState.updatedAt + 1),
  };
}
