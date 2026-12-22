// /lib/features/novelcrafter/feedbackParser.ts
// Structured parser, regex-safe quote locator, LCS word-level diff, and 1-click suggestion applier for Sudowrite-style Feedback

import { FIELD_MAX_LENGTHS, normalizeFeedbackItems } from "./stateLimits";
import { unescapeXmlPromptText } from "./storyBibleSerializer";
import {
  MAX_CUSTOM_INSTRUCTION_CHARS,
  MAX_FEEDBACK_ITEMS_PER_CHAPTER,
  type NovelcrafterFeedbackItem,
} from "./types";

export const FEEDBACK_OK_CATEGORY = "NO_ISSUES";
export const FEEDBACK_OK_DEFAULT_SENTINEL = "NO_ISSUES_FOUND";

export function buildFeedbackReplyInstruction(
  comment: string,
  replyText: string
): { instruction: string; reply: string } {
  const reply = replyText.trim().slice(0, FIELD_MAX_LENGTHS.feedbackReply);
  const safeComment = comment.trim().slice(0, FIELD_MAX_LENGTHS.feedbackComment);
  return {
    reply,
    instruction: `${safeComment}\nUser follow-up: ${reply}`.slice(0, MAX_CUSTOM_INSTRUCTION_CHARS),
  };
}

