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
});
