// /lib/features/novelcrafter/storyBibleDependencies.ts
// Story Bible dependency selector (Sudowrite 8-Node Dependency Graph + Prompt Studio contextNodes)

import type { NovelcrafterContextNode } from "./contextNodes";
import { serializeStoryBibleWithStructuredCards } from "./storyBibleSerializer";
import { resolveEffectiveStylePrompt, resolveStyleExemplar } from "./stylePresets";
import type {
  NovelcrafterAiOutputLanguage,
  NovelcrafterBibleTarget,
  NovelcrafterFeatureSlot,
  NovelcrafterPovOption,
  NovelcrafterTenseOption,
  NovelcrafterWriteMode,
  StoryBible,
} from "./types";

export interface SelectedBibleDependencies {
  braindump?: string;
  genre?: string;
  style?: string;
  styleExemplar?: string;
  pov?: NovelcrafterPovOption;
  tense?: NovelcrafterTenseOption;
  synopsis?: string;
  synopsisIsBraindumpFallback?: boolean;
  characters?: string;
  worldbuilding?: string;
  outline?: string;
}

/**
 * Select the exact Story Bible nodes required for a given feature/target
 * according to Sudowrite's 8-Node Dependency Graph, Braindump fallback rule,
 * per-section Visibility Settings (*VisibleToAI),
 * or custom Prompt Studio contextNodes when provided.
 */
