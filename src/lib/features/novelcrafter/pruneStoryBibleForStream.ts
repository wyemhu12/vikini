// /lib/features/novelcrafter/pruneStoryBibleForStream.ts
// Strips unused, future-spoiler, or private Story Bible fields before POST /api/novelcrafter/stream.

import { resolveCodexContextForChapter } from "./codexContextEngine";
import { isCodexCardMatchedInContext } from "./codexMatcher";
import type { NovelcrafterContextNode } from "./contextNodes";
import { isCharacterFieldVisibleToAi } from "./storyBibleSerializer";
import { MAX_MATCH_STYLE_EXEMPLAR_CHARS, sliceStyleSampleExcerpt } from "./stylePresets";
import type {
  CodexEntry,
  NovelcrafterBibleTarget,
  NovelcrafterFeatureSlot,
  NovelcrafterWizardTask,
  NovelcrafterWriteMode,
  StoryBible,
  StoryBibleCharacterCard,
} from "./types";

export function needsBraindumpForStream(
  feature: NovelcrafterFeatureSlot,
  bibleTarget: NovelcrafterBibleTarget | undefined,
  writeMode: NovelcrafterWriteMode | undefined,
  synopsis: string,
  contextNodes?: readonly NovelcrafterContextNode[],
  wizardTask?: NovelcrafterWizardTask
): boolean {
  const synopsisEmpty = !synopsis.trim();
  if (feature === "bible") {
    if (
      bibleTarget === "synopsis" ||
      bibleTarget === "outline" ||
      wizardTask === "interview" ||
      wizardTask === "blueprint"
    ) {
      return true;
    }
    if (bibleTarget === "draft" && synopsisEmpty) {
      return contextNodes === undefined || contextNodes.includes("synopsis");
    }
  }
  if (contextNodes !== undefined) {
    return contextNodes.includes("synopsis") && synopsisEmpty;
  }
  return feature === "write" && writeMode === "first_draft_rough" && synopsisEmpty;
}

function pruneCharacterCardFields(card: StoryBibleCharacterCard): StoryBibleCharacterCard {
  const next: StoryBibleCharacterCard = {
    ...card,
    traits: isCharacterFieldVisibleToAi(card, "traits") ? card.traits : "",
  };
  if (!isCharacterFieldVisibleToAi(card, "appearance")) delete next.appearance;
  if (!isCharacterFieldVisibleToAi(card, "relationships")) delete next.relationships;
  if (!isCharacterFieldVisibleToAi(card, "secret")) delete next.secret;
  return next;
}

function pruneCodexEntryForStream(
  entry: CodexEntry,
  filteredProgressions: CodexEntry["progressions"],
  keptIds: ReadonlySet<string>
): CodexEntry {
  const prunedRelations = entry.relations?.filter((rel) => keptIds.has(rel.targetId));
  const next: CodexEntry = {
    ...entry,
    description: entry.descriptionVisibleToAI === false ? "" : entry.description,
    ...(prunedRelations && prunedRelations.length > 0 ? { relations: prunedRelations } : {}),
    ...(filteredProgressions && filteredProgressions.length > 0
      ? { progressions: filteredProgressions }
      : {}),
  };
  if (!prunedRelations || prunedRelations.length === 0) delete next.relations;
  if (!filteredProgressions || filteredProgressions.length === 0) delete next.progressions;
  if (entry.appearanceVisibleToAI === false) delete next.appearance;
  if (entry.relationsVisibleToAI === false) {
    delete next.relations;
    delete next.relationsText;
  }
  if (entry.privateNotesVisibleToAI !== true) delete next.privateNotes;
  return next;
}

