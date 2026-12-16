// /lib/features/novelcrafter/storySyncProtocol.test.ts
import { describe, expect, it } from "vitest";
import {
  extractConflictServerPayload,
  extractDestructiveSaveRejection,
  isStaleChapterStateErrorResponse,
  isStaleStoryStateErrorResponse,
  mergeSaveDirtyScopes,
} from "./storySyncProtocol";

describe("storySyncProtocol (C1)", () => {
  it("merges dirty scopes deterministically across chapter & full mutations", () => {
    expect(
      mergeSaveDirtyScopes(
        { kind: "chapter", chapterId: "ch-1" },
        { kind: "chapter", chapterId: "ch-1" }
      )
    ).toEqual({
      kind: "chapter",
      chapterId: "ch-1",
    });
    expect(
      mergeSaveDirtyScopes(
        { kind: "chapter", chapterId: "ch-1" },
        { kind: "chapter", chapterId: "ch-2" }
      )
    ).toEqual({
      kind: "full",
    });
    expect(mergeSaveDirtyScopes({ kind: "full" }, { kind: "chapter", chapterId: "ch-1" })).toEqual({
      kind: "full",
    });
    expect(mergeSaveDirtyScopes({ kind: "chapter", chapterId: "ch-1" }, { kind: "full" })).toEqual({
      kind: "full",
    });
  });

  it("extracts STALE_STORY_STATE, STALE_CHAPTER_STATE, DESTRUCTIVE_SAVE_REJECTED, and server conflict payloads", () => {
    expect(isStaleStoryStateErrorResponse(409, { error: { code: "STALE_STORY_STATE" } })).toBe(
      true
    );
    expect(isStaleChapterStateErrorResponse(409, { error: { code: "STALE_CHAPTER_STATE" } })).toBe(
      true
    );
    expect(isStaleChapterStateErrorResponse(200, { error: { code: "STALE_CHAPTER_STATE" } })).toBe(
      false
    );

    expect(
      extractDestructiveSaveRejection(409, {
        error: { code: "DESTRUCTIVE_SAVE_REJECTED", previousChars: 4200, nextChars: 10 },
      })
    ).toEqual({ previousChars: 4200, nextChars: 10 });

    const payload = extractConflictServerPayload({
      error: {
        code: "STALE_CHAPTER_STATE",
        serverChapter: { id: "ch-1", version: 3 },
        serverStoryVersion: 8,
      },
    });
    expect(payload.serverChapter).toEqual({ id: "ch-1", version: 3 });
    expect(payload.serverStoryVersion).toBe(8);
  });
});
