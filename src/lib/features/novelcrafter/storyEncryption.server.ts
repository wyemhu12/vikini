// /lib/features/novelcrafter/storyEncryption.server.ts
// Fail-closed AES-256-GCM per-field encryption, SHA-256 chapter digests, conflict errors, and 5-table mappers.

import crypto from "crypto";
import { AppError } from "@/lib/utils/errors";
import {
  computeUnifiedStoryContentChars,
  decryptCodexJsonField,
  decryptCodexRows,
  encryptCodexJsonField,
  encryptCodexRowsForRpc,
  type NormalizedCodexEntryRow,
} from "./codexEncryption.server";
import { sanitizeStoryState } from "./promptBuilder";
import {
  MAX_CHAPTER_SNAPSHOTS,
  STALE_CHAPTER_STATE_MESSAGE,
  STALE_STORY_STATE_MESSAGE,
  type NovelcrafterChapter,
  type NovelcrafterChapterSnapshot,
  type NovelcrafterHistoryCard,
  type NovelcrafterRoutingConfig,
  type NovelcrafterStoryState,
  type PlotMatrixData,
  type StoryBible,
  type WorkshopChatMessage,
} from "./types";

export type NormalizedCodexRow = NormalizedCodexEntryRow;
export { computeUnifiedStoryContentChars as computeTotalStoryContentChars };

export class StaleStoryConflictError extends AppError {
  readonly serverState: NovelcrafterStoryState;
  constructor(serverState: NovelcrafterStoryState, message = STALE_STORY_STATE_MESSAGE) {
    super(message, 409, "STALE_STORY_STATE");
    this.serverState = serverState;
  }
}

export class StaleChapterConflictError extends AppError {
  readonly serverChapter: NovelcrafterChapter;
  readonly serverStoryVersion: number;
  constructor(
    serverChapter: NovelcrafterChapter,
    serverStoryVersion: number,
    message = STALE_CHAPTER_STATE_MESSAGE
  ) {
    super(message, 409, "STALE_CHAPTER_STATE");
    this.serverChapter = serverChapter;
    this.serverStoryVersion = serverStoryVersion;
  }
}

export interface NormalizedStoryRow {
  conversation_id: string;
  user_id: string;
  selected_model: string;
  active_chapter_id: string;
  is_story_bible_open: boolean;
  routing: NovelcrafterRoutingConfig;
  story_bible_encrypted: string;
  workshop_chat_encrypted?: string | null;
  plot_matrix_encrypted?: string | null;
  version: number;
  content_chars: number;
  migrated_from_messages: boolean;
  client_updated_at_ms: number;
}

export interface NormalizedChapterRow {
  id?: string;
  conversation_id?: string;
  client_chapter_id: string;
  sort_order: number;
  title_encrypted: string;
  act_title_encrypted: string | null;
  scenes_encrypted: string;
  extra_instructions_encrypted: string;
  summary_encrypted: string | null;
  content_encrypted: string;
  feedback_items_encrypted: string;
  content_digest: string;
  version?: number;
  expected_version?: number;
  content_chars: number;
  client_updated_at_ms: number;
}

export interface NormalizedSnapshotRow {
  client_chapter_id: string;
  client_snapshot_id: string;
  sort_order: number;
  label_encrypted: string | null;
  content_encrypted: string;
  word_count: number;
  client_created_at_ms: number;
}

export interface NormalizedHistoryCardRow {
  client_card_id: string;
  sort_order: number;
  feature: string;
  sub_slot: string | null;
  sub_label: string | null;
  action_label: string | null;
  bible_target: string | null;
  client_chapter_id: string | null;
  content_encrypted: string;
  thinking_encrypted: string | null;
  model: string;
  routed_model: string | null;
  finish_reason: string | null;
  gem_name: string | null;
  persona_name: string | null;
  client_created_at_ms: number;
}

export interface NormalizedStoryDbBundle {
  story: NormalizedStoryRow;
  chapters: NormalizedChapterRow[];
  codexEntries: NormalizedCodexRow[];
  snapshots: NormalizedSnapshotRow[];
  historyCards: NormalizedHistoryCardRow[];
}

export function encryptJsonField(value: unknown, fieldName: string): string {
  return encryptCodexJsonField(value, fieldName);
}

export function decryptRequiredJsonField<T>(ciphertext: unknown, fieldName: string): T {
  return decryptCodexJsonField<T>(ciphertext, fieldName);
}

export function decryptOptionalJsonField<T>(ciphertext: unknown, fieldName: string): T | undefined {
  return ciphertext === null || ciphertext === undefined
    ? undefined
    : decryptRequiredJsonField<T>(ciphertext, fieldName);
}

export function computeChapterContentChars(ch: NovelcrafterChapter): number {
  return (
    ch.title.length +
    ch.scenes.length +
    ch.content.length +
    (ch.summary?.length ?? 0) +
    (ch.extraInstructions?.length ?? 0)
  );
}

