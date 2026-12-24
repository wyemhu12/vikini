// /lib/features/novelcrafter/featureDirectives.ts
// Feature-specific prompt directives for Novelcrafter Studio (6 slots: bible, write, rewrite, feedback, expand, brainstorm)

import { ValidationError } from "@/lib/utils/errors";
import {
  DEFAULT_PROMPT_DIRECTIVES,
  renderDirectiveTemplate,
  sanitizeDirectiveOverride,
  type DirectiveTemplateVars,
} from "./promptDirectiveDefaults";
import {
  BRAINSTORM_FORMAT_CONTRACT,
  OPENINGS_ONLY_CONTRACT,
  PASSAGE_ONLY_CONTRACT,
  buildBibleSectionContract,
  buildCrossChapterFeedbackFormatContract,
  buildDevelopmentalCategoryRule,
  buildFeedbackFormatContract,
  buildOutputLanguageRule,
  buildProseOnlyContract,
} from "./outputContracts";
import {
  resolveEffectiveContextNodes,
  resolvePromptActionKey,
  type NovelcrafterPromptActionKey,
} from "./promptActions";
import {
  escapeXmlPromptText,
  serializeStoryBibleWithStructuredCards,
} from "./storyBibleSerializer";
import {
  ANTI_AI_SLOP_RULES,
  resolveEffectiveStylePrompt,
  shouldApplyAntiAiSlop,
} from "./stylePresets";
import {
  buildChapterPolishDirective,
  buildNextBeatChoicesDirective,
  type PolishLayer,
} from "./chapterDirectorPrompts";
import {
  buildStyleDnaDirective,
  buildWizardBlueprintDirective,
  buildWizardInterviewDirective,
} from "./storyWizardPrompts";
import {
  MIN_CROSS_CHAPTER_SUMMARIES,
  NOVELCRAFTER_DEVELOPMENTAL_CRITERIA,
  POV_LABELS,
  TENSE_LABELS,
  type BuildUserPromptInput,
  type NovelcrafterBibleTarget,
  type NovelcrafterBrainstormCategory,
  type NovelcrafterDevelopmentalCriterion,
  type NovelcrafterFeedbackMode,
  type NovelcrafterToneShift,
} from "./types";

const TONE_SHIFT_DESCRIPTIONS: Record<NovelcrafterToneShift, string> = {
  ominous: "Ominous — dark, foreboding, tense, with a creeping sense of dread and shadow",
  whimsical: "Fantastical / Whimsical — enchanting, wonder-filled, imaginative, and magical",
  fast_paced: "Fast-Paced — urgent, kinetic, punchy sentences with high momentum",
  intimate: "Sensual / Intimate — close, tactile, emotionally vulnerable, and resonant",
  melancholic: "Conflicted / Melancholic — bittersweet, introspective, heavy with emotional weight",
  suspenseful: "Authoritative / Suspenseful — commanding, high-stakes, taut with anticipation",
  humorous: "Upbeat / Humorous — witty, lively, warm, and buoyant",
  epic: "Romantic / Epic — sweeping, passionate, grand in emotion and scale",
};

const BRAINSTORM_CATEGORY_LABELS: Record<NovelcrafterBrainstormCategory, string> = {
  plot_twists: "5 unexpected yet earned Plot Twists & narrative reversals",
  character_names: "10 evocative Character Names & aliases with brief etymology/vibe notes",
  world_objects: "5 unique Worldbuilding Elements, artifacts, locations, or cultural customs",
  dialogue: "5 sharp, subtext-rich Dialogue lines or exchanges for the current scene",
  scene_ideas: "5 compelling Scene Ideas & dramatic beats for what could happen next",
  characters: "5 distinct Character Concepts with motivations, flaws, and narrative hooks",
  settings: "5 atmospheric Places & Settings with sensory details and story potential",
  magic_systems: "5 cohesive Magic / Technology Rules, limitations, and dramatic costs",
  conflicts: "5 escalating Interpersonal or External Conflicts to raise the stakes",
  titles: "10 memorable Chapter or Book Titles that capture the core theme",
};

const CRITERION_DESCRIPTIONS: Record<NovelcrafterDevelopmentalCriterion, string> = {
  consistency:
    "CONSISTENCY (alignment with Story Bible characters, setting, and established facts)",
  believability:
    "BELIEVABILITY (character motivations, emotional authenticity, and plausible reactions)",
  pacing: "PACING (scene momentum, tension curve, and balance between action and reflection)",
  clarity: "CLARITY (spatial orientation, clear cause-and-effect, and unambiguous phrasing)",
  originality: "ORIGINALITY (fresh imagery, avoiding clichés, and distinctive narrative voice)",
};

