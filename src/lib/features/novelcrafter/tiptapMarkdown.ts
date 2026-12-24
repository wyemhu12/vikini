// /lib/features/novelcrafter/tiptapMarkdown.ts
// Lossless Markdown <-> Tiptap JSON converter, inline Beat block stripper, and quote locator.

import { findQuoteRangeInText } from "./feedbackParser";

export type ManuscriptFormat =
  | "bold"
  | "italic"
  | "strike"
  | "h1"
  | "h2"
  | "blockquote"
  | "ul"
  | "ol"
  | "hr";

export interface TiptapJsonMark {
  type: "bold" | "italic" | "strike";
}

export interface TiptapJsonNode {
  type: string;
  attrs?: Record<string, string | number | boolean | null>;
  content?: TiptapJsonNode[];
  marks?: TiptapJsonMark[];
  text?: string;
}

export interface TiptapJsonDoc {
  type: "doc";
  content: TiptapJsonNode[];
}

const BEAT_BLOCK_START_RE = /^[ \t]*:::nc-beat(?:\{([^}\n]*)\})?[ \t]*$/;
const BEAT_BLOCK_END_RE = /^[ \t]*:::[ \t]*$/;
const HEADING_RE = /^(#{1,3})[ \t]+(.*)$/;
const HR_RE = /^[ \t]*(?:---|\*\*\*|___)[ \t]*$/;
const BULLET_LINE_RE = /^[ \t]*[-*+][ \t]+(.*)$/;
const ORDERED_LINE_RE = /^[ \t]*(\d+)\.[ \t]+(.*)$/;
const BLOCKQUOTE_LINE_RE = /^[ \t]*>[ \t]?(.*)$/;

function parseBeatAttrs(rawAttrs?: string): { id: string; collapsed: boolean } {
  const idMatch = rawAttrs?.match(/id="([^"]+)"/);
  const collapsedMatch = rawAttrs?.match(/collapsed="(true|false)"/i);
  return {
    id: idMatch ? idMatch[1] : `beat-${Math.random().toString(36).slice(2, 8)}`,
    collapsed: collapsedMatch ? collapsedMatch[1].toLowerCase() === "true" : false,
  };
}

