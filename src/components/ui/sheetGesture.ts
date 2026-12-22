export type SheetSide = "left" | "right" | "bottom" | "responsive";
export type ResolvedSheetSide = "left" | "right" | "bottom";
export type SheetSize = "auto" | "half" | "full";

export interface BottomSheetDragInfo {
  offset: { y: number };
  velocity: { y: number };
}

/** Matches horizontal drawerGesture.ts magnitude (300 px/s) for consistent swipe feel. */
export const SHEET_DISMISS_VELOCITY_THRESHOLD = 300;
/** Dismiss when dragged downward past 50% of rendered sheet height. */
export const SHEET_DISMISS_DISTANCE_RATIO = 0.5;
/** Fallback px threshold when DOM height is unavailable (0 / undefined / non-finite). */
export const SHEET_DISMISS_FALLBACK_OFFSET_PX = 120;

export function resolveSheetSide(side: SheetSide, isDesktop: boolean): ResolvedSheetSide {
  if (side === "responsive") {
    return isDesktop ? "right" : "bottom";
  }
  return side;
}

export function shouldDismissBottomSheet(
  info: BottomSheetDragInfo,
  sheetHeightPx?: number
): boolean {
  const offsetY = info.offset.y;
  const velocityY = info.velocity.y;
  if (!Number.isFinite(offsetY) || !Number.isFinite(velocityY)) return false;
  // Never dismiss on upward drag or resting tap (guards against upward bounce/jitter)
  if (offsetY <= 0) return false;

  const distanceThreshold =
    typeof sheetHeightPx === "number" && Number.isFinite(sheetHeightPx) && sheetHeightPx > 0
      ? sheetHeightPx * SHEET_DISMISS_DISTANCE_RATIO
      : SHEET_DISMISS_FALLBACK_OFFSET_PX;

  return offsetY >= distanceThreshold || velocityY >= SHEET_DISMISS_VELOCITY_THRESHOLD;
}