export function pruneStoryBibleForStream(
  storyBible: StoryBible,
  feature: NovelcrafterFeatureSlot,
  bibleTarget?: NovelcrafterBibleTarget,
  activeContextText?: string,
  writeMode?: NovelcrafterWriteMode,
  contextNodes?: readonly NovelcrafterContextNode[],
  activeChapterId?: string,
  chapterIdsOrder?: readonly string[],
  wizardTask?: NovelcrafterWizardTask
): StoryBible {
  const needsBraindump = needsBraindumpForStream(
    feature,
    bibleTarget,
    writeMode,
    storyBible.synopsis,
    contextNodes,
    wizardTask
  );
  const isWizardIdeaTask =
    feature === "bible" && (wizardTask === "interview" || wizardTask === "blueprint");
  const isGlobalBibleTarget =
    feature === "bible" &&
    (bibleTarget === "synopsis" ||
      bibleTarget === "characters" ||
      bibleTarget === "worldbuilding" ||
      bibleTarget === "outline");
  const effectiveContext =
    isGlobalBibleTarget || activeContextText === undefined ? undefined : activeContextText;

  const nodeSet = contextNodes !== undefined ? new Set(contextNodes) : null;
  const isTarget = (target: NovelcrafterBibleTarget) =>
    feature === "bible" && bibleTarget === target;

  const allowSynopsis = storyBible.synopsisVisibleToAI !== false;
  const keepBraindump =
    isWizardIdeaTask ||
    (storyBible.braindumpVisibleToAI !== false &&
      needsBraindump &&
      (isTarget("synopsis") || isTarget("outline") || allowSynopsis));
  const keepSynopsis =
    isTarget("synopsis") || (allowSynopsis && (!nodeSet || nodeSet.has("synopsis")));
  const keepOutline =
    isTarget("outline") ||
    (storyBible.outlineVisibleToAI !== false && (!nodeSet || nodeSet.has("outline")));
  const keepStyle =
    (feature === "bible" && wizardTask === "blueprint") ||
    (storyBible.styleVisibleToAI !== false && (!nodeSet || nodeSet.has("style")));
  const isProseSlot =
    feature === "write" ||
    feature === "rewrite" ||
    feature === "expand" ||
    (feature === "bible" && !wizardTask && bibleTarget === "draft");
  const keepStyleSample = wizardTask === "style_dna";
  const keepMatchStyleExcerpt =
    !keepStyleSample && isProseSlot && keepStyle && storyBible.styleMode === "match";
  const prunedStyleSample = keepStyleSample
    ? storyBible.styleSample
    : keepMatchStyleExcerpt
      ? sliceStyleSampleExcerpt(storyBible.styleSample ?? "", MAX_MATCH_STYLE_EXEMPLAR_CHARS) ||
        undefined
      : undefined;
  const keepGenre = storyBible.genreVisibleToAI !== false && (!nodeSet || nodeSet.has("genre"));
  const keepCharacters =
    storyBible.charactersVisibleToAI !== false &&
    (!nodeSet || nodeSet.has("characters") || isTarget("characters"));
  const keepWorldbuilding =
    storyBible.worldbuildingVisibleToAI !== false &&
    (!nodeSet || nodeSet.has("worldbuilding") || isTarget("worldbuilding"));

  let prunedCodexEntries: CodexEntry[] | undefined;
  if (Array.isArray(storyBible.codexEntries)) {
    const resolved = resolveCodexContextForChapter(storyBible, {
      activeContextText: effectiveContext,
      activeChapterId,
      chapterIdsOrder,
      mode: "ai",
    });
    const combined = [...resolved.directEntries, ...resolved.oneHopEntries].filter((entry) =>
      entry.category === "character" ? keepCharacters : keepWorldbuilding
    );
    const keptIds = new Set(combined.map((entry) => entry.id));
    prunedCodexEntries = combined.map((entry) =>
      pruneCodexEntryForStream(entry, resolved.filteredProgressionsByEntryId.get(entry.id), keptIds)
    );
  }

  return {
    ...storyBible,
    braindump: keepBraindump ? storyBible.braindump : "",
    synopsis: keepSynopsis ? storyBible.synopsis : "",
    outline: keepOutline ? storyBible.outline : "",
    outlineItems: keepOutline ? storyBible.outlineItems : [],
    style: keepStyle ? storyBible.style : "",
    stylePresetId: keepStyle ? storyBible.stylePresetId : undefined,
    styleDna: keepStyle ? storyBible.styleDna : undefined,
    styleSample: prunedStyleSample,
    genre: keepGenre ? storyBible.genre : "",
    characters: keepCharacters ? storyBible.characters : "",
    characterCards: keepCharacters
      ? (storyBible.characterCards || [])
          .filter((c) =>
            effectiveContext !== undefined
              ? isCodexCardMatchedInContext(c, effectiveContext)
              : c.visibleToAI !== false
          )
          .map(pruneCharacterCardFields)
      : [],
    worldbuilding: keepWorldbuilding ? storyBible.worldbuilding : "",
    worldElements: keepWorldbuilding
      ? (storyBible.worldElements || []).filter((w) =>
          effectiveContext !== undefined
            ? isCodexCardMatchedInContext(w, effectiveContext)
            : w.visibleToAI !== false
        )
      : [],
    ...(prunedCodexEntries !== undefined ? { codexEntries: prunedCodexEntries } : {}),
  };
}