function resolveBaseDirective(
  key: NovelcrafterPromptActionKey,
  input: BuildUserPromptInput,
  vars?: DirectiveTemplateVars
): string {
  const raw = input.promptDirectiveOverride?.trim();
  return raw
    ? renderDirectiveTemplate(sanitizeDirectiveOverride(raw), vars)
    : renderDirectiveTemplate(DEFAULT_PROMPT_DIRECTIVES[key], vars);
}

function buildBibleDirective(input: BuildUserPromptInput, custom: string): string {
  if (input.wizardTask === "style_dna") {
    const sample = input.storyBible.styleSample?.trim() || input.customInstruction?.trim() || "";
    if (!sample) {
      throw new ValidationError("styleSample is required for wizardTask 'style_dna'");
    }
    return buildStyleDnaDirective(sample, input.aiOutputLanguage);
  }
  if (input.wizardTask === "interview") {
    const idea = input.storyBible.braindump.trim();
    if (!idea) {
      throw new ValidationError("A story idea is required for wizardTask 'interview'");
    }
    return buildWizardInterviewDirective({
      idea,
      storyFormat: input.storyBible.storyFormat ?? "short_series",
      targetChapterWords: input.storyBible.targetChapterWords ?? 3500,
      genre: input.storyBible.genre,
      extraNotes: input.customInstruction,
      aiOutputLanguage: input.aiOutputLanguage,
    });
  }
  if (input.wizardTask === "blueprint") {
    const idea = input.storyBible.braindump.trim();
    if (!idea) {
      throw new ValidationError("A story idea is required for wizardTask 'blueprint'");
    }
    return buildWizardBlueprintDirective({
      idea,
      storyFormat: input.storyBible.storyFormat ?? "short_series",
      targetChapterWords: input.storyBible.targetChapterWords ?? 3500,
      genre: input.storyBible.genre,
      extraNotes: input.customInstruction,
      styleRules: resolveEffectiveStylePrompt(input.storyBible),
      aiOutputLanguage: input.aiOutputLanguage,
    });
  }
  if (input.wizardTask === "next_choices") {
    return buildNextBeatChoicesDirective({
      styleRules: resolveEffectiveStylePrompt(input.storyBible),
      customInstruction: input.customInstruction,
      aiOutputLanguage: input.aiOutputLanguage,
    });
  }
  if (input.wizardTask === "polish") {
    const rawLayers = (input.customInstruction || "")
      .split(/[\s,|]+/)
      .filter(
        (tok): tok is PolishLayer =>
          tok === "pacing_emotion" || tok === "dialogue_show" || tok === "anti_slop"
      );
    return buildChapterPolishDirective({
      layers: rawLayers,
      styleRules: resolveEffectiveStylePrompt(input.storyBible),
      aiOutputLanguage: input.aiOutputLanguage,
    });
  }

  const target = input.bibleTarget;
  if (!target) {
    throw new ValidationError("bibleTarget is required when feature is 'bible'");
  }
  const mode = input.actionMode || "generate";

  if (target === "draft") {
    const extra = escapeXmlPromptText(input.chapterExtraInstructions?.trim() || "");
    return [
      resolveBaseDirective("bible:draft", input),
      extra ? `Chapter Extra Instructions: ${extra}` : "",
      custom ? `Additional Author Direction: ${custom}` : "",
      buildProseOnlyContract("chapter_draft"),
    ]
      .filter(Boolean)
      .join("\n");
  }

  const serializedBible = serializeStoryBibleWithStructuredCards(input.storyBible);
  const existingContentByTarget: Record<Exclude<NovelcrafterBibleTarget, "draft">, string> = {
    synopsis: input.storyBible.synopsis.trim(),
    characters: serializedBible.charactersText.trim(),
    worldbuilding: serializedBible.worldbuildingText.trim(),
    outline: serializedBible.outlineText.trim(),
    scenes: input.chapterScenes?.trim() || "",
    chapter_summary: input.chapterSummary?.trim() || "",
  };
  const currentSectionValue = existingContentByTarget[target];
  const hasWrittenChapters =
    (target === "synopsis" || target === "outline") && Boolean(input.writtenChapters?.length);
  const hasChapterProseForScenes = target === "scenes" && Boolean(input.chapterProse?.trim());

  if (
    mode === "rewrite" &&
    !currentSectionValue &&
    !custom &&
    !hasWrittenChapters &&
    !hasChapterProseForScenes
  ) {
    throw new ValidationError(
      `Cannot rewrite empty Story Bible section '${target}' without instructions or existing text`
    );
  }

  if (
    target === "chapter_summary" &&
    mode === "generate" &&
    !input.chapterProse?.trim() &&
    !input.chapterScenes?.trim() &&
    !custom
  ) {
    throw new ValidationError(
      "Cannot generate chapter summary: chapterProse or chapterScenes is required when both chapter prose and scene beats are empty"
    );
  }

  if (mode === "rewrite") {
    const rewriteLead = hasWrittenChapters
      ? currentSectionValue
        ? `Rewrite and update the ${target.toUpperCase()} section based on the <story_bible> context and the actual manuscript events in <written_chapters>, aligning it with what has already been written.`
        : `Write the ${target.toUpperCase()} section based on the actual manuscript events in <written_chapters> and the <story_bible> context.`
      : hasChapterProseForScenes
        ? currentSectionValue
          ? "Rewrite and update the SCENES section based on the <story_bible> context and the written chapter draft in <preceding_prose>, aligning the beats with what has already been written."
          : "Extract and write the SCENES beats based on the written chapter draft in <preceding_prose> and the <story_bible> context."
        : `Rewrite and improve the ${target.toUpperCase()} section based on the <story_bible> context.`;
    return [
      rewriteLead,
      currentSectionValue
        ? `<current_${target}>\n${escapeXmlPromptText(currentSectionValue)}\n</current_${target}>`
        : "",
      custom
        ? `Rewrite Instructions: ${custom}`
        : "Enhance clarity, dramatic tension, and coherence.",
      buildBibleSectionContract(target),
    ]
      .filter(Boolean)
      .join("\n");
  }

  return [
    resolveBaseDirective(`bible:${target}`, input),
    hasWrittenChapters
      ? `Use the actual manuscript events and details in <written_chapters> as primary ground truth so the generated ${target} stays faithful to what is already written.`
      : "",
    custom ? `Additional Author Direction: ${custom}` : "",
    buildBibleSectionContract(target),
  ]
    .filter(Boolean)
    .join("\n");
}

