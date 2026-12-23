// /lib/features/novelcrafter/storySchemas.test.ts
import { describe, expect, it } from "vitest";
import {
  MAX_CHAPTERS,
  MAX_CHAPTER_PROSE_CHARS,
  MAX_CHAPTER_SNAPSHOTS,
  MAX_CHARACTER_CARDS,
  MAX_CODEX_ALIAS_CHARS,
  MAX_FEEDBACK_ITEMS_PER_CHAPTER,
  MAX_HISTORY_CARDS,
  MAX_OUTLINE_ITEMS,
  MAX_STYLE_DNA_CHARS,
  MAX_STYLE_SAMPLE_CHARS,
  MAX_TARGET_CHAPTER_WORDS,
  MAX_WORLD_ELEMENTS,
  MIN_TARGET_CHAPTER_WORDS,
} from "./storyConstants";
import {
  NovelcrafterChapterSchema,
  NovelcrafterHistoryCardSchema,
  NovelcrafterRoutingConfigSchema,
  NovelcrafterStoryStateSchema,
  StoryBibleSchema,
  createDefaultStoryState,
  resolveEffectiveStoryFormat,
} from "./storySchemas";

describe("storySchemas (TC-W3-01)", () => {
  it("applies defaults and validates createDefaultStoryState() roundtrip", () => {
    const bible = StoryBibleSchema.parse({});
    expect(bible.styleMode).toBe("custom");
    expect(bible.pov).toBe("third_person_limited");
    expect(bible.tense).toBe("past");
    expect(bible.charactersVisibleToAI).toBe(true);
    expect(bible.worldbuildingVisibleToAI).toBe(true);

    const routing = NovelcrafterRoutingConfigSchema.parse({});
    expect(routing).toEqual({
      masterGemId: null,
      masterPersonaId: null,
      featurePersonas: {
        write: "inherit",
        rewrite: "inherit",
        expand: "inherit",
        brainstorm: "inherit",
        feedback: "inherit",
        bible: "inherit",
      },
    });

    const defaultState = createDefaultStoryState("Chương Mở Đầu");
    const parsed = NovelcrafterStoryStateSchema.parse(defaultState);
    expect(parsed.version).toBe(1);
    expect(parsed.chapters[0].id).toBe("ch-1");
    expect(parsed.chapters[0].title).toBe("Chương Mở Đầu");
    expect(parsed.storyBible.codexMigrated).toBe(true);

    const chapter = NovelcrafterChapterSchema.parse({
      id: "ch-10",
      title: "Chương 10",
      updatedAt: 0,
    });
    expect(chapter.content).toBe("");
    expect(chapter.feedbackItems).toEqual([]);
    expect(chapter.updatedAt).toBe(0);
  });

  it("rejects out-of-bounds arrays, invalid versions, oversized prose, negative timestamps, and invalid history slot", () => {
    const base = createDefaultStoryState();

    // Empty chapters or > MAX_CHAPTERS
    expect(NovelcrafterStoryStateSchema.safeParse({ ...base, chapters: [] }).success).toBe(false);
    const tooManyChapters = Array.from({ length: MAX_CHAPTERS + 1 }, (_, i) => ({
      ...base.chapters[0],
      id: `ch-${i + 1}`,
    }));
    expect(
      NovelcrafterStoryStateSchema.safeParse({ ...base, chapters: tooManyChapters }).success
    ).toBe(false);

    // History cards > MAX_HISTORY_CARDS and invalid feature="feedback"
    const tooManyCards = Array.from({ length: MAX_HISTORY_CARDS + 1 }, (_, i) => ({
      id: `c-${i}`,
      feature: "write",
      subLabel: "Draft",
      content: "text",
      model: "gemini-2.5-flash",
      createdAt: i,
    }));
    expect(
      NovelcrafterStoryStateSchema.safeParse({ ...base, historyCards: tooManyCards }).success
    ).toBe(false);
    expect(
      NovelcrafterHistoryCardSchema.safeParse({
        id: "c-bad",
        feature: "feedback",
        subLabel: "Bad",
        content: "x",
        model: "gemini-2.5-flash",
        createdAt: 0,
      }).success
    ).toBe(false);

    // StoryBible array caps & field limits
    expect(
      StoryBibleSchema.safeParse({
        characterCards: Array.from({ length: MAX_CHARACTER_CARDS + 1 }, (_, i) => ({
          id: `char-${i}`,
          name: `N${i}`,
        })),
      }).success
    ).toBe(false);
    expect(
      StoryBibleSchema.safeParse({
        worldElements: Array.from({ length: MAX_WORLD_ELEMENTS + 1 }, (_, i) => ({
          id: `w-${i}`,
          name: `W${i}`,
        })),
      }).success
    ).toBe(false);
    expect(
      StoryBibleSchema.safeParse({
        outlineItems: Array.from({ length: MAX_OUTLINE_ITEMS + 1 }, (_, i) => ({
          id: `o-${i}`,
          title: `O${i}`,
        })),
      }).success
    ).toBe(false);
    expect(StoryBibleSchema.safeParse({ braindump: "x".repeat(50_001) }).success).toBe(false);
    expect(
      StoryBibleSchema.safeParse({
        characterCards: [
          {
            id: "c-alias",
            name: "Minh",
            aliases: ["A".repeat(MAX_CODEX_ALIAS_CHARS + 1)],
          },
        ],
      }).success
    ).toBe(false);

    // Chapter limits: feedbackItems, snapshots, version, title, content, updatedAt
    expect(
      NovelcrafterChapterSchema.safeParse({
        id: "ch-1",
        title: "Ch",
        feedbackItems: Array.from({ length: MAX_FEEDBACK_ITEMS_PER_CHAPTER + 1 }, (_, i) => ({
          id: `f-${i}`,
          category: "pacing",
          comment: "c",
        })),
      }).success
    ).toBe(false);
    expect(MAX_CHAPTER_SNAPSHOTS).toBe(15);
    expect(
      NovelcrafterChapterSchema.safeParse({
        id: "ch-1",
        title: "Ch",
        updatedAt: 0,
        snapshots: Array.from({ length: 15 }, (_, i) => ({
          id: `s-${i}`,
          content: "prose",
          wordCount: 1,
          createdAt: i,
        })),
      }).success
    ).toBe(true);
    expect(
      NovelcrafterChapterSchema.safeParse({
        id: "ch-1",
        title: "Ch",
        snapshots: Array.from({ length: MAX_CHAPTER_SNAPSHOTS + 1 }, (_, i) => ({
          id: `s-${i}`,
          content: "prose",
          wordCount: 1,
          createdAt: i,
        })),
      }).success
    ).toBe(false);
    expect(
      NovelcrafterChapterSchema.safeParse({ id: "ch-1", title: "Ch", version: 0 }).success
    ).toBe(false);
    expect(
      NovelcrafterChapterSchema.safeParse({ id: "ch-1", title: "Ch", version: -1 }).success
    ).toBe(false);
    expect(
      NovelcrafterChapterSchema.safeParse({ id: "ch-1", title: "Ch", version: 1.5 }).success
    ).toBe(false);
    expect(NovelcrafterChapterSchema.safeParse({ id: "ch-1", title: "" }).success).toBe(false);
    expect(
      NovelcrafterChapterSchema.safeParse({ id: "ch-1", title: "T".repeat(201) }).success
    ).toBe(false);
    expect(
      NovelcrafterChapterSchema.safeParse({
        id: "ch-1",
        title: "Ch",
        content: "C".repeat(MAX_CHAPTER_PROSE_CHARS + 1),
      }).success
    ).toBe(false);
    expect(
      NovelcrafterChapterSchema.safeParse({ id: "ch-1", title: "Ch", updatedAt: -1 }).success
    ).toBe(false);
  });

  it("validates Phase 6 short-story format and Style Studio optional fields + resolveEffectiveStoryFormat", () => {
    const valid = StoryBibleSchema.parse({
      storyFormat: "one_shot",
      targetChapterWords: 3500,
      stylePresetId: "noir_thriller",
      styleSample: "Mưa rơi trên kính.",
      styleDna: "Nhịp câu ngắn, lạnh.",
      antiAiSlop: true,
    });
    expect(valid.storyFormat).toBe("one_shot");
    expect(valid.targetChapterWords).toBe(3500);
    expect(valid.stylePresetId).toBe("noir_thriller");
    expect(valid.styleSample).toBe("Mưa rơi trên kính.");
    expect(valid.styleDna).toBe("Nhịp câu ngắn, lạnh.");
    expect(valid.antiAiSlop).toBe(true);

    expect(
      StoryBibleSchema.safeParse({ targetChapterWords: MIN_TARGET_CHAPTER_WORDS - 1 }).success
    ).toBe(false);
    expect(
      StoryBibleSchema.safeParse({ targetChapterWords: MAX_TARGET_CHAPTER_WORDS + 1 }).success
    ).toBe(false);
    expect(
      StoryBibleSchema.safeParse({ styleSample: "x".repeat(MAX_STYLE_SAMPLE_CHARS + 1) }).success
    ).toBe(false);
    expect(
      StoryBibleSchema.safeParse({ styleDna: "x".repeat(MAX_STYLE_DNA_CHARS + 1) }).success
    ).toBe(false);
    expect(StoryBibleSchema.safeParse({ storyFormat: "epic_saga" }).success).toBe(false);

    expect(resolveEffectiveStoryFormat({ storyFormat: "one_shot" }, 1)).toBe("one_shot");
    expect(resolveEffectiveStoryFormat({ storyFormat: "novella" }, 3)).toBe("novella");
    expect(resolveEffectiveStoryFormat({}, 1)).toBe("short_series");
    expect(resolveEffectiveStoryFormat({}, 10)).toBe("short_series");
    expect(resolveEffectiveStoryFormat({}, 11)).toBe("novel");
  });
});
