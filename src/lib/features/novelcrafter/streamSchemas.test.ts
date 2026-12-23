// /lib/features/novelcrafter/streamSchemas.test.ts
import { describe, expect, it } from "vitest";
import {
  createDefaultStoryState,
  NovelcrafterChapterSchema,
  NovelcrafterPatchChapterRequestSchema,
  NovelcrafterStreamRequestSchema,
} from "./types";

const VALID_UUID = "11111111-1111-4111-8111-111111111111";

describe("streamSchemas & storySchemas (A1)", () => {
  it("supports optional positive chapter version on NovelcrafterChapterSchema & createDefaultStoryState", () => {
    const def = createDefaultStoryState("Chương 1");
    expect(def.chapters[0].version).toBe(1);

    const parsedWithoutVersion = NovelcrafterChapterSchema.parse({
      id: "ch-1",
      title: "Chương 1",
      updatedAt: 1000,
    });
    expect(parsedWithoutVersion.version).toBeUndefined();

    expect(() =>
      NovelcrafterChapterSchema.parse({
        id: "ch-1",
        version: 0,
        title: "Chương 1",
        updatedAt: 1000,
      })
    ).toThrow();
  });

  it("validates NovelcrafterPatchChapterRequestSchema including nullable actTitle/summary and empty patch rejection", () => {
    const valid = NovelcrafterPatchChapterRequestSchema.parse({
      conversationId: VALID_UUID,
      expectedVersion: 2,
      patch: {
        actTitle: null,
        summary: null,
        content: "Nội dung chương mới",
      },
    });
    expect(valid.patch.actTitle).toBeNull();
    expect(valid.patch.summary).toBeNull();
    expect(valid.allowDestructive).toBe(false);

    expect(() =>
      NovelcrafterPatchChapterRequestSchema.parse({
        conversationId: VALID_UUID,
        expectedVersion: 1,
        patch: {},
      })
    ).toThrow(/At least one chapter patch field/);

    expect(() =>
      NovelcrafterPatchChapterRequestSchema.parse({
        conversationId: VALID_UUID,
        expectedVersion: 0,
        patch: { title: "Ok" },
      })
    ).toThrow();
  });

  it("accepts enlarged previousChapterProseTail (12_000) & previousChapterSummaries (36_000)", () => {
    const state = createDefaultStoryState("Chương 1");
    const parsed = NovelcrafterStreamRequestSchema.parse({
      conversationId: VALID_UUID,
      model: "gemini-2.5-flash",
      feature: "write",
      routing: state.routing,
      storyBible: state.storyBible,
      previousChapterProseTail: "A".repeat(12_000),
      previousChapterSummaries: "B".repeat(36_000),
    });

    expect(parsed.previousChapterProseTail).toHaveLength(12_000);
    expect(parsed.previousChapterSummaries).toHaveLength(36_000);
  });

  it("validates cross_chapter feedback summaries (2..50 allowed with empty prose; rejects <2, >50, whitespace, duplicate IDs)", () => {
    const state = createDefaultStoryState("Chương 1");
    const makeSummary = (idx: number, overrides: Record<string, unknown> = {}) => ({
      chapterId: `ch-${idx}`,
      chapterIndex: idx,
      title: `Chương ${idx}`,
      summary: `Tóm tắt chương ${idx}`,
      ...overrides,
    });

    const validTwo = NovelcrafterStreamRequestSchema.safeParse({
      conversationId: VALID_UUID,
      model: "gemini-2.5-flash",
      feature: "feedback",
      feedbackMode: "cross_chapter",
      routing: state.routing,
      storyBible: state.storyBible,
      chapterProse: "",
      crossChapterSummaries: [makeSummary(1), makeSummary(2)],
    });
    expect(validTwo.success).toBe(true);

    const validFifty = NovelcrafterStreamRequestSchema.safeParse({
      conversationId: VALID_UUID,
      model: "gemini-2.5-flash",
      feature: "feedback",
      feedbackMode: "cross_chapter",
      routing: state.routing,
      storyBible: state.storyBible,
      chapterProse: "",
      crossChapterSummaries: Array.from({ length: 50 }, (_, i) => makeSummary(i + 1)),
    });
    expect(validFifty.success).toBe(true);

    const invalidCases = [
      { crossChapterSummaries: [] },
      { crossChapterSummaries: [makeSummary(1)] },
      { crossChapterSummaries: Array.from({ length: 51 }, (_, i) => makeSummary(i + 1)) },
      { crossChapterSummaries: [makeSummary(1, { summary: "   " }), makeSummary(2)] },
      {
        crossChapterSummaries: [
          makeSummary(1, { chapterId: "dup" }),
          makeSummary(2, { chapterId: "dup" }),
        ],
      },
    ];
    for (const bad of invalidCases) {
      const res = NovelcrafterStreamRequestSchema.safeParse({
        conversationId: VALID_UUID,
        model: "gemini-2.5-flash",
        feature: "feedback",
        feedbackMode: "cross_chapter",
        routing: state.routing,
        storyBible: state.storyBible,
        chapterProse: "",
        ...bad,
      });
      expect(res.success).toBe(false);
    }
  });

  it("validates writtenChapters (accepts valid items; rejects empty text and duplicate chapterIds)", () => {
    const state = createDefaultStoryState("Chương 1");
    const valid = NovelcrafterStreamRequestSchema.safeParse({
      conversationId: VALID_UUID,
      model: "gemini-2.5-flash",
      feature: "bible",
      bibleTarget: "synopsis",
      actionMode: "rewrite",
      routing: state.routing,
      storyBible: state.storyBible,
      writtenChapters: [
        {
          chapterId: "ch-1",
          chapterIndex: 1,
          title: "Chapter 1",
          source: "prose",
          text: "Opening prose.",
        },
        {
          chapterId: "ch-2",
          chapterIndex: 2,
          title: "Chapter 2",
          actTitle: "Act I",
          source: "summary",
          text: "Summary text.",
        },
      ],
    });
    expect(valid.success).toBe(true);

    const emptyText = NovelcrafterStreamRequestSchema.safeParse({
      conversationId: VALID_UUID,
      model: "gemini-2.5-flash",
      feature: "bible",
      bibleTarget: "synopsis",
      routing: state.routing,
      storyBible: state.storyBible,
      writtenChapters: [
        {
          chapterId: "ch-1",
          chapterIndex: 1,
          title: "Chapter 1",
          source: "prose",
          text: "   ",
        },
      ],
    });
    expect(emptyText.success).toBe(false);

    const dupIds = NovelcrafterStreamRequestSchema.safeParse({
      conversationId: VALID_UUID,
      model: "gemini-2.5-flash",
      feature: "bible",
      bibleTarget: "outline",
      routing: state.routing,
      storyBible: state.storyBible,
      writtenChapters: [
        {
          chapterId: "dup",
          chapterIndex: 1,
          title: "Chapter 1",
          source: "prose",
          text: "First",
        },
        {
          chapterId: "dup",
          chapterIndex: 2,
          title: "Chapter 2",
          source: "prose",
          text: "Second",
        },
      ],
    });
    expect(dupIds.success).toBe(false);
  });

  it("Phase 6: validates wizardTask payloads and enlarged previousChapterProseTail (30_000)", () => {
    const state = createDefaultStoryState("Chương 1");
    const longTail = NovelcrafterStreamRequestSchema.safeParse({
      conversationId: VALID_UUID,
      model: "gemini-4-neon",
      feature: "write",
      routing: state.routing,
      storyBible: state.storyBible,
      previousChapterProseTail: "A".repeat(30_000),
    });
    expect(longTail.success).toBe(true);

    const validDna = NovelcrafterStreamRequestSchema.safeParse({
      conversationId: VALID_UUID,
      model: "gemini-4-neon",
      feature: "bible",
      wizardTask: "style_dna",
      routing: state.routing,
      storyBible: { ...state.storyBible, styleSample: "B".repeat(60) },
    });
    expect(validDna.success).toBe(true);

    const shortDna = NovelcrafterStreamRequestSchema.safeParse({
      conversationId: VALID_UUID,
      model: "gemini-4-neon",
      feature: "bible",
      wizardTask: "style_dna",
      routing: state.routing,
      storyBible: { ...state.storyBible, styleSample: "Too short" },
    });
    expect(shortDna.success).toBe(false);

    const missingIdea = NovelcrafterStreamRequestSchema.safeParse({
      conversationId: VALID_UUID,
      model: "gemini-4-neon",
      feature: "bible",
      wizardTask: "interview",
      routing: state.routing,
      storyBible: state.storyBible,
    });
    expect(missingIdea.success).toBe(false);

    for (const wizardTask of ["interview", "blueprint"] as const) {
      const metadataOnly = NovelcrafterStreamRequestSchema.safeParse({
        conversationId: VALID_UUID,
        model: "gemini-4-neon",
        feature: "bible",
        wizardTask,
        routing: state.routing,
        storyBible: { ...state.storyBible, braindump: "" },
        customInstruction: "Target chapter count: 6",
      });
      expect(metadataOnly.success).toBe(false);
    }

    const validInterview = NovelcrafterStreamRequestSchema.safeParse({
      conversationId: VALID_UUID,
      model: "gemini-4-neon",
      feature: "bible",
      wizardTask: "interview",
      routing: state.routing,
      storyBible: { ...state.storyBible, braindump: "A short mystery idea" },
    });
    expect(validInterview.success).toBe(true);

    // Phase 7: next_choices & polish validation
    expect(
      NovelcrafterStreamRequestSchema.safeParse({
        conversationId: VALID_UUID,
        model: "gemini-4-neon",
        feature: "bible",
        wizardTask: "next_choices",
        routing: state.routing,
        storyBible: state.storyBible,
        chapterProse: "",
        chapterScenes: "",
      }).success
    ).toBe(false);

    expect(
      NovelcrafterStreamRequestSchema.safeParse({
        conversationId: VALID_UUID,
        model: "gemini-4-neon",
        feature: "bible",
        wizardTask: "next_choices",
        routing: state.routing,
        storyBible: state.storyBible,
        chapterProse: "Rain fell outside the window.",
      }).success
    ).toBe(true);

    expect(
      NovelcrafterStreamRequestSchema.safeParse({
        conversationId: VALID_UUID,
        model: "gemini-4-neon",
        feature: "bible",
        wizardTask: "polish",
        routing: state.routing,
        storyBible: state.storyBible,
        chapterProse: "",
      }).success
    ).toBe(false);

    expect(
      NovelcrafterStreamRequestSchema.safeParse({
        conversationId: VALID_UUID,
        model: "gemini-4-neon",
        feature: "bible",
        wizardTask: "polish",
        routing: state.routing,
        storyBible: state.storyBible,
        chapterProse: "Tim anh đập thình thịch.",
      }).success
    ).toBe(true);
  });
});