export function computeChapterContentDigest(ch: NovelcrafterChapter): string {
  const canonical = JSON.stringify({
    title: ch.title,
    actTitle: ch.actTitle ?? null,
    scenes: ch.scenes,
    extraInstructions: ch.extraInstructions,
    summary: ch.summary ?? null,
    content: ch.content,
    feedbackItems: ch.feedbackItems,
    snapshots: ch.snapshots ?? [],
  });
  return crypto.createHash("sha256").update(canonical, "utf8").digest("hex");
}

function buildTextOnlyStoryBible(bible: StoryBible): Record<string, unknown> {
  const {
    characterCards: _c,
    worldElements: _w,
    outlineItems: _o,
    codexEntries: _ce,
    ...textAndFlags
  } = bible;
  return textAndFlags;
}

export function encryptChapterPayloadForRpc(
  ch: NovelcrafterChapter,
  sortOrder = 0
): NormalizedChapterRow {
  return {
    client_chapter_id: ch.id,
    sort_order: sortOrder,
    title_encrypted: encryptJsonField(ch.title, "chapter.title"),
    act_title_encrypted:
      ch.actTitle !== undefined ? encryptJsonField(ch.actTitle, "chapter.actTitle") : null,
    scenes_encrypted: encryptJsonField(ch.scenes, "chapter.scenes"),
    extra_instructions_encrypted: encryptJsonField(
      ch.extraInstructions,
      "chapter.extraInstructions"
    ),
    summary_encrypted:
      ch.summary !== undefined ? encryptJsonField(ch.summary, "chapter.summary") : null,
    content_encrypted: encryptJsonField(ch.content, "chapter.content"),
    feedback_items_encrypted: encryptJsonField(ch.feedbackItems, "chapter.feedbackItems"),
    content_digest: computeChapterContentDigest(ch),
    expected_version: ch.version ?? 1,
    content_chars: computeChapterContentChars(ch),
    client_updated_at_ms: ch.updatedAt,
  };
}

export function encryptChapterSnapshotsForRpc(
  chapterId: string,
  snapshots: readonly NovelcrafterChapterSnapshot[] | undefined
): NormalizedSnapshotRow[] {
  if (!snapshots || snapshots.length === 0) return [];
  return snapshots.slice(0, MAX_CHAPTER_SNAPSHOTS).map((snap, idx) => ({
    client_chapter_id: chapterId,
    client_snapshot_id: snap.id,
    sort_order: idx,
    label_encrypted:
      snap.label !== undefined ? encryptJsonField(snap.label, "snapshot.label") : null,
    content_encrypted: encryptJsonField(snap.content, "snapshot.content"),
    word_count: snap.wordCount,
    client_created_at_ms: snap.createdAt,
  }));
}

export function encryptStoryStateForAtomicRpc(
  userId: string,
  conversationId: string,
  state: NovelcrafterStoryState,
  options?: { migratedFromMessages?: boolean }
) {
  const codexRows = encryptCodexRowsForRpc(state.storyBible);
  const snapshotRows = state.chapters.flatMap((ch) =>
    encryptChapterSnapshotsForRpc(ch.id, ch.snapshots)
  );
  const historyRows: NormalizedHistoryCardRow[] = state.historyCards.map((card, idx) => ({
    client_card_id: card.id,
    sort_order: idx,
    feature: card.feature,
    sub_slot: card.subSlot ?? null,
    sub_label: card.subLabel ?? null,
    action_label: card.actionLabel ?? null,
    bible_target: card.bibleTarget ?? null,
    client_chapter_id: card.chapterId ?? null,
    content_encrypted: encryptJsonField(card.content, "history.content"),
    thinking_encrypted:
      card.thinking !== undefined ? encryptJsonField(card.thinking, "history.thinking") : null,
    model: card.model,
    routed_model: card.routedModel ?? null,
    finish_reason: card.finishReason ?? null,
    gem_name: card.gemName ?? null,
    persona_name: card.personaName ?? null,
    client_created_at_ms: card.createdAt,
  }));

  const hasWorkshop = (state.workshopMessages?.length ?? 0) > 0;
  const hasPlotMatrix = Object.keys(state.plotMatrix?.cells ?? {}).length > 0;

  return {
    storyRow: {
      conversation_id: conversationId,
      user_id: userId,
      selected_model: state.selectedModel,
      active_chapter_id: state.activeChapterId,
      is_story_bible_open: state.isStoryBibleOpen,
      routing: state.routing,
      story_bible_encrypted: encryptJsonField(
        buildTextOnlyStoryBible(state.storyBible),
        "story.storyBible"
      ),
      workshop_chat_encrypted: hasWorkshop
        ? encryptJsonField(state.workshopMessages, "story.workshopChat")
        : null,
      plot_matrix_encrypted: hasPlotMatrix
        ? encryptJsonField(state.plotMatrix, "story.plotMatrix")
        : null,
      version: state.version,
      content_chars: computeUnifiedStoryContentChars(state),
      migrated_from_messages: Boolean(options?.migratedFromMessages),
      client_updated_at_ms: state.updatedAt,
    },
    chapterRows: state.chapters.map((ch, idx) => encryptChapterPayloadForRpc(ch, idx)),
    codexRows,
    snapshotRows,
    historyRows,
  };
}