export function selectStoryBibleDependencies(
  feature: NovelcrafterFeatureSlot,
  storyBible: StoryBible,
  bibleTarget?: NovelcrafterBibleTarget,
  activeContextText?: string,
  writeMode?: NovelcrafterWriteMode,
  contextNodes?: readonly NovelcrafterContextNode[],
  activeChapterId?: string,
  chapterIdsOrder?: readonly string[],
  aiOutputLanguage?: NovelcrafterAiOutputLanguage
): SelectedBibleDependencies {
  const braindump = storyBible.braindumpVisibleToAI !== false ? storyBible.braindump.trim() : "";
  const genre = storyBible.genreVisibleToAI !== false ? storyBible.genre.trim() : "";
  const style = resolveEffectiveStylePrompt(storyBible);
  const isProseGeneration =
    feature === "write" ||
    feature === "rewrite" ||
    feature === "expand" ||
    (feature === "bible" && bibleTarget === "draft");
  const styleExemplar = isProseGeneration
    ? resolveStyleExemplar(storyBible, {
        languageHint: aiOutputLanguage,
        contextText: activeContextText,
      })
    : "";
  const pov = storyBible.pov || "third_person_limited";
  const tense = storyBible.tense || "past";
  const synopsisAllowed = storyBible.synopsisVisibleToAI !== false;
  const rawSynopsis = synopsisAllowed ? storyBible.synopsis.trim() : "";
  const effectiveSynopsis = synopsisAllowed ? rawSynopsis || braindump : "";
  const synopsisIsBraindumpFallback = synopsisAllowed && !rawSynopsis && Boolean(braindump);

  const isGlobalBibleTarget =
    feature === "bible" &&
    (bibleTarget === "synopsis" ||
      bibleTarget === "characters" ||
      bibleTarget === "worldbuilding" ||
      bibleTarget === "outline");
  const serialized = serializeStoryBibleWithStructuredCards(
    storyBible,
    isGlobalBibleTarget
      ? { activeChapterId, chapterIdsOrder }
      : { activeContextText, activeChapterId, chapterIdsOrder }
  );
  const visibleCharacters =
    storyBible.charactersVisibleToAI !== false ? serialized.charactersText : "";
  const visibleWorldbuilding =
    storyBible.worldbuildingVisibleToAI !== false ? serialized.worldbuildingText : "";
  const outline = storyBible.outlineVisibleToAI !== false ? serialized.outlineText : "";

  if (contextNodes !== undefined) {
    const nodeSet = new Set<NovelcrafterContextNode>(contextNodes);
    const includeBraindump =
      feature === "bible" && bibleTarget === "synopsis" && Boolean(braindump);
    return {
      ...(includeBraindump ? { braindump } : {}),
      ...(nodeSet.has("genre") && genre ? { genre } : {}),
      ...(nodeSet.has("style") && style ? { style } : {}),
      ...(nodeSet.has("style") && styleExemplar ? { styleExemplar } : {}),
      ...(nodeSet.has("pov_tense") ? { pov, tense } : {}),
      ...(nodeSet.has("synopsis") && effectiveSynopsis
        ? { synopsis: effectiveSynopsis, synopsisIsBraindumpFallback }
        : {}),
      ...(nodeSet.has("characters") && visibleCharacters ? { characters: visibleCharacters } : {}),
      ...(nodeSet.has("worldbuilding") && visibleWorldbuilding
        ? { worldbuilding: visibleWorldbuilding }
        : {}),
      ...(nodeSet.has("outline") && outline ? { outline } : {}),
    };
  }

  if (feature === "bible") {
    switch (bibleTarget) {
      case "synopsis":
        return {
          ...(braindump ? { braindump } : {}),
          ...(genre ? { genre } : {}),
        };
      case "characters":
      case "worldbuilding":
        return {
          ...(effectiveSynopsis
            ? { synopsis: effectiveSynopsis, synopsisIsBraindumpFallback }
            : {}),
        };
      case "outline":
        return {
          ...(genre ? { genre } : {}),
          pov,
          tense,
          ...(effectiveSynopsis
            ? { synopsis: effectiveSynopsis, synopsisIsBraindumpFallback }
            : {}),
          ...(visibleCharacters ? { characters: visibleCharacters } : {}),
          ...(visibleWorldbuilding ? { worldbuilding: visibleWorldbuilding } : {}),
        };
      case "scenes":
        return {
          ...(genre ? { genre } : {}),
          ...(style ? { style } : {}),
          pov,
          tense,
          ...(effectiveSynopsis
            ? { synopsis: effectiveSynopsis, synopsisIsBraindumpFallback }
            : {}),
          ...(outline ? { outline } : {}),
          ...(visibleCharacters ? { characters: visibleCharacters } : {}),
          ...(visibleWorldbuilding ? { worldbuilding: visibleWorldbuilding } : {}),
        };
      case "chapter_summary":
        return {
          ...(genre ? { genre } : {}),
          pov,
          tense,
          ...(effectiveSynopsis
            ? { synopsis: effectiveSynopsis, synopsisIsBraindumpFallback }
            : {}),
          ...(visibleCharacters ? { characters: visibleCharacters } : {}),
          ...(visibleWorldbuilding ? { worldbuilding: visibleWorldbuilding } : {}),
        };
      case "draft":
      default:
        return {
          ...(style ? { style } : {}),
          ...(styleExemplar ? { styleExemplar } : {}),
          ...(genre ? { genre } : {}),
          pov,
          tense,
          ...(effectiveSynopsis
            ? { synopsis: effectiveSynopsis, synopsisIsBraindumpFallback }
            : {}),
          ...(outline ? { outline } : {}),
          ...(visibleCharacters ? { characters: visibleCharacters } : {}),
          ...(visibleWorldbuilding ? { worldbuilding: visibleWorldbuilding } : {}),
        };
    }
  }

  if (feature === "write" || feature === "expand") {
    const isRoughDraft = feature === "write" && writeMode === "first_draft_rough";
    return {
      ...(style ? { style } : {}),
      ...(styleExemplar ? { styleExemplar } : {}),
      ...(genre ? { genre } : {}),
      pov,
      tense,
      ...(isRoughDraft && effectiveSynopsis
        ? { synopsis: effectiveSynopsis, synopsisIsBraindumpFallback }
        : {}),
      ...(isRoughDraft && outline ? { outline } : {}),
      ...(visibleCharacters ? { characters: visibleCharacters } : {}),
      ...(visibleWorldbuilding ? { worldbuilding: visibleWorldbuilding } : {}),
    };
  }

  if (feature === "rewrite") {
    return {
      ...(style ? { style } : {}),
      ...(styleExemplar ? { styleExemplar } : {}),
      ...(genre ? { genre } : {}),
      pov,
      tense,
    };
  }

  if (feature === "feedback") {
    return {
      ...(genre ? { genre } : {}),
      ...(style ? { style } : {}),
      pov,
      tense,
      ...(effectiveSynopsis ? { synopsis: effectiveSynopsis, synopsisIsBraindumpFallback } : {}),
      ...(visibleCharacters ? { characters: visibleCharacters } : {}),
      ...(visibleWorldbuilding ? { worldbuilding: visibleWorldbuilding } : {}),
      ...(outline ? { outline } : {}),
    };
  }

  // feature === "brainstorm"
  return {
    ...(genre ? { genre } : {}),
    ...(effectiveSynopsis ? { synopsis: effectiveSynopsis, synopsisIsBraindumpFallback } : {}),
    ...(visibleCharacters ? { characters: visibleCharacters } : {}),
    ...(visibleWorldbuilding ? { worldbuilding: visibleWorldbuilding } : {}),
  };
}
