// /app/features/novelcrafter/utils/novelcrafterKeyboard.ts
// Keyboard shortcut guards and 6-tier Escape arbitration for Novelcrafter Studio (NC-22 & Phase 3).

export interface EscapeKeyContext {
  key: string;
  defaultPrevented: boolean;
  isStreaming: boolean;
  hasOpenModalOrPopover: boolean;
}

export type StudioEscapeAction =
  | "abort_stream"
  | "discard_inline_diff"
  | "close_overlay"
  | "close_find_replace"
  | "exit_focus_mode"
  | "close_drawer"
  | "none";

export interface StudioEscapeContext {
  key: string;
  defaultPrevented: boolean;
  isStreaming: boolean;
  hasInlineDiff: boolean;
  hasOpenOverlay: boolean;
  isFindReplaceOpen: boolean;
  isFocusMode: boolean;
  hasOpenDrawer: boolean;
}

export type StudioGlobalShortcut = "toggle_focus_mode" | "open_find" | "open_replace" | null;

/**
 * Determines whether pressing Escape should abort the active Novelcrafter stream.
 * If a Radix Dialog, Sheet, or Popover is open (or already handled Escape via defaultPrevented),
 * Escape must close the overlay first without cancelling the background SSE stream (NC-22).
 */
export function shouldCancelStreamOnEscape(ctx: EscapeKeyContext): boolean {
  if (ctx.key !== "Escape") return false;
  if (ctx.defaultPrevented) return false;
  if (!ctx.isStreaming) return false;
  if (ctx.hasOpenModalOrPopover) return false;
  return true;
}

/**
 * Strictly arbitrates Escape key priority into a single deterministic action per keypress:
 * 1) abort stream -> 2) discard inline diff -> 3) close overlay ->
 * 4) close find/replace -> 5) exit focus mode -> 6) close drawer.
 */
export function resolveStudioEscapeAction(ctx: StudioEscapeContext): StudioEscapeAction {
  if (ctx.key !== "Escape" || ctx.defaultPrevented) return "none";
  if (ctx.hasOpenOverlay) return "close_overlay";
  if (ctx.isStreaming) return "abort_stream";
  if (ctx.hasInlineDiff) return "discard_inline_diff";
  if (ctx.isFindReplaceOpen) return "close_find_replace";
  if (ctx.isFocusMode) return "exit_focus_mode";
  if (ctx.hasOpenDrawer) return "close_drawer";
  return "none";
}

export function resolveStudioGlobalShortcut(e: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey?: boolean;
}): StudioGlobalShortcut {
  if (e.altKey) return null;
  const mod = e.ctrlKey || e.metaKey;
  if (!mod) return null;
  const k = e.key.toLowerCase();
  if (k === "f" && e.shiftKey) return "toggle_focus_mode";
  if (k === "f" && !e.shiftKey) return "open_find";
  if (k === "h" && e.shiftKey) return "open_replace";
  return null;
}

/**
 * Checks the DOM for any currently open Radix dialog, alertdialog, menu, or listbox overlay.
 */
export function hasActiveOverlayInDom(
  doc: Document | null = typeof document !== "undefined" ? document : null
): boolean {
  if (!doc) return false;
  const openOverlay = doc.querySelector(
    '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="menu"][data-state="open"], [role="listbox"][data-state="open"], [data-novelcrafter-popover="open"]'
  );
  return Boolean(openOverlay);
}
