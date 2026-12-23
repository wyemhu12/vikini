// /lib/features/novelcrafter/stateLimits.test.ts
import { describe, expect, it } from "vitest";
import {
  createDefaultStoryState,
  NovelcrafterHistoryCardSchema,
  NovelcrafterStoryStateSchema,
} from "./types";
import { normalizeBibleCodexAliases } from "./storyBibleLimits";
import { MAX_WORKSHOP_MESSAGE_CHARS, MAX_WORKSHOP_THINKING_CHARS } from "./codexSchemas";
import {
  CARD_TRUNCATION_NOTICE,
  clampEphemeralHistoryAndWorkshop,
  clampHistoryCardToLimits,
  coerceStoryStateToLimits,
  FIELD_MAX_LENGTHS,
  hasCardTruncationNotice,
  normalizeChapterSnapshots,
  normalizeFeedbackItems,
  stripCardTruncationNotice,
  truncateText,
  truncateTextWithNotice,
} from "./stateLimits";

describe("stateLimits", () => {
  it("TC-01: coerces oversized fields without wiping the entire story state", () => {
    const base = createDefaultStoryState("gemini-2.5-flash");
    const oversizedProse = "A".repeat(FIELD_MAX_LENGTHS.chapterContent + 5000);
    const oversizedCard = "B".repeat(FIELD_MAX_LENGTHS.historyCardContent + 1000);

    const raw = {
      ...base,
      storyBible: {
        ...base.storyBible,
        braindump: "C".repeat(FIELD_MAX_LENGTHS.braindump + 500),
      },
      chapters: [
        {
          ...base.chapters[0],
          title: "Valid Chapter 1",
          content: oversizedProse,
        },
      ],
      historyCards: [
        {
          id: "card-1",
          feature: "write",
          subLabel: "Auto Write",
          content: oversizedCard,
          model: "gemini-4-argon",
          gemName: null,
          personaName: null,
          createdAt: 1700000000000,
        },
      ],
    };

    const coercedRaw = coerceStoryStateToLimits(raw, "Chapter 1");
    expect(coercedRaw).not.toBeNull();
    const parsed = NovelcrafterStoryStateSchema.parse(coercedRaw);

    expect(parsed.chapters).toHaveLength(1);
    expect(parsed.chapters[0].title).toBe("Valid Chapter 1");
    expect(parsed.chapters[0].content.length).toBe(FIELD_MAX_LENGTHS.chapterContent);
    expect(parsed.storyBible.braindump.length).toBe(FIELD_MAX_LENGTHS.braindump);
    expect(parsed.historyCards).toHaveLength(1);
    expect(parsed.historyCards[0].content.length).toBeLessThanOrEqual(
      FIELD_MAX_LENGTHS.historyCardContent
    );
    expect(parsed.historyCards[0].content.endsWith(CARD_TRUNCATION_NOTICE)).toBe(true);
  });

  it("TC-P1-10: uses a language-neutral truncation marker and strips both neutral and legacy notices", () => {
    expect(CARD_TRUNCATION_NOTICE).toBe("\n\n[[TRUNCATED:150000]]");
    expect(CARD_TRUNCATION_NOTICE).not.toMatch(/[À-ỹ]/u);

    const sample = truncateTextWithNotice("Hello world ".repeat(5000), 200);
    expect(sample.endsWith(CARD_TRUNCATION_NOTICE)).toBe(true);
    expect(hasCardTruncationNotice(sample)).toBe(true);
    const stripped = stripCardTruncationNotice(sample);
    expect(stripped.includes(CARD_TRUNCATION_NOTICE.trim())).toBe(false);
    expect(stripped.startsWith("Hello world")).toBe(true);

    const legacySample =
      "Legacy text\n\n[⚠️ Đã cắt bớt do vượt giới hạn độ dài thẻ (150.000 ký tự)]";
    expect(hasCardTruncationNotice(legacySample)).toBe(true);
    expect(stripCardTruncationNotice(legacySample)).toBe("Legacy text");
  });

  it("truncates text and normalizes feedback items safely", () => {
    expect(truncateText("abcdef", 3)).toBe("abc");
    const items = normalizeFeedbackItems([
      {
        id: "fb-1",
        category: "pacing",
        quote: "Sample quote",
        comment: "Good pacing",
        suggestion: "Tighten scene",
        status: "open",
      },
      { invalid: true },
    ]);
    expect(items).toHaveLength(1);
    expect(items[0].id).toBe("fb-1");
  });

  it("TC-305: normalizes Codex aliases and Chapter Snapshots within strict schema limits", () => {
    const aliases = normalizeBibleCodexAliases(["  Tiểu Bạch ", "tiểu bạch", "", "X".repeat(120)]);
    expect(aliases).toEqual(["Tiểu Bạch", "X".repeat(FIELD_MAX_LENGTHS.codexAlias)]);
    expect(normalizeBibleCodexAliases([])).toBeUndefined();

    const rawSnaps = Array.from({ length: 18 }, (_, idx) => ({
      id: `snap-${idx}`,
      label: `Bản lưu ${idx}`,
      content: "Nội dung chương",
      wordCount: 3,
      createdAt: 1000 + idx,
    }));
    const snaps = normalizeChapterSnapshots(rawSnaps);
    expect(snaps).toHaveLength(15);
    expect(snaps?.[0].id).toBe("snap-0");

    expect(FIELD_MAX_LENGTHS.promptDirectiveOverride).toBe(4_000);
    expect(FIELD_MAX_LENGTHS.promptPresetName).toBe(80);
  });

  it("5E TC-01: preserves valid actTitle, truncates >120 chars, and drops whitespace/non-string actTitle", () => {
    const base = createDefaultStoryState("gemini-2.5-flash");
    const raw = {
      ...base,
      chapters: [
        { ...base.chapters[0], id: "c1", title: "Ch 1", actTitle: "  Hồi 1 · Rời bến  " },
        { ...base.chapters[0], id: "c2", title: "Ch 2", actTitle: "H".repeat(150) },
        { ...base.chapters[0], id: "c3", title: "Ch 3", actTitle: "   \n\t  " },
        { ...base.chapters[0], id: "c4", title: "Ch 4", actTitle: 42 },
      ],
    };

    const coercedRaw = coerceStoryStateToLimits(raw, "Chapter");
    const parsed = NovelcrafterStoryStateSchema.parse(coercedRaw);

    expect(parsed.chapters[0].actTitle).toBe("Hồi 1 · Rời bến");
    expect(parsed.chapters[1].actTitle).toBe("H".repeat(120));
    expect(parsed.chapters[2].actTitle).toBeUndefined();
    expect(parsed.chapters[3].actTitle).toBeUndefined();
  });

  it("normalizes optional chapter.version (preserving valid >=1, dropping invalid/non-positive)", () => {
    const base = createDefaultStoryState("Chapter");
    const raw = {
      ...base,
      chapters: [
        { ...base.chapters[0], id: "c1", version: 3 },
        { ...base.chapters[0], id: "c2", version: 0 },
        { ...base.chapters[0], id: "c3", version: "bad" },
      ],
    };

    const coerced = coerceStoryStateToLimits(raw, "Chapter");
    const parsed = NovelcrafterStoryStateSchema.parse(coerced);
    expect(parsed.chapters[0].version).toBe(3);
    expect(parsed.chapters[1].version).toBeUndefined();
    expect(parsed.chapters[2].version).toBeUndefined();
  });

  it("Phase 4: preserves and clamps workshopMessages and plotMatrix cells safely", () => {
    const base = createDefaultStoryState("Chapter 1");
    const raw = {
      ...base,
      workshopMessages: [
        { id: "w1", role: "user", content: "Discuss antagonist motive", createdAt: 100 },
        { id: "w2", role: "bad", content: "skip", createdAt: 101 },
      ],
      plotMatrix: {
        cells: {
          "ch-1::c-1": { tagged: true, isPov: true, note: "  Opening POV  " },
          invalid: { tagged: true },
        },
      },
    };
    const coerced = coerceStoryStateToLimits(raw, "Chapter 1");
    const parsed = NovelcrafterStoryStateSchema.parse(coerced);
    expect(parsed.workshopMessages).toHaveLength(1);
    expect(parsed.workshopMessages?.[0].id).toBe("w1");
    expect(parsed.plotMatrix?.cells["ch-1::c-1"]).toEqual({
      tagged: true,
      isPov: true,
      note: "Opening POV",
    });
  });

  it("TC-W2-08: deduplicates colliding IDs in chapters, snapshots, feedbackItems, and historyCards", () => {
    const snaps = normalizeChapterSnapshots([
      { id: "s", label: "S1", content: "A", wordCount: 1, createdAt: 1 },
      { id: "s", label: "S2", content: "B", wordCount: 1, createdAt: 2 },
      { id: "s-2", label: "S3", content: "C", wordCount: 1, createdAt: 3 },
    ]);
    expect(new Set(snaps?.map((s) => s.id)).size).toBe(3);

    const feedback = normalizeFeedbackItems([
      { id: "f", category: "pacing", quote: "q", comment: "c", suggestion: "s", status: "open" },
      { id: "f", category: "pacing", quote: "q", comment: "c2", suggestion: "s", status: "open" },
      { id: "f-2", category: "pacing", quote: "q", comment: "c3", suggestion: "s", status: "open" },
    ]);
    expect(new Set(feedback.map((f) => f.id)).size).toBe(3);

    const base = createDefaultStoryState("Chapter 1");
    const coerced = coerceStoryStateToLimits(
      {
        ...base,
        chapters: [
          { ...base.chapters[0], id: "ch", title: "1" },
          { ...base.chapters[0], id: "ch", title: "2" },
          { ...base.chapters[0], id: "ch-2", title: "3" },
        ],
        historyCards: [
          { id: "h", feature: "write", subLabel: "a", content: "x", model: "m", createdAt: 1 },
          { id: "h", feature: "write", subLabel: "b", content: "y", model: "m", createdAt: 2 },
          { id: "h-2", feature: "write", subLabel: "c", content: "z", model: "m", createdAt: 3 },
        ],
      },
      "Chapter 1"
    );
    const parsed = NovelcrafterStoryStateSchema.parse(coerced);
    expect(new Set(parsed.chapters.map((c) => c.id)).size).toBe(3);
    expect(new Set(parsed.historyCards.map((h) => h.id)).size).toBe(3);
  });

  it("clampHistoryCardToLimits and clampEphemeralHistoryAndWorkshop clamp oversized thinking/content without mutating user chapters or clean states", () => {
    const cleanState = createDefaultStoryState("Chapter 1");
    cleanState.chapters[0].content = "Author prose stays intact.";
    expect(clampEphemeralHistoryAndWorkshop(cleanState)).toBe(cleanState);

    const oversizedCard = {
      id: "card-long",
      feature: "rewrite" as const,
      content: "C".repeat(160_000),
      thinking: "T".repeat(120_000),
      subLabel: "S".repeat(250),
      actionLabel: "A".repeat(250),
      model: "deepseek-v4.1-flash-uncensored",
      routedModel: "R".repeat(180),
      gemName: "G".repeat(250),
      personaName: "P".repeat(250),
      createdAt: 1700000000000,
    };
    const clampedCard = clampHistoryCardToLimits(oversizedCard);
    expect(clampedCard.thinking?.length).toBe(FIELD_MAX_LENGTHS.historyCardThinking);
    expect(clampedCard.content.length).toBe(FIELD_MAX_LENGTHS.historyCardContent);
    expect(clampedCard.content.endsWith(CARD_TRUNCATION_NOTICE)).toBe(true);
    expect(clampedCard.subLabel?.length).toBe(200);
    expect(clampedCard.routedModel?.length).toBe(150);
    expect(NovelcrafterHistoryCardSchema.safeParse(clampedCard).success).toBe(true);
    expect(clampHistoryCardToLimits(clampedCard)).toBe(clampedCard);

    const dirtyState = {
      ...cleanState,
      historyCards: [oversizedCard],
      workshopMessages: [
        {
          id: "w-1",
          role: "assistant" as const,
          content: "W".repeat(MAX_WORKSHOP_MESSAGE_CHARS + 500),
          thinking: "X".repeat(MAX_WORKSHOP_THINKING_CHARS + 500),
          createdAt: 1700000000000,
        },
      ],
    };
    const healed = clampEphemeralHistoryAndWorkshop(dirtyState);
    expect(healed.chapters).toBe(dirtyState.chapters);
    expect(healed.storyBible).toBe(dirtyState.storyBible);
    expect(healed.historyCards[0].thinking?.length).toBe(100_000);
    expect(healed.workshopMessages?.[0].content.length).toBe(MAX_WORKSHOP_MESSAGE_CHARS);
    expect(healed.workshopMessages?.[0].thinking?.length).toBe(MAX_WORKSHOP_THINKING_CHARS);
    expect(NovelcrafterStoryStateSchema.safeParse(healed).success).toBe(true);
  });
});