function buildFeedbackDirective(input: BuildUserPromptInput, custom: string): string {
  const mode: NovelcrafterFeedbackMode = input.feedbackMode || "developmental";

  if (mode === "cross_chapter") {
    const summaries = input.crossChapterSummaries ?? [];
    if (summaries.length < MIN_CROSS_CHAPTER_SUMMARIES) {
      throw new ValidationError(
        `At least ${MIN_CROSS_CHAPTER_SUMMARIES} summarized chapters are required when feedbackMode is 'cross_chapter'`
      );
    }
    return [
      resolveBaseDirective("feedback:cross_chapter", input),
      custom ? `Additional Editorial Focus: ${custom}` : "",
      buildCrossChapterFeedbackFormatContract(),
    ]
      .filter(Boolean)
      .join("\n");
  }

  const prose = input.chapterProse?.trim() || "";
  const selected = input.selectedText?.trim() || "";
  if (!prose && !selected) {
    throw new ValidationError(
      "chapterProse or selectedText is required when feature is 'feedback'"
    );
  }

  const formatContract = buildFeedbackFormatContract({
    maxItems: mode === "copy_editing" ? 10 : 6,
    selectionOnly: Boolean(selected),
  });

  if (mode === "beta_read") {
    return [
      resolveBaseDirective("feedback:beta_read", input),
      "Use MAYA, ANTON, or JOAN as the <category> tag for each feedback item.",
      custom ? `Author Focus Note: ${custom}` : "",
      formatContract,
    ]
      .filter(Boolean)
      .join("\n");
  }

  if (mode === "developmental") {
    const selectedCriteria =
      input.feedbackCriteria && input.feedbackCriteria.length > 0
        ? input.feedbackCriteria
        : [...NOVELCRAFTER_DEVELOPMENTAL_CRITERIA];
    const criteriaList = selectedCriteria.map((c) => CRITERION_DESCRIPTIONS[c]).join("; ");
    return [
      resolveBaseDirective("feedback:developmental", input, { criteria: criteriaList }),
      custom ? `Additional Editorial Focus: ${custom}` : "",
      buildDevelopmentalCategoryRule(selectedCriteria),
      formatContract,
    ]
      .filter(Boolean)
      .join("\n");
  }

  const hasOverride = Boolean(input.promptDirectiveOverride?.trim());
  if (mode === "custom" && custom && !hasOverride) {
    return [
      `Provide targeted editorial feedback according to this instruction: ${custom}`,
      formatContract,
    ]
      .filter(Boolean)
      .join("\n");
  }

  return [
    resolveBaseDirective(`feedback:${mode}`, input),
    (mode !== "custom" || hasOverride) && custom ? `Additional Editorial Focus: ${custom}` : "",
    formatContract,
  ]
    .filter(Boolean)
    .join("\n");
}

