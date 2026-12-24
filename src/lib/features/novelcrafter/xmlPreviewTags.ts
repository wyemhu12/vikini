// /lib/features/novelcrafter/xmlPreviewTags.ts
// Semantic group definitions, context-node tag mapping, and AST node types for XML preview.

import type { NovelcrafterContextNode } from "./contextNodes";

export type XmlSemanticGroup = "bible" | "style" | "chapter" | "directive";

export type XmlInlineSegment =
  | { kind: "text"; value: string }
  | {
      kind: "inline-tag";
      raw: string;
      tagName: string;
      group: XmlSemanticGroup;
      contextNode: NovelcrafterContextNode | null;
    };

export type XmlPreviewNode =
  | {
      kind: "element";
      id: string;
      tagName: string;
      openTagRaw: string;
      closeTagRaw: string | null;
      group: XmlSemanticGroup;
      contextNode: NovelcrafterContextNode | null;
      depth: number;
      isInline: boolean;
      inlineText?: string;
      children: readonly XmlPreviewNode[];
    }
  | {
      kind: "text-block";
      id: string;
      depth: number;
      segments: readonly XmlInlineSegment[];
    };

export const CONTEXT_NODE_XML_TAGS: Readonly<Record<NovelcrafterContextNode, string>> = {
  synopsis: "synopsis",
  outline: "outline",
  characters: "characters",
  worldbuilding: "worldbuilding",
  style: "style",
  genre: "genre",
  pov_tense: "narrative_pov_and_tense",
  story_so_far: "story_so_far",
  scenes: "scenes",
  previous_chapter_continuity: "previous_chapter_continuity",
  preceding_prose: "preceding_prose",
};

const XML_TAG_TO_CONTEXT_NODE: ReadonlyMap<string, NovelcrafterContextNode> = new Map(
  (Object.entries(CONTEXT_NODE_XML_TAGS) as Array<[NovelcrafterContextNode, string]>).map(
    ([node, xmlTag]) => [xmlTag, node]
  )
);

const BIBLE_TAGS = new Set<string>([
  "story_bible",
  "braindump",
  "synopsis",
  "outline",
  "characters",
  "character",
  "worldbuilding",
  "world_element",
  "current_synopsis",
  "current_characters",
  "current_worldbuilding",
  "current_outline",
  "current_section",
]);

const STYLE_TAGS = new Set<string>([
  "style",
  "style_exemplar",
  "style_guide",
  "genre",
  "narrative_pov_and_tense",
  "style_preferences",
  "master_gem_instructions",
  "task_instructions",
]);

const CHAPTER_TAGS = new Set<string>([
  "chapter_context",
  "chapter_title",
  "act_title",
  "chapter",
  "cross_chapter_summaries",
  "story_so_far",
  "scenes",
  "previous_chapter_continuity",
  "preceding_prose",
  "selected_text",
  "chapter_summary",
  "extra_instructions",
  "current_scenes",
  "current_chapter_summary",
]);

export function getXmlTagSemanticGroup(tagName: string): XmlSemanticGroup {
  const normalized = tagName.trim().toLowerCase();
  if (BIBLE_TAGS.has(normalized)) return "bible";
  if (STYLE_TAGS.has(normalized)) return "style";
  if (CHAPTER_TAGS.has(normalized)) return "chapter";
  return "directive";
}

export function getContextNodeForXmlTag(tagName: string): NovelcrafterContextNode | null {
  return XML_TAG_TO_CONTEXT_NODE.get(tagName.trim().toLowerCase()) ?? null;
}

export function getContextNodeSemanticGroup(node: NovelcrafterContextNode): XmlSemanticGroup {
  return getXmlTagSemanticGroup(CONTEXT_NODE_XML_TAGS[node]);
}
