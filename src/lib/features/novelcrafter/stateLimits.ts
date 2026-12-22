// /lib/features/novelcrafter/stateLimits.ts
// Field-level sanitization and non-destructive clamping to prevent whole-story resets (NC-01)

import { DEFAULT_MODEL } from "@/lib/core/modelRegistry";
import {
  claimUniqueId,
  normalizePlotMatrixData,
  normalizeWorkshopChatMessages,
} from "./codexLimits";
import { MAX_WORKSHOP_MESSAGE_CHARS, MAX_WORKSHOP_THINKING_CHARS } from "./codexSchemas";
import { MAX_PROMPT_DIRECTIVE_OVERRIDE_CHARS } from "./contextNodes";
import { normalizeStoryBible } from "./storyBibleLimits";
import {
  MAX_CHAPTER_ACT_CHARS,
  MAX_CHAPTERS,
  MAX_CHAPTER_SNAPSHOTS,
  MAX_CHAPTER_SUMMARY_CHARS,
  MAX_CODEX_ALIAS_CHARS,
  MAX_FEEDBACK_ITEMS_PER_CHAPTER,
  MAX_HISTORY_CARDS,
  MAX_SNAPSHOT_LABEL_CHARS,
  NOVELCRAFTER_BIBLE_TARGETS,
  NOVELCRAFTER_FEATURE_SLOTS,
  NOVELCRAFTER_HISTORY_CARD_FEATURE_SLOTS,
  type NovelcrafterChapterSnapshot,
  type NovelcrafterFeedbackItem,
  type NovelcrafterHistoryCard,
  type NovelcrafterStoryState,
} from "./types";

export const FIELD_MAX_LENGTHS = {
  braindump: 50_000,
  genre: 2_000,
  style: 10_000,
  synopsis: 30_000,
  characters: 50_000,
  worldbuilding: 50_000,
  outline: 50_000,
  chapterTitle: 200,
  chapterActTitle: MAX_CHAPTER_ACT_CHARS,
  chapterScenes: 30_000,
  chapterExtraInstructions: 4_000,
  chapterSummary: MAX_CHAPTER_SUMMARY_CHARS,
  chapterContent: 150_000,
  codexAlias: MAX_CODEX_ALIAS_CHARS,
  snapshotLabel: MAX_SNAPSHOT_LABEL_CHARS,
  feedbackQuote: 10_000,
  feedbackComment: 10_000,
  feedbackSuggestion: 15_000,
  feedbackReply: 2_000,
  historyCardContent: 150_000,
  historyCardThinking: 100_000,
  promptDirectiveOverride: MAX_PROMPT_DIRECTIVE_OVERRIDE_CHARS,
  promptPresetName: 80,
} as const;

export function truncateText(val: unknown, max: number, fallback = ""): string {
  if (typeof val !== "string") return fallback;
  return val.length > max ? val.slice(0, max) : val;
}

export const CARD_TRUNCATION_NOTICE = "\n\n[[TRUNCATED:150000]]";

const TRUNCATION_NOTICE_REGEX = /(?:\n\n\[\[TRUNCATED:\d+\]\]|\n\n\[⚠️ Đã cắt bớt[^\]]*\])\s*$/u;

export function truncateTextWithNotice(
  val: string,
  max: number,
  notice = CARD_TRUNCATION_NOTICE
): string {
  if (val.length <= max) return val;
  return val.slice(0, Math.max(0, max - notice.length)) + notice;
}

export function hasCardTruncationNotice(val: string): boolean {
  return Boolean(val) && TRUNCATION_NOTICE_REGEX.test(val);
}

export function stripCardTruncationNotice(val: string): string {
  if (!val) return "";
  return val.replace(TRUNCATION_NOTICE_REGEX, "");
}

/**
 * Clamp a single AI history card to NovelcrafterHistoryCardSchema field limits.
 * Returns the original object reference when every field already fits.
 */