function isProseGenerationInput(input: BuildUserPromptInput): boolean {
  return (
    input.feature === "write" ||
    input.feature === "rewrite" ||
    input.feature === "expand" ||
    (input.feature === "bible" && !input.wizardTask && input.bibleTarget === "draft")
  );
}

/**
 * Concise recency-positioned voice lock appended inside <feature_instruction>
 * before the closing output language rule (preserves TC-P01 endsWith invariants).
 */
export function buildRecencyVoiceLock(input: BuildUserPromptInput): string {
  if (!isProseGenerationInput(input)) return "";

  const actionKey = resolvePromptActionKey(input);
  const effectiveNodes =
    input.contextNodes !== undefined && actionKey
      ? new Set(resolveEffectiveContextNodes(actionKey, input.contextNodes))
      : null;

  const lines: string[] = [];
  if (!effectiveNodes || effectiveNodes.has("pov_tense")) {
    const povText = input.storyBible.pov
      ? POV_LABELS[input.storyBible.pov]
      : POV_LABELS.third_person_limited;
    const tenseText = input.storyBible.tense
      ? TENSE_LABELS[input.storyBible.tense]
      : TENSE_LABELS.past;
    lines.push(
      `- POV & Tense: ${povText} | ${tenseText} (stay locked; never head-hop or drift tense).`
    );
  }

  const allowStyle =
    input.storyBible.styleVisibleToAI !== false && (!effectiveNodes || effectiveNodes.has("style"));
  if (allowStyle) {
    const rawStyle = resolveEffectiveStylePrompt(input.storyBible).trim();
    if (rawStyle) {
      const firstLine = rawStyle.split(/\r?\n/)[0]?.trim() || rawStyle;
      const anchorRaw =
        firstLine.length > 180 ? `${firstLine.slice(0, 177).trimEnd()}...` : firstLine;
      lines.push(`- Voice Anchor: ${escapeXmlPromptText(anchorRaw)}`);
    }
  }

  lines.push(
    "- Scene Discipline: Stay grounded in the active scene moment without rushing or prematurely resolving tension."
  );

  if (input.aiOutputLanguage === "off") {
    lines.push(
      "- Script Fidelity: Write in the exact same language and script as the author's source text; never mix stray characters from other scripts or unrelated languages."
    );
  }

  return `[VOICE & CONTINUITY LOCK]\n${lines.join("\n")}`;
}

/** Feature directive + output contracts, always closed by the output language rule. */
export function buildFeatureDirective(input: BuildUserPromptInput): string {
  const body = buildFeatureDirectiveBody(input);
  if (input.feature === "bible" && input.wizardTask) {
    return body;
  }
  const isProseGeneration = isProseGenerationInput(input);
  const antiSlopBlock =
    isProseGeneration && shouldApplyAntiAiSlop(input.storyBible) ? ANTI_AI_SLOP_RULES : "";
  const voiceLockBlock = isProseGeneration ? buildRecencyVoiceLock(input) : "";
  const languageRule = buildOutputLanguageRule(input.aiOutputLanguage);
  return [body, antiSlopBlock, voiceLockBlock, languageRule].filter(Boolean).join("\n");
}

