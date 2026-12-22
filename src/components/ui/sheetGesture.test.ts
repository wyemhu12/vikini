import { describe, expect, it } from "vitest";
import {
  resolveSheetSide,
  shouldDismissBottomSheet,
  SHEET_DISMISS_FALLBACK_OFFSET_PX,
  SHEET_DISMISS_VELOCITY_THRESHOLD,
} from "./sheetGesture";

describe("sheetGesture", () => {
  describe("resolveSheetSide", () => {
    it("resolves responsive to right on desktop and bottom on mobile", () => {
      expect(resolveSheetSide("responsive", true)).toBe("right");
      expect(resolveSheetSide("responsive", false)).toBe("bottom");
    });

    it("preserves explicit sides on both desktop and mobile", () => {
      for (const side of ["left", "right", "bottom"] as const) {
        expect(resolveSheetSide(side, true)).toBe(side);
        expect(resolveSheetSide(side, false)).toBe(side);
      }
    });
  });

  describe("shouldDismissBottomSheet", () => {
    it("dismisses at exactly 50% of rendered sheet height and stays open just below", () => {
      expect(shouldDismissBottomSheet({ offset: { y: 200 }, velocity: { y: 0 } }, 400)).toBe(true);
      expect(shouldDismissBottomSheet({ offset: { y: 199 }, velocity: { y: 0 } }, 400)).toBe(false);
    });

    it("dismisses on fast downward flick even with short distance", () => {
      expect(
        shouldDismissBottomSheet(
          { offset: { y: 12 }, velocity: { y: SHEET_DISMISS_VELOCITY_THRESHOLD } },
          600
        )
      ).toBe(true);
      expect(
        shouldDismissBottomSheet(
          { offset: { y: 12 }, velocity: { y: SHEET_DISMISS_VELOCITY_THRESHOLD - 1 } },
          600
        )
      ).toBe(false);
    });

    it("falls back to 120px when sheet height is missing, zero, negative, or non-finite", () => {
      for (const badHeight of [undefined, 0, -200, Number.NaN, Number.POSITIVE_INFINITY]) {
        expect(
          shouldDismissBottomSheet(
            { offset: { y: SHEET_DISMISS_FALLBACK_OFFSET_PX }, velocity: { y: 0 } },
            badHeight
          )
        ).toBe(true);
        expect(
          shouldDismissBottomSheet(
            { offset: { y: SHEET_DISMISS_FALLBACK_OFFSET_PX - 1 }, velocity: { y: 299 } },
            badHeight
          )
        ).toBe(false);
      }
    });

    it("rejects upward drag or resting tap even with high velocity", () => {
      expect(shouldDismissBottomSheet({ offset: { y: 0 }, velocity: { y: 900 } }, 400)).toBe(false);
      expect(shouldDismissBottomSheet({ offset: { y: -150 }, velocity: { y: 900 } }, 400)).toBe(
        false
      );
    });

    it("rejects NaN and Infinity offset or velocity", () => {
      expect(
        shouldDismissBottomSheet({ offset: { y: Number.NaN }, velocity: { y: 500 } }, 400)
      ).toBe(false);
      expect(
        shouldDismissBottomSheet({ offset: { y: 250 }, velocity: { y: Number.NaN } }, 400)
      ).toBe(false);
      expect(
        shouldDismissBottomSheet(
          { offset: { y: Number.POSITIVE_INFINITY }, velocity: { y: 0 } },
          400
        )
      ).toBe(false);
    });
  });
});