export function clampHistoryCardToLimits(card: NovelcrafterHistoryCard): NovelcrafterHistoryCard {
  const id = truncateText(card.id, 100);
  const content = truncateTextWithNotice(card.content, FIELD_MAX_LENGTHS.historyCardContent);
  const hasThinking = typeof card.thinking === "string";
  const clampedThinking = hasThinking
    ? truncateText(card.thinking, FIELD_MAX_LENGTHS.historyCardThinking) || undefined
    : card.thinking;
  const subLabel =
    typeof card.subLabel === "string" ? truncateText(card.subLabel, 200) : card.subLabel;
  const actionLabel =
    typeof card.actionLabel === "string" ? truncateText(card.actionLabel, 200) : card.actionLabel;
  const chapterId =
    typeof card.chapterId === "string" ? truncateText(card.chapterId, 100) : card.chapterId;
  const model = truncateText(card.model, 100);
  const routedModel =
    typeof card.routedModel === "string" ? truncateText(card.routedModel, 150) : card.routedModel;
  const gemName = typeof card.gemName === "string" ? truncateText(card.gemName, 200) : card.gemName;
  const personaName =
    typeof card.personaName === "string" ? truncateText(card.personaName, 200) : card.personaName;

  if (
    id === card.id &&
    content === card.content &&
    clampedThinking === card.thinking &&
    subLabel === card.subLabel &&
    actionLabel === card.actionLabel &&
    chapterId === card.chapterId &&
    model === card.model &&
    routedModel === card.routedModel &&
    gemName === card.gemName &&
    personaName === card.personaName
  ) {
    return card;
  }

  const next: NovelcrafterHistoryCard = {
    ...card,
    id,
    content,
    subLabel,
    actionLabel,
    chapterId,
    model,
    routedModel,
    gemName,
    personaName,
  };
  if (hasThinking) {
    if (clampedThinking !== undefined) {
      next.thinking = clampedThinking;
    } else {
      delete next.thinking;
    }
  }
  return next;
}

/**
 * Clamp only ephemeral AI arrays (historyCards, workshopMessages) prior to PUT serialization.
 * Never modifies or truncates user-authored chapters, storyBible, or plotMatrix.
 * Returns the original state reference when nothing needs clamping.
 */
export function clampEphemeralHistoryAndWorkshop(
  state: NovelcrafterStoryState
): NovelcrafterStoryState {
  let cardsChanged = false;
  const nextHistoryCards = state.historyCards.map((card) => {
    const clamped = clampHistoryCardToLimits(card);
    if (clamped !== card) cardsChanged = true;
    return clamped;
  });

  let workshopChanged = false;
  let nextWorkshopMessages = state.workshopMessages;
  if (state.workshopMessages) {
    nextWorkshopMessages = state.workshopMessages.map((msg) => {
      const id = truncateText(msg.id, 100);
      const content = truncateText(msg.content, MAX_WORKSHOP_MESSAGE_CHARS);
      const hasThinking = typeof msg.thinking === "string";
      const thinking = hasThinking
        ? truncateText(msg.thinking, MAX_WORKSHOP_THINKING_CHARS) || undefined
        : msg.thinking;
      const model = typeof msg.model === "string" ? truncateText(msg.model, 100) : msg.model;
      const routedModel =
        typeof msg.routedModel === "string" ? truncateText(msg.routedModel, 150) : msg.routedModel;

      if (
        id === msg.id &&
        content === msg.content &&
        thinking === msg.thinking &&
        model === msg.model &&
        routedModel === msg.routedModel
      ) {
        return msg;
      }
      workshopChanged = true;
      const nextMsg = { ...msg, id, content, model, routedModel };
      if (hasThinking) {
        if (thinking !== undefined) {
          nextMsg.thinking = thinking;
        } else {
          delete nextMsg.thinking;
        }
      }
      return nextMsg;
    });
  }

  if (!cardsChanged && !workshopChanged) {
    return state;
  }

  return {
    ...state,
    historyCards: cardsChanged ? nextHistoryCards : state.historyCards,
    ...(workshopChanged ? { workshopMessages: nextWorkshopMessages } : {}),
  };
}