export function decryptChapterRow(
  row: NormalizedChapterRow,
  snapshotRows: readonly NormalizedSnapshotRow[]
): NovelcrafterChapter {
  const snapshots = [...snapshotRows]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map<NovelcrafterChapterSnapshot>((snap) => {
      const label = decryptOptionalJsonField<string>(snap.label_encrypted, "snapshot.label");
      return {
        id: snap.client_snapshot_id,
        ...(label !== undefined ? { label } : {}),
        content: decryptRequiredJsonField<string>(snap.content_encrypted, "snapshot.content"),
        wordCount: snap.word_count,
        createdAt: snap.client_created_at_ms,
      };
    });

  const actTitle = decryptOptionalJsonField<string>(row.act_title_encrypted, "chapter.actTitle");
  const summary = decryptOptionalJsonField<string>(row.summary_encrypted, "chapter.summary");

  return {
    id: row.client_chapter_id,
    version: typeof row.version === "number" && row.version >= 1 ? row.version : 1,
    title: decryptRequiredJsonField<string>(row.title_encrypted, "chapter.title"),
    ...(actTitle !== undefined ? { actTitle } : {}),
    scenes: decryptRequiredJsonField<string>(row.scenes_encrypted, "chapter.scenes"),
    extraInstructions: decryptRequiredJsonField<string>(
      row.extra_instructions_encrypted,
      "chapter.extraInstructions"
    ),
    ...(summary !== undefined ? { summary } : {}),
    content: decryptRequiredJsonField<string>(row.content_encrypted, "chapter.content"),
    feedbackItems: decryptRequiredJsonField(row.feedback_items_encrypted, "chapter.feedbackItems"),
    ...(snapshots.length > 0 ? { snapshots } : {}),
    updatedAt: row.client_updated_at_ms,
  };
}

export function decryptNormalizedBundleToStoryState(
  bundle: NormalizedStoryDbBundle,
  defaultChapterTitle = "Chapter 1"
): NovelcrafterStoryState {
  const baseBible = decryptRequiredJsonField<Record<string, unknown>>(
    bundle.story.story_bible_encrypted,
    "story.storyBible"
  );
  const { codexEntries, outlineItems } = decryptCodexRows(bundle.codexEntries);

  const snapsByChapterId = new Map<string, NormalizedSnapshotRow[]>();
  for (const snap of bundle.snapshots) {
    const arr = snapsByChapterId.get(snap.client_chapter_id) ?? [];
    arr.push(snap);
    snapsByChapterId.set(snap.client_chapter_id, arr);
  }

  const chapters = [...bundle.chapters]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((ch) => decryptChapterRow(ch, snapsByChapterId.get(ch.client_chapter_id) ?? []));

  const historyCards: NovelcrafterHistoryCard[] = [...bundle.historyCards]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((hc) => {
      const thinking = decryptOptionalJsonField<string>(hc.thinking_encrypted, "history.thinking");
      return {
        id: hc.client_card_id,
        feature: hc.feature as NovelcrafterHistoryCard["feature"],
        ...(hc.sub_slot ? { subSlot: hc.sub_slot as NovelcrafterHistoryCard["subSlot"] } : {}),
        ...(hc.sub_label !== null ? { subLabel: hc.sub_label } : {}),
        ...(hc.action_label !== null ? { actionLabel: hc.action_label } : {}),
        ...(hc.bible_target
          ? { bibleTarget: hc.bible_target as NovelcrafterHistoryCard["bibleTarget"] }
          : {}),
        ...(hc.client_chapter_id !== null ? { chapterId: hc.client_chapter_id } : {}),
        content: decryptRequiredJsonField<string>(hc.content_encrypted, "history.content"),
        ...(thinking !== undefined ? { thinking } : {}),
        model: hc.model,
        ...(hc.routed_model !== null ? { routedModel: hc.routed_model } : {}),
        ...(hc.finish_reason
          ? { finishReason: hc.finish_reason as NovelcrafterHistoryCard["finishReason"] }
          : {}),
        gemName: hc.gem_name,
        personaName: hc.persona_name,
        createdAt: hc.client_created_at_ms,
      };
    });

  const workshopMessages = decryptOptionalJsonField<WorkshopChatMessage[]>(
    bundle.story.workshop_chat_encrypted,
    "story.workshopChat"
  );
  const plotMatrix = decryptOptionalJsonField<PlotMatrixData>(
    bundle.story.plot_matrix_encrypted,
    "story.plotMatrix"
  );

  return sanitizeStoryState(
    {
      version: bundle.story.version,
      selectedModel: bundle.story.selected_model,
      isStoryBibleOpen: bundle.story.is_story_bible_open,
      activeChapterId: bundle.story.active_chapter_id,
      storyBible: {
        ...baseBible,
        characterCards: [],
        worldElements: [],
        codexEntries,
        outlineItems,
      },
      chapters,
      routing: bundle.story.routing,
      historyCards,
      ...(workshopMessages ? { workshopMessages } : {}),
      ...(plotMatrix ? { plotMatrix } : {}),
      updatedAt: bundle.story.client_updated_at_ms,
    },
    defaultChapterTitle
  );
}