export function stripInlineBeatBlocks(markdown: string): string {
  if (!markdown) return "";
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const kept: string[] = [];
  let inBeat = false;

  for (const line of lines) {
    if (!inBeat && BEAT_BLOCK_START_RE.test(line)) {
      inBeat = true;
      continue;
    }
    if (inBeat) {
      if (BEAT_BLOCK_END_RE.test(line)) {
        inBeat = false;
      }
      continue;
    }
    kept.push(line);
  }

  return kept
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function appendMarkedText(out: TiptapJsonNode[], text: string, marks: TiptapJsonMark[]): void {
  if (!text) return;
  const normalizedMarks = marks.length > 0 ? marks.map((m) => ({ ...m })) : undefined;
  const prev = out[out.length - 1];
  const key = (list?: TiptapJsonMark[]) =>
    list
      ? list
          .map((m) => m.type)
          .sort()
          .join(",")
      : "";
  if (prev && prev.type === "text" && key(prev.marks) === key(normalizedMarks)) {
    prev.text = (prev.text ?? "") + text;
    return;
  }
  out.push({ type: "text", text, ...(normalizedMarks ? { marks: normalizedMarks } : {}) });
}

function hasWordBoundaryAt(text: string, pos: number): boolean {
  if (pos < 0 || pos >= text.length) return true;
  return !/[\p{L}\p{N}_]/u.test(text[pos]);
}

function findClosingDelimiter(
  text: string,
  delim: string,
  from: number,
  wordBoundary = false
): number {
  let cursor = from;
  while (cursor < text.length) {
    const idx = text.indexOf(delim, cursor);
    if (idx === -1) return -1;
    // Skip nested **...** pairs when searching for closing single-* (must precede whitespace check)
    if (delim === "*" && text.startsWith("**", idx)) {
      const nestedClose =
        text[idx + 2] && !/\s/.test(text[idx + 2]) ? findClosingDelimiter(text, "**", idx + 2) : -1;
      cursor = nestedClose !== -1 ? nestedClose + 2 : idx + 2;
      continue;
    }
    // Do not close single-* on trailing whitespace before closing delimiter
    if (delim === "*" && /\s/.test(text[idx - 1] || "")) {
      cursor = idx + 1;
      continue;
    }
    if (wordBoundary && !hasWordBoundaryAt(text, idx + delim.length)) {
      cursor = idx + 1;
      continue;
    }
    return idx;
  }
  return -1;
}

interface InlineDelimiterSpec {
  delim: string;
  marks: TiptapJsonMark["type"][];
  wordBoundary?: boolean;
  excludePrefix?: string;
}

const INLINE_DELIMITERS: readonly InlineDelimiterSpec[] = [
  { delim: "***", marks: ["bold", "italic"] },
  { delim: "**", marks: ["bold"] },
  { delim: "~~", marks: ["strike"] },
  { delim: "*", marks: ["italic"], excludePrefix: "**" },
  { delim: "_", marks: ["italic"], wordBoundary: true, excludePrefix: "__" },
];

export function parseInlineMarkdown(
  text: string,
  activeMarks: TiptapJsonMark[] = []
): TiptapJsonNode[] {
  const out: TiptapJsonNode[] = [];
  let i = 0;

  while (i < text.length) {
    const rest = text.slice(i);
    let matched = false;
    for (const spec of INLINE_DELIMITERS) {
      const len = spec.delim.length;
      if (!rest.startsWith(spec.delim)) continue;
      if (spec.excludePrefix && rest.startsWith(spec.excludePrefix)) continue;
      if (spec.wordBoundary && !hasWordBoundaryAt(text, i - 1)) continue;
      if (!text[i + len] || /\s/.test(text[i + len])) continue;
      const closeIdx = findClosingDelimiter(text, spec.delim, i + len, spec.wordBoundary);
      if (closeIdx <= i + len) continue;
      const innerMarks = [...activeMarks, ...spec.marks.map((type) => ({ type }))];
      const inner = parseInlineMarkdown(text.slice(i + len, closeIdx), innerMarks);
      inner.forEach((n) => appendMarkedText(out, n.text ?? "", n.marks ?? []));
      i = closeIdx + len;
      matched = true;
      break;
    }
    if (!matched) {
      appendMarkedText(out, text[i], activeMarks);
      i += 1;
    }
  }

  return out;
}

function buildParagraphNode(textLines: string[]): TiptapJsonNode {
  const content: TiptapJsonNode[] = [];
  textLines.forEach((line, idx) => {
    if (idx > 0) content.push({ type: "hardBreak" });
    content.push(...parseInlineMarkdown(line));
  });
  return content.length > 0 ? { type: "paragraph", content } : { type: "paragraph" };
}

function collectListItems(
  lines: string[],
  startIdx: number,
  pattern: RegExp,
  textGroup: number
): { items: TiptapJsonNode[]; nextIdx: number } {
  const items: TiptapJsonNode[] = [];
  let i = startIdx;
  while (i < lines.length) {
    if (!lines[i].trim()) {
      let probe = i + 1;
      while (probe < lines.length && !lines[probe].trim()) probe += 1;
      if (probe < lines.length && pattern.test(lines[probe])) {
        i = probe;
        continue;
      }
      break;
    }
    const m = pattern.exec(lines[i]);
    if (!m) break;
    const inline = parseInlineMarkdown(m[textGroup]);
    items.push({
      type: "listItem",
      content: [inline.length > 0 ? { type: "paragraph", content: inline } : { type: "paragraph" }],
    });
    i += 1;
  }
  return { items, nextIdx: i };
}

export function markdownToTiptapDoc(markdown: string): TiptapJsonDoc {
  const normalized = (markdown ?? "").replace(/\r\n/g, "\n");
  if (!normalized.trim()) {
    return { type: "doc", content: [{ type: "paragraph" }] };
  }

  const lines = normalized.split("\n");
  const blocks: TiptapJsonNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }

    const beatStart = BEAT_BLOCK_START_RE.exec(line);
    if (beatStart) {
      const attrs = parseBeatAttrs(beatStart[1]);
      const promptLines: string[] = [];
      i += 1;
      while (i < lines.length && !BEAT_BLOCK_END_RE.test(lines[i])) {
        // Unescape lines escaped with \::: inside scene beat prompts
        promptLines.push(lines[i].replace(/^([ \t]*)\\(:::[ \t]*)$/, "$1$2"));
        i += 1;
      }
      if (i < lines.length && BEAT_BLOCK_END_RE.test(lines[i])) i += 1;
      blocks.push({
        type: "sceneBeat",
        attrs: { id: attrs.id, prompt: promptLines.join("\n").trim(), collapsed: attrs.collapsed },
      });
      continue;
    }

    const headingMatch = HEADING_RE.exec(line);
    if (headingMatch) {
      const inline = parseInlineMarkdown(headingMatch[2]);
      blocks.push({
        type: "heading",
        attrs: { level: headingMatch[1].length },
        ...(inline.length > 0 ? { content: inline } : {}),
      });
      i += 1;
      continue;
    }
    if (HR_RE.test(line)) {
      blocks.push({ type: "horizontalRule" });
      i += 1;
      continue;
    }
    if (BLOCKQUOTE_LINE_RE.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length) {
        const m = BLOCKQUOTE_LINE_RE.exec(lines[i]);
        if (!m) break;
        quoteLines.push(m[1]);
        i += 1;
      }
      blocks.push({ type: "blockquote", content: [buildParagraphNode(quoteLines)] });
      continue;
    }

    if (BULLET_LINE_RE.test(line)) {
      const { items, nextIdx } = collectListItems(lines, i, BULLET_LINE_RE, 1);
      blocks.push({ type: "bulletList", content: items });
      i = nextIdx;
      continue;
    }

    const firstOrd = ORDERED_LINE_RE.exec(line);
    if (firstOrd) {
      const start = Math.max(1, Number.parseInt(firstOrd[1], 10) || 1);
      const { items, nextIdx } = collectListItems(lines, i, ORDERED_LINE_RE, 2);
      blocks.push({
        type: "orderedList",
        ...(start !== 1 ? { attrs: { start } } : {}),
        content: items,
      });
      i = nextIdx;
      continue;
    }

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !BEAT_BLOCK_START_RE.test(lines[i]) &&
      !HEADING_RE.test(lines[i]) &&
      !HR_RE.test(lines[i]) &&
      !BLOCKQUOTE_LINE_RE.test(lines[i]) &&
      !BULLET_LINE_RE.test(lines[i]) &&
      !ORDERED_LINE_RE.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push(buildParagraphNode(paraLines));
  }

  return {
    type: "doc",
    content: blocks.length > 0 ? blocks : [{ type: "paragraph" }],
  };
}