export function normalizeFeedbackItems(raw: unknown): NovelcrafterFeedbackItem[] {
  if (!Array.isArray(raw)) return [];
  const items: NovelcrafterFeedbackItem[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < raw.length; i += 1) {
    const entry = raw[i];
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const comment = truncateText(obj.comment, FIELD_MAX_LENGTHS.feedbackComment).trim();
    if (!comment) continue;
    const rawId = truncateText(obj.id, 100, `fb-${i + 1}`).trim() || `fb-${i + 1}`;
    const id = claimUniqueId(rawId, seenIds, i);
    const category = truncateText(obj.category, 80, "Editorial").trim() || "Editorial";
    const status = obj.status === "resolved" ? "resolved" : "open";
    const rating = obj.rating === "up" || obj.rating === "down" ? obj.rating : undefined;
    const userReplyRaw = truncateText(obj.userReply, FIELD_MAX_LENGTHS.feedbackReply).trim();
    items.push({
      id,
      category,
      quote: truncateText(obj.quote, FIELD_MAX_LENGTHS.feedbackQuote),
      comment,
      suggestion: truncateText(obj.suggestion, FIELD_MAX_LENGTHS.feedbackSuggestion),
      status,
      ...(rating ? { rating } : {}),
      ...(userReplyRaw ? { userReply: userReplyRaw } : {}),
      createdAt:
        typeof obj.createdAt === "number" && Number.isFinite(obj.createdAt) && obj.createdAt >= 0
          ? Math.floor(obj.createdAt)
          : 0,
    });
  }
  if (items.length <= MAX_FEEDBACK_ITEMS_PER_CHAPTER) return items;
  const openItems = items.filter((item) => item.status === "open");
  const resolvedItems = items.filter((item) => item.status === "resolved");
  return [...openItems, ...resolvedItems].slice(0, MAX_FEEDBACK_ITEMS_PER_CHAPTER);
}

export function normalizeChapterSnapshots(
  raw: unknown,
  now = Date.now()
): NovelcrafterChapterSnapshot[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const snapshots: NovelcrafterChapterSnapshot[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < raw.length && snapshots.length < MAX_CHAPTER_SNAPSHOTS; i += 1) {
    const entry = raw[i];
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const rawId = truncateText(obj.id, 100, `snap-${i + 1}`).trim() || `snap-${i + 1}`;
    const id = claimUniqueId(rawId, seenIds, i);
    const labelRaw = truncateText(obj.label, FIELD_MAX_LENGTHS.snapshotLabel).trim();
    const content = truncateText(obj.content, FIELD_MAX_LENGTHS.chapterContent);
    const wordCount =
      typeof obj.wordCount === "number" && Number.isFinite(obj.wordCount) && obj.wordCount >= 0
        ? Math.floor(obj.wordCount)
        : 0;
    const createdAt =
      typeof obj.createdAt === "number" && Number.isFinite(obj.createdAt) && obj.createdAt >= 0
        ? Math.floor(obj.createdAt)
        : now;
    snapshots.push({
      id,
      ...(labelRaw ? { label: labelRaw } : {}),
      content,
      wordCount,
      createdAt,
    });
  }
  return snapshots.length > 0 ? snapshots : undefined;
}