function buildFeatureDirectiveBody(input: BuildUserPromptInput): string {
  const custom = escapeXmlPromptText(input.customInstruction?.trim() || "");
  const extraRaw = input.chapterExtraInstructions?.trim() || "";
  const chapterExtra = extraRaw
    ? `Chapter Extra Instructions: ${escapeXmlPromptText(extraRaw)}`
    : "";

  if (input.feature === "bible") {
    return buildBibleDirective(input, custom);
  }

  if (input.feature === "write") {
    const mode = input.writeMode || "auto";
    const lengthTarget = input.writeLengthWords
      ? `Target output length: approximately ${input.writeLengthWords} words.`
      : "";
    if (mode === "first_draft_rough") {
      return [
        resolveBaseDirective("write:first_draft_rough", input),
        lengthTarget || "Target output length: approximately 800 to 1,200 words.",
        chapterExtra,
        custom ? `Additional Direction: ${custom}` : "",
        buildProseOnlyContract("chapter_draft"),
      ]
        .filter(Boolean)
        .join("\n");
    }
    if (mode === "openings_3") {
      return [
        resolveBaseDirective("write:openings_3", input),
        "Format your output using EXACT delimiters so each option can be parsed into its own card:",
        "=== OPENING 1: Action/Conflict Hook ===",
        "[prose]",
        "=== OPENING 2: Sensory/Atmosphere Immersion ===",
        "[prose]",
        "=== OPENING 3: Character/Dialogue Hook ===",
        "[prose]",
        chapterExtra,
        custom ? `Additional Direction: ${custom}` : "",
        OPENINGS_ONLY_CONTRACT,
      ]
        .filter(Boolean)
        .join("\n");
    }
    if (mode === "tone_shift") {
      const tone = input.toneShift || "ominous";
      return [
        resolveBaseDirective("write:tone_shift", input, {
          tone: TONE_SHIFT_DESCRIPTIONS[tone],
        }),
        lengthTarget,
        chapterExtra,
        custom ? `Additional Direction: ${custom}` : "",
        buildProseOnlyContract("continue"),
      ]
        .filter(Boolean)
        .join("\n");
    }
    if (mode === "guided") {
      const hasOverride = Boolean(input.promptDirectiveOverride?.trim());
      if (custom && !hasOverride) {
        return [
          `${resolveBaseDirective("write:guided", input)} Guided Direction: ${custom}`,
          lengthTarget,
          chapterExtra,
          buildProseOnlyContract("continue"),
        ]
          .filter(Boolean)
          .join("\n");
      }
      if (hasOverride) {
        return [
          resolveBaseDirective("write:guided", input),
          lengthTarget,
          chapterExtra,
          custom ? `Additional Direction: ${custom}` : "",
          buildProseOnlyContract("continue"),
        ]
          .filter(Boolean)
          .join("\n");
      }
    }
    return [
      resolveBaseDirective("write:auto", input),
      lengthTarget,
      chapterExtra,
      custom ? `Additional Direction: ${custom}` : "",
      buildProseOnlyContract("continue"),
    ]
      .filter(Boolean)
      .join("\n");
  }

  if (input.feature === "rewrite") {
    const selected = input.selectedText?.trim() || "";
    if (!selected) {
      throw new ValidationError("selectedText is required for Rewrite feature");
    }
    const mode = input.rewriteMode || "rephrase";
    const hasOverride = Boolean(input.promptDirectiveOverride?.trim());
    const baseInstruction =
      mode === "custom" && custom && !hasOverride
        ? `Rewrite the <selected_text> according to this instruction: ${custom}`
        : resolveBaseDirective(`rewrite:${mode}`, input);
    return [
      baseInstruction,
      chapterExtra,
      (mode !== "custom" || hasOverride) && custom ? `Additional note: ${custom}` : "",
      "Return ONLY the rewritten passage ready to replace <selected_text>.",
    ]
      .filter(Boolean)
      .join("\n");
  }

  if (input.feature === "feedback") {
    return buildFeedbackDirective(input, custom);
  }

  if (input.feature === "expand") {
    const selected = input.selectedText?.trim() || "";
    if (!selected) {
      throw new ValidationError("selectedText is required for Expand & Describe feature");
    }
    const mode = input.expandMode || "expand";
    if (mode === "describe") {
      const senses =
        input.describeSenses && input.describeSenses.length > 0
          ? input.describeSenses.join(", ")
          : "sight, sound, smell, taste, touch, and metaphor";
      return [
        resolveBaseDirective("expand:describe", input, { senses }),
        chapterExtra,
        custom ? `Additional focus: ${custom}` : "",
        PASSAGE_ONLY_CONTRACT,
      ]
        .filter(Boolean)
        .join("\n");
    }
    return [
      resolveBaseDirective("expand:expand", input),
      chapterExtra,
      custom ? `Additional focus: ${custom}` : "",
      PASSAGE_ONLY_CONTRACT,
    ]
      .filter(Boolean)
      .join("\n");
  }

  // feature === "brainstorm"
  const category = input.brainstormCategory || "plot_twists";
  return [
    resolveBaseDirective(`brainstorm:${category}`, input, {
      category: BRAINSTORM_CATEGORY_LABELS[category],
    }),
    custom ? `Specific Brainstorm Topic / Question: ${custom}` : "",
    BRAINSTORM_FORMAT_CONTRACT,
  ]
    .filter(Boolean)
    .join("\n");
}