export interface WordDiffSegment {
  type: "equal" | "delete" | "insert";
  text: string;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function escapeQuoteAwareRegExp(token: string): string {
  return escapeRegExp(token)
    .replace(/["“”„‟]/g, '["“”„‟]')
    .replace(/['‘’‚‛]/g, "['‘’‚‛]");
}

function stripOuterCodeFences(rawText: string): string {
  const trimmed = rawText.trim();
  const withoutOpen = trimmed.replace(/^```[a-zA-Z0-9_-]*[ \t]*\r?\n/, "");
  if (withoutOpen !== trimmed) {
    return withoutOpen.replace(/\r?\n```[ \t]*$/, "").trim();
  }
  return trimmed;
}

function unwrapCdata(raw: string): string {
  const trimmed = raw.trim();
  const cdataMatch = /^<!\[CDATA\[([\s\S]*?)\]\]>$/i.exec(trimmed);
  return cdataMatch ? cdataMatch[1].trim() : trimmed;
}

function extractXmlTag(block: string, tagName: string): string {
  const regex = new RegExp(`<${tagName}(?:\\s+[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const match = regex.exec(block);
  return match ? unwrapCdata(match[1]) : "";
}

function tryParseFeedbackJson(
  cleanedText: string,
  nowMs: number
): { isJsonLike: boolean; isValidJson: boolean; items: NovelcrafterFeedbackItem[] } {
  const startsLikeJson = /^[[{]/.test(cleanedText);
  if (!startsLikeJson) return { isJsonLike: false, isValidJson: false, items: [] };
  try {
    const parsed: unknown = JSON.parse(cleanedText);
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === "object" && Array.isArray((parsed as { items?: unknown }).items)
        ? (parsed as { items: unknown[] }).items
        : [];
    const items: NovelcrafterFeedbackItem[] = [];
    for (const entry of list) {
      if (!entry || typeof entry !== "object") continue;
      const rec = entry as Record<string, unknown>;
      const comment = typeof rec.comment === "string" ? rec.comment.trim().slice(0, 10_000) : "";
      if (!comment) continue;
      const category =
        typeof rec.category === "string" && rec.category.trim()
          ? rec.category.trim().toUpperCase().slice(0, 80)
          : "EDITORIAL";
      const quote = typeof rec.quote === "string" ? rec.quote.trim().slice(0, 10_000) : "";
      const suggestion =
        typeof rec.suggestion === "string" ? rec.suggestion.trim().slice(0, 15_000) : "";
      const idx = items.length + 1;
      items.push({
        id: `fb-${nowMs}-${idx}`,
        category,
        quote,
        comment,
        suggestion,
        status: "open",
        createdAt: nowMs + idx,
      });
      if (items.length >= MAX_FEEDBACK_ITEMS_PER_CHAPTER) break;
    }
    return { isJsonLike: true, isValidJson: true, items };
  } catch {
    // Partial or malformed JSON while streaming falls through to XML/incomplete handling.
    return { isJsonLike: true, isValidJson: false, items: [] };
  }
}

function makeNoIssuesItem(summary: string, nowMs: number): NovelcrafterFeedbackItem {
  const cleanSummary = summary.trim().slice(0, 10_000);
  return {
    id: `fb-${nowMs}-ok`,
    category: FEEDBACK_OK_CATEGORY,
    quote: "",
    comment: cleanSummary || FEEDBACK_OK_DEFAULT_SENTINEL,
    suggestion: "",
    status: "open",
    createdAt: nowMs,
  };
}

/**
 * Parse <feedback_item> blocks (with optional attributes, CDATA, or outer code fences) or JSON emitted by Feedback.
 * When `isStreaming === true`, incomplete XML blocks or truncated JSON never throw or produce flickering cards.
 */
export function parseFeedbackItems(
  rawText: string,
  options?: { isStreaming?: boolean; nowMs?: number }
): NovelcrafterFeedbackItem[] {
  if (!rawText || !rawText.trim()) return [];
  const nowMs = options?.nowMs ?? Date.now();
  const isStreaming = Boolean(options?.isStreaming);
  const cleanedText = stripOuterCodeFences(rawText);
  const items: NovelcrafterFeedbackItem[] = [];

  const blockRegex = /<feedback_item(?:\s+[^>]*)?>([\s\S]*?)<\/feedback_item>/gi;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = blockRegex.exec(cleanedText)) !== null) {
    const inner = match[1];
    const category = (extractXmlTag(inner, "category") || "EDITORIAL").toUpperCase().slice(0, 80);
    const quote = unescapeXmlPromptText(extractXmlTag(inner, "quote")).slice(0, 10_000);
    const comment = unescapeXmlPromptText(extractXmlTag(inner, "comment")).slice(0, 10_000);
    const suggestion = unescapeXmlPromptText(extractXmlTag(inner, "suggestion")).slice(0, 15_000);

    if (comment) {
      idx += 1;
      items.push({
        id: `fb-${nowMs}-${idx}`,
        category,
        quote,
        comment,
        suggestion,
        status: "open",
        createdAt: nowMs + idx,
      });
    }
    if (items.length >= MAX_FEEDBACK_ITEMS_PER_CHAPTER) {
      break;
    }
  }

  if (items.length === 0) {
    const okClosedMatch = /<feedback_ok(?:\s+[^>]*)?>([\s\S]*?)<\/feedback_ok>/i.exec(cleanedText);
    if (okClosedMatch) {
      const summary = unescapeXmlPromptText(unwrapCdata(okClosedMatch[1]));
      return [makeNoIssuesItem(summary, nowMs)];
    }
    if (!isStreaming) {
      const okOpenMatch = /<feedback_ok(?:\s+[^>]*)?>([\s\S]*)$/i.exec(cleanedText);
      if (okOpenMatch) {
        const summary = unescapeXmlPromptText(unwrapCdata(okOpenMatch[1]));
        return [makeNoIssuesItem(summary, nowMs)];
      }
    }
  }

  if (items.length === 0) {
    const jsonAttempt = tryParseFeedbackJson(cleanedText, nowMs);
    if (jsonAttempt.isJsonLike) {
      if (jsonAttempt.items.length > 0) {
        return jsonAttempt.items;
      }
      if (!isStreaming && jsonAttempt.isValidJson) {
        return [makeNoIssuesItem("", nowMs)];
      }
      return [];
    }
  }

  if (items.length === 0 && !isStreaming) {
    if (
      cleanedText.length > 0 &&
      !/<feedback_item(?:\s|>)/i.test(cleanedText) &&
      !/<feedback_ok(?:\s|>)/i.test(cleanedText)
    ) {
      items.push({
        id: `fb-${nowMs}-1`,
        category: "EDITORIAL",
        quote: "",
        comment: unescapeXmlPromptText(cleanedText).slice(0, 10_000),
        suggestion: "",
        status: "open",
        createdAt: nowMs,
      });
    }
  }

  return items;
}

export interface FeedbackStreamProgress {
  completedCount: number;
  isNoIssuesStreaming: boolean;
  hasInFlightItem: boolean;
  inFlightCategory: string;
  inFlightCommentPreview: string;
  receivedChars: number;
}

/**
 * Inspect a partial Feedback stream buffer and report structured progress without emitting raw XML tags.
 */
export function parseFeedbackStreamProgress(rawText: string): FeedbackStreamProgress {
  if (!rawText || !rawText.trim()) {
    return {
      completedCount: 0,
      isNoIssuesStreaming: false,
      hasInFlightItem: false,
      inFlightCategory: "",
      inFlightCommentPreview: "",
      receivedChars: 0,
    };
  }

  const cleanedText = stripOuterCodeFences(rawText);
  const parsed = parseFeedbackItems(rawText, { isStreaming: true, nowMs: 0 });
  const isOnlyNoIssues = parsed.length === 1 && parsed[0].category === FEEDBACK_OK_CATEGORY;
  const completedCount = isOnlyNoIssues ? 0 : parsed.length;
  const isNoIssuesStreaming = isOnlyNoIssues || /<feedback_ok(?:\s|>)/i.test(cleanedText);

  const openTagRegex = /<feedback_item(?:\s+[^>]*)?>/gi;
  let lastOpenIdx = -1;
  let lastOpenMatch: RegExpExecArray | null = null;
  let openMatch: RegExpExecArray | null;
  while ((openMatch = openTagRegex.exec(cleanedText)) !== null) {
    lastOpenIdx = openMatch.index;
    lastOpenMatch = openMatch;
  }

  const closeTagRegex = /<\/feedback_item>/gi;
  let lastCloseIdx = -1;
  let closeMatch: RegExpExecArray | null;
  while ((closeMatch = closeTagRegex.exec(cleanedText)) !== null) {
    lastCloseIdx = closeMatch.index;
  }

  let hasInFlightItem = false;
  let inFlightCategory = "";
  let inFlightCommentPreview = "";

  if (lastOpenIdx !== -1 && lastOpenIdx > lastCloseIdx && lastOpenMatch) {
    hasInFlightItem = true;
    const tail = cleanedText.slice(lastOpenIdx + lastOpenMatch[0].length);
    const closedCategory = extractXmlTag(tail, "category");
    const openCategoryMatch = closedCategory ? null : /<category(?:\s+[^>]*)?>([^<]*)/i.exec(tail);
    const rawCategory = closedCategory || (openCategoryMatch ? openCategoryMatch[1] : "");
    inFlightCategory = unescapeXmlPromptText(rawCategory).trim().toUpperCase().slice(0, 40);

    const closedComment = extractXmlTag(tail, "comment");
    const openCommentMatch = closedComment ? null : /<comment(?:\s+[^>]*)?>([\s\S]*)$/i.exec(tail);
    let rawComment = closedComment || (openCommentMatch ? openCommentMatch[1] : "");
    if (!closedComment && openCommentMatch) {
      rawComment = rawComment.replace(/<[^>]*$/, "");
      rawComment = unwrapCdata(rawComment.replace(/<!\[CDATA\[/i, "").replace(/\]\]>$/, ""));
    }
    inFlightCommentPreview = unescapeXmlPromptText(rawComment)
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 180);
  }

  return {
    completedCount,
    isNoIssuesStreaming,
    hasInFlightItem,
    inFlightCategory,
    inFlightCommentPreview,
    receivedChars: cleanedText.length,
  };
}

/**
 * Locate the start and end character offsets of `quote` inside `chapterContent`.
 * Uses exact indexOf first, then falls back to whitespace- and curly-quote-tolerant regex match.
 */
export function findQuoteRangeInText(
  chapterContent: string,
  quote: string
): { start: number; end: number } | null {
  const trimmedQuote = quote.trim();
  if (!trimmedQuote || !chapterContent) {
    return null;
  }

  const exactIndex = chapterContent.indexOf(trimmedQuote);
  if (exactIndex !== -1) {
    return {
      start: exactIndex,
      end: exactIndex + trimmedQuote.length,
    };
  }

  const tokens = trimmedQuote.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return null;
  }

  const pattern = tokens.map(escapeQuoteAwareRegExp).join("\\s+");
  try {
    const regex = new RegExp(pattern);
    const match = regex.exec(chapterContent);
    if (!match || match.index === undefined) {
      return null;
    }
    return {
      start: match.index,
      end: match.index + match[0].length,
    };
  } catch {
    // Invalid dynamic regex pattern from arbitrary quote text; treat as not found.
    return null;
  }
}

/**
 * Replace the first occurrence of `quote` inside `chapterContent` with `suggestion`.
 */
export function applyFeedbackSuggestionToText(
  chapterContent: string,
  quote: string,
  suggestion: string
): { updatedContent: string; applied: boolean } {
  const cleanSuggestion = suggestion.trim();
  if (!cleanSuggestion) {
    return { updatedContent: chapterContent, applied: false };
  }

  const range = findQuoteRangeInText(chapterContent, quote);
  if (!range) {
    return { updatedContent: chapterContent, applied: false };
  }

  const updatedContent =
    chapterContent.slice(0, range.start) + cleanSuggestion + chapterContent.slice(range.end);

  return {
    updatedContent,
    applied: true,
  };
}

function tokenizeWordsAndSpaces(text: string): string[] {
  return text.match(/\S+|\s+/g) ?? [];
}

/**
 * Compute a word-level diff between `quote` and `suggestion` for rendering
 * strikethrough deletions and accent-highlighted insertions in the Feedback card.
 */
export function computeWordDiff(quote: string, suggestion: string): WordDiffSegment[] {
  const cleanQuote = quote.trim();
  const cleanSuggestion = suggestion.trim();

  if (!cleanQuote && !cleanSuggestion) return [];
  if (!cleanQuote) return [{ type: "insert", text: cleanSuggestion }];
  if (!cleanSuggestion) return [{ type: "delete", text: cleanQuote }];

  const a = tokenizeWordsAndSpaces(cleanQuote);
  const b = tokenizeWordsAndSpaces(cleanSuggestion);

  let prefixLen = 0;
  const minLen = Math.min(a.length, b.length);
  while (prefixLen < minLen && a[prefixLen] === b[prefixLen]) {
    prefixLen += 1;
  }

  let suffixLen = 0;
  while (
    suffixLen < a.length - prefixLen &&
    suffixLen < b.length - prefixLen &&
    a[a.length - 1 - suffixLen] === b[b.length - 1 - suffixLen]
  ) {
    suffixLen += 1;
  }

  const prefixTokens = a.slice(0, prefixLen);
  const suffixTokens = suffixLen > 0 ? a.slice(a.length - suffixLen) : [];
  const midA = a.slice(prefixLen, a.length - suffixLen);
  const midB = b.slice(prefixLen, b.length - suffixLen);

  const rawSegments: WordDiffSegment[] = [];
  if (prefixTokens.length > 0) {
    rawSegments.push({ type: "equal", text: prefixTokens.join("") });
  }

  // Guard against quadratic blowup on very long changed middle windows
  if (midA.length * midB.length > 90_000) {
    if (midA.length > 0) {
      rawSegments.push({ type: "delete", text: midA.join("") });
    }
    if (midA.length > 0 && midB.length > 0) {
      rawSegments.push({ type: "equal", text: " " });
    }
    if (midB.length > 0) {
      rawSegments.push({ type: "insert", text: midB.join("") });
    }
  } else if (midA.length > 0 || midB.length > 0) {
    const m = midA.length;
    const n = midB.length;
    const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));

    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (midA[i] === midB[j]) {
          dp[i][j] = 1 + dp[i + 1][j + 1];
        } else {
          dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midA[i] === midB[j]) {
        rawSegments.push({ type: "equal", text: midA[i] });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        rawSegments.push({ type: "delete", text: midA[i] });
        i++;
      } else {
        rawSegments.push({ type: "insert", text: midB[j] });
        j++;
      }
    }
    while (i < m) {
      rawSegments.push({ type: "delete", text: midA[i++] });
    }
    while (j < n) {
      rawSegments.push({ type: "insert", text: midB[j++] });
    }
  }

  if (suffixTokens.length > 0) {
    rawSegments.push({ type: "equal", text: suffixTokens.join("") });
  }

  const merged: WordDiffSegment[] = [];
  for (const seg of rawSegments) {
    const prev = merged[merged.length - 1];
    if (prev && prev.type === seg.type) {
      prev.text += seg.text;
    } else {
      merged.push({ ...seg });
    }
  }

  return merged;
}

export function mergeStreamedFeedbackItems(params: {
  parsedItems: NovelcrafterFeedbackItem[];
  baseItems: NovelcrafterFeedbackItem[];
  isReplyMode?: boolean;
}): NovelcrafterFeedbackItem[] {
  const { parsedItems, baseItems, isReplyMode } = params;
  if (parsedItems.length === 0) {
    return baseItems;
  }

  const retainedBase = isReplyMode
    ? baseItems
    : baseItems.filter(
        (item) =>
          item.status === "resolved" || Boolean(item.userReply?.trim()) || Boolean(item.rating)
      );

  const combined = [...parsedItems, ...retainedBase];
  const seen = new Set<string>();
  const deduped: NovelcrafterFeedbackItem[] = [];

  for (const item of combined) {
    const key = `${item.category.trim().toUpperCase()}::${item.quote.trim().toLowerCase()}::${item.comment.trim().toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
  }

  return normalizeFeedbackItems(deduped);
}