export function coerceStoryStateToLimits(
  raw: unknown,
  defaultChapterTitle = "Chapter 1"
): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object") return null;
  const root = raw as Record<string, unknown>;
  const now = Date.now();
  const storyBible = normalizeStoryBible(root.storyBible);

  const rawChapters = Array.isArray(root.chapters) ? root.chapters : [];
  const chapters: Array<Record<string, unknown>> = [];
  const seenChapterIds = new Set<string>();
  for (let i = 0; i < rawChapters.length && chapters.length < MAX_CHAPTERS; i += 1) {
    const ch = rawChapters[i];
    if (!ch || typeof ch !== "object") continue;
    const c = ch as Record<string, unknown>;
    const fallbackTitle = `${defaultChapterTitle} ${i + 1}`;
    const rawId = truncateText(c.id, 100, `ch-${i + 1}`).trim() || `ch-${i + 1}`;
    const id = claimUniqueId(rawId, seenChapterIds, i);
    const title =
      truncateText(c.title, FIELD_MAX_LENGTHS.chapterTitle, fallbackTitle).trim() || fallbackTitle;
    const rawAct = typeof c.actTitle === "string" ? c.actTitle.trim() : "";
    const actTitle = rawAct ? truncateText(rawAct, FIELD_MAX_LENGTHS.chapterActTitle).trim() : "";
    const summary = truncateText(c.summary, FIELD_MAX_LENGTHS.chapterSummary);
    const snapshots = normalizeChapterSnapshots(c.snapshots, now);
    const chapterVersion =
      typeof c.version === "number" && Number.isFinite(c.version) && c.version >= 1
        ? Math.floor(c.version)
        : undefined;
    chapters.push({
      id,
      ...(chapterVersion !== undefined ? { version: chapterVersion } : {}),
      title,
      ...(actTitle ? { actTitle } : {}),
      scenes: truncateText(c.scenes, FIELD_MAX_LENGTHS.chapterScenes),
      extraInstructions: truncateText(
        c.extraInstructions,
        FIELD_MAX_LENGTHS.chapterExtraInstructions
      ),
      ...(typeof c.summary === "string" ? { summary } : {}),
      content: truncateText(c.content, FIELD_MAX_LENGTHS.chapterContent),
      feedbackItems: normalizeFeedbackItems(c.feedbackItems),
      ...(snapshots ? { snapshots } : {}),
      updatedAt:
        typeof c.updatedAt === "number" && Number.isFinite(c.updatedAt) && c.updatedAt >= 0
          ? Math.floor(c.updatedAt)
          : now,
    });
  }

  if (chapters.length === 0) {
    chapters.push({
      id: "ch-1",
      version: 1,
      title: defaultChapterTitle,
      scenes: "",
      extraInstructions: "",
      content: "",
      feedbackItems: [],
      updatedAt: now,
    });
  }

  const rawCards = Array.isArray(root.historyCards) ? root.historyCards : [];
  const historyCards: Array<Record<string, unknown>> = [];
  const seenCardIds = new Set<string>();
  for (let i = 0; i < rawCards.length && historyCards.length < MAX_HISTORY_CARDS; i += 1) {
    const card = rawCards[i];
    if (!card || typeof card !== "object") continue;
    const hc = card as Record<string, unknown>;
    if (
      typeof hc.feature !== "string" ||
      !(NOVELCRAFTER_HISTORY_CARD_FEATURE_SLOTS as readonly string[]).includes(hc.feature)
    ) {
      continue;
    }
    const feature = hc.feature as (typeof NOVELCRAFTER_HISTORY_CARD_FEATURE_SLOTS)[number];
    const subSlot =
      typeof hc.subSlot === "string" &&
      (NOVELCRAFTER_FEATURE_SLOTS as readonly string[]).includes(hc.subSlot)
        ? hc.subSlot
        : undefined;
    const bibleTarget =
      typeof hc.bibleTarget === "string" &&
      (NOVELCRAFTER_BIBLE_TARGETS as readonly string[]).includes(hc.bibleTarget)
        ? hc.bibleTarget
        : undefined;
    const finishReason =
      hc.finishReason === "stop" ||
      hc.finishReason === "length" ||
      hc.finishReason === "safety" ||
      hc.finishReason === "error" ||
      hc.finishReason === "aborted"
        ? hc.finishReason
        : undefined;
    const rawContent = typeof hc.content === "string" ? hc.content : "";
    const rawThinking =
      typeof hc.thinking === "string"
        ? truncateText(hc.thinking, FIELD_MAX_LENGTHS.historyCardThinking)
        : undefined;

    const rawCardId = truncateText(hc.id, 100, `card-${i + 1}`).trim() || `card-${i + 1}`;
    const cardId = claimUniqueId(rawCardId, seenCardIds, i);

    historyCards.push({
      id: cardId,
      feature,
      ...(subSlot ? { subSlot } : {}),
      ...(typeof hc.subLabel === "string" ? { subLabel: truncateText(hc.subLabel, 200) } : {}),
      ...(typeof hc.actionLabel === "string"
        ? { actionLabel: truncateText(hc.actionLabel, 200) }
        : {}),
      ...(bibleTarget ? { bibleTarget } : {}),
      ...(typeof hc.chapterId === "string" ? { chapterId: truncateText(hc.chapterId, 100) } : {}),
      content: truncateTextWithNotice(rawContent, FIELD_MAX_LENGTHS.historyCardContent),
      ...(rawThinking ? { thinking: rawThinking } : {}),
      model: truncateText(hc.model, 100, DEFAULT_MODEL).trim() || DEFAULT_MODEL,
      ...(typeof hc.routedModel === "string" && hc.routedModel.trim()
        ? { routedModel: truncateText(hc.routedModel, 150).trim() }
        : {}),
      ...(finishReason ? { finishReason } : {}),
      gemName: typeof hc.gemName === "string" ? truncateText(hc.gemName, 200) : null,
      personaName: typeof hc.personaName === "string" ? truncateText(hc.personaName, 200) : null,
      createdAt:
        typeof hc.createdAt === "number" && Number.isFinite(hc.createdAt) && hc.createdAt >= 0
          ? Math.floor(hc.createdAt)
          : now,
    });
  }

  const rawRouting =
    root.routing && typeof root.routing === "object"
      ? (root.routing as Record<string, unknown>)
      : {};
  const rawFp =
    rawRouting.featurePersonas && typeof rawRouting.featurePersonas === "object"
      ? (rawRouting.featurePersonas as Record<string, unknown>)
      : {};
  const normSlot = (val: unknown) => truncateText(val, 100, "inherit").trim() || "inherit";
  const rawFm =
    rawRouting.featureModels && typeof rawRouting.featureModels === "object"
      ? (rawRouting.featureModels as Record<string, unknown>)
      : null;

  const firstChapterId = String(chapters[0].id);
  const requestedActiveId = truncateText(root.activeChapterId, 100, firstChapterId).trim();
  const activeChapterId = chapters.some((c) => c.id === requestedActiveId)
    ? requestedActiveId
    : firstChapterId;

  const workshopMessages = Array.isArray(root.workshopMessages)
    ? normalizeWorkshopChatMessages(root.workshopMessages, now)
    : undefined;
  const plotMatrix =
    root.plotMatrix && typeof root.plotMatrix === "object"
      ? normalizePlotMatrixData(root.plotMatrix)
      : undefined;

  return {
    version:
      typeof root.version === "number" && Number.isFinite(root.version) && root.version >= 1
        ? Math.floor(root.version)
        : 1,
    selectedModel: truncateText(root.selectedModel, 100, DEFAULT_MODEL).trim() || DEFAULT_MODEL,
    isStoryBibleOpen: typeof root.isStoryBibleOpen === "boolean" ? root.isStoryBibleOpen : true,
    activeChapterId,
    storyBible,
    chapters,
    routing: {
      masterGemId:
        typeof rawRouting.masterGemId === "string" && rawRouting.masterGemId.trim()
          ? truncateText(rawRouting.masterGemId, 100).trim()
          : null,
      masterPersonaId:
        typeof rawRouting.masterPersonaId === "string" && rawRouting.masterPersonaId.trim()
          ? truncateText(rawRouting.masterPersonaId, 100).trim()
          : null,
      featurePersonas: {
        bible: normSlot(rawFp.bible),
        write: normSlot(rawFp.write),
        rewrite: normSlot(rawFp.rewrite),
        feedback: normSlot(rawFp.feedback),
        expand: normSlot(rawFp.expand),
        brainstorm: normSlot(rawFp.brainstorm),
      },
      ...(rawFm
        ? {
            featureModels: {
              bible: normSlot(rawFm.bible),
              write: normSlot(rawFm.write),
              rewrite: normSlot(rawFm.rewrite),
              feedback: normSlot(rawFm.feedback),
              expand: normSlot(rawFm.expand),
              brainstorm: normSlot(rawFm.brainstorm),
            },
          }
        : {}),
    },
    historyCards,
    ...(workshopMessages && workshopMessages.length > 0 ? { workshopMessages } : {}),
    ...(plotMatrix && Object.keys(plotMatrix.cells).length > 0 ? { plotMatrix } : {}),
    updatedAt:
      typeof root.updatedAt === "number" && Number.isFinite(root.updatedAt) && root.updatedAt >= 0
        ? Math.floor(root.updatedAt)
        : now,
  };
}