function serializeInlineNodes(nodes?: readonly TiptapJsonNode[]): string {
  if (!nodes || nodes.length === 0) return "";
  return nodes
    .map((node) => {
      if (node.type === "hardBreak") return "\n";
      const rawText = node.text ?? "";
      if (!rawText) return "";
      const markSet = new Set((node.marks ?? []).map((m) => m.type));
      const hasMark = markSet.has("bold") || markSet.has("italic") || markSet.has("strike");
      if (!hasMark) return rawText;
      const wsMatch = rawText.match(/^(\s*)([\s\S]*?)(\s*)$/);
      const lead = wsMatch?.[1] ?? "";
      const core = wsMatch?.[2] ?? rawText;
      const trail = wsMatch?.[3] ?? "";
      if (!core) return rawText;
      let out = core;
      if (markSet.has("bold") && markSet.has("italic")) out = `***${out}***`;
      else if (markSet.has("bold")) out = `**${out}**`;
      else if (markSet.has("italic")) out = `*${out}*`;
      if (markSet.has("strike")) out = `~~${out}~~`;
      return `${lead}${out}${trail}`;
    })
    .join("");
}

function serializeBlockNode(node: TiptapJsonNode): string {
  switch (node.type) {
    case "heading": {
      const lvl = node.attrs?.level;
      const level = typeof lvl === "number" && lvl >= 1 && lvl <= 3 ? lvl : 1;
      return `${"#".repeat(level)} ${serializeInlineNodes(node.content)}`.trimEnd();
    }
    case "horizontalRule":
      return "---";
    case "blockquote":
      return (node.content ?? [])
        .map(serializeBlockNode)
        .filter(Boolean)
        .join("\n")
        .split("\n")
        .map((l) => `> ${l}`)
        .join("\n");
    case "bulletList":
      return (node.content ?? [])
        .map((it) => `- ${(it.content ?? []).map(serializeBlockNode).join(" ").trim()}`)
        .join("\n");
    case "orderedList": {
      const start =
        typeof node.attrs?.start === "number" && node.attrs.start >= 1 ? node.attrs.start : 1;
      return (node.content ?? [])
        .map(
          (it, idx) =>
            `${start + idx}. ${(it.content ?? []).map(serializeBlockNode).join(" ").trim()}`
        )
        .join("\n");
    }
    case "sceneBeat": {
      const rawPrompt = typeof node.attrs?.prompt === "string" ? node.attrs.prompt.trim() : "";
      const safePrompt = rawPrompt
        .split("\n")
        .map((line) =>
          BEAT_BLOCK_END_RE.test(line) ? line.replace(/^([ \t]*)(:::)/, "$1\\$2") : line
        )
        .join("\n");
      const attrsParts: string[] = [];
      if (node.attrs?.collapsed) attrsParts.push('collapsed="true"');
      const id = typeof node.attrs?.id === "string" ? node.attrs.id.trim() : "";
      if (id && !/^beat-[a-z0-9]{6}$/.test(id)) {
        attrsParts.push(`id="${id.replace(/"/g, "")}"`);
      }
      const attrStr = attrsParts.length > 0 ? `{${attrsParts.join(" ")}}` : "";
      return safePrompt ? `:::nc-beat${attrStr}\n${safePrompt}\n:::` : `:::nc-beat${attrStr}\n:::`;
    }
    default:
      return serializeInlineNodes(node.content);
  }
}

