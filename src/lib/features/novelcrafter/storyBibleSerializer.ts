// /lib/features/novelcrafter/storyBibleSerializer.ts
// Combines Unified Codex cards (or legacy Story Bible cards) with free-form notes for AI prompt context.

import { serializeUnifiedCodexEntries } from "./codexContextEngine";
import type { StoryBible, StoryBibleCharacterCard } from "./types";

export type CharacterDetailField = "appearance" | "traits" | "relationships" | "secret";

export function isCharacterFieldVisibleToAi(
  card: Pick<
    StoryBibleCharacterCard,
    "appearanceVisibleToAI" | "traitsVisibleToAI" | "relationshipsVisibleToAI" | "secretVisibleToAI"
  >,
  field: CharacterDetailField
): boolean {
  if (field === "secret") return card.secretVisibleToAI === true;
  if (field === "appearance") return card.appearanceVisibleToAI !== false;
  if (field === "relationships") return card.relationshipsVisibleToAI !== false;
  return card.traitsVisibleToAI !== false;
}

export function escapeXmlPromptText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function unescapeXmlPromptText(text: string): string {
  return text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

export type StoryBibleSerializeMode = "ai" | "author_export";

export interface SerializeStoryBibleOptions {
  activeContextText?: string;
  activeChapterId?: string;
  chapterIdsOrder?: readonly string[];
  mode?: StoryBibleSerializeMode;
}

export function serializeStoryBibleWithStructuredCards(
  bible: StoryBible,
  options?: SerializeStoryBibleOptions
): {
  charactersText: string;
  worldbuildingText: string;
  outlineText: string;
} {
  return serializeUnifiedCodexEntries(bible, options);
}
