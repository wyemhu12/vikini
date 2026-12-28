import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import {
  extractConflictServerPayload,
  extractDestructiveSaveRejection,
  isStaleChapterStateErrorResponse,
  isStaleStoryStateErrorResponse,
  mergeSaveDirtyScopes,
  type SaveDirtyScope,
} from "./storySyncProtocol";

const scopeArb: fc.Arbitrary<SaveDirtyScope> = fc.oneof(
  fc.constant<SaveDirtyScope>({ kind: "full" }),
  fc.string({ unit: "binary", maxLength: 16 }).map<SaveDirtyScope>((chapterId) => ({
    kind: "chapter",
    chapterId,
  }))
);

describe("storySyncProtocol property invariants", () => {
  it("mergeSaveDirtyScopes forms a commutative, associative, idempotent semilattice with full absorbing", async () => {
    const full: SaveDirtyScope = { kind: "full" };

    await fc.assert(
      fc.property(scopeArb, scopeArb, scopeArb, (a, b, c) => {
        expect(mergeSaveDirtyScopes(a, b)).toEqual(mergeSaveDirtyScopes(b, a));
        expect(mergeSaveDirtyScopes(mergeSaveDirtyScopes(a, b), c)).toEqual(
          mergeSaveDirtyScopes(a, mergeSaveDirtyScopes(b, c))
        );
        expect(mergeSaveDirtyScopes(a, a)).toEqual(a);
        expect(mergeSaveDirtyScopes(a, full)).toEqual(full);
        expect(mergeSaveDirtyScopes(full, a)).toEqual(full);
      }),
      { numRuns: 100 }
    );
  });

  it("error and conflict payload parsers never throw and fail closed on non-400/409 statuses", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 600 }),
        fc.oneof(fc.anything(), fc.jsonValue()),
        (status, body) => {
          const staleStory = isStaleStoryStateErrorResponse(status, body);
          const staleChapter = isStaleChapterStateErrorResponse(status, body);
          const destructive = extractDestructiveSaveRejection(status, body);
          const conflict = extractConflictServerPayload(body);

          expect(typeof staleStory).toBe("boolean");
          expect(typeof staleChapter).toBe("boolean");

          if (status !== 400 && status !== 409) {
            expect(staleStory).toBe(false);
          }
          if (status !== 409) {
            expect(staleChapter).toBe(false);
            expect(destructive).toBeNull();
          }
          if (conflict.serverStoryVersion !== undefined) {
            expect(Number.isInteger(conflict.serverStoryVersion)).toBe(true);
            expect(Number.isFinite(conflict.serverStoryVersion)).toBe(true);
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});