export function tiptapDocToMarkdown(doc: TiptapJsonDoc): string {
  const blocks = doc?.content ?? [];
  if (
    blocks.length === 0 ||
    (blocks.length === 1 && blocks[0].type === "paragraph" && !blocks[0].content?.length)
  ) {
    return "";
  }
  return blocks
    .map(serializeBlockNode)
    .filter((b, _, arr) => b !== "" || arr.length > 1)
    .join("\n\n")
    .trimEnd();
}

function collectPlainText(nodes?: readonly TiptapJsonNode[]): string {
  if (!nodes || nodes.length === 0) return "";
  return nodes
    .map((n) => (n.type === "hardBreak" ? "\n" : (n.text ?? collectPlainText(n.content))))
    .join("");
}

export function markdownToPlainText(markdown: string): string {
  const doc = markdownToTiptapDoc(markdown);
  const parts: string[] = [];

  for (const block of doc.content) {
    if (block.type === "sceneBeat" || block.type === "horizontalRule") continue;
    if (
      block.type === "bulletList" ||
      block.type === "orderedList" ||
      block.type === "blockquote"
    ) {
      for (const child of block.content ?? []) {
        const line = collectPlainText(child.content);
        if (line) parts.push(line);
      }
      continue;
    }
    const text = collectPlainText(block.content);
    if (text) parts.push(text);
  }

  return parts.join("\n\n");
}

export function findFeedbackQuoteInMarkdown(
  markdown: string,
  quote: string
): { start: number; end: number } | null {
  const plain = markdownToPlainText(markdown);
  const inPlain = findQuoteRangeInText(plain, quote);
  if (inPlain) return inPlain;
  return findQuoteRangeInText(stripInlineBeatBlocks(markdown), quote);
}
