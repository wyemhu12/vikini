// /app/features/novelcrafter/utils/novelcrafterKeyboard.test.ts
import { describe, expect, it } from "vitest";
import {
  resolveStudioEscapeAction,
  resolveStudioGlobalShortcut,
  shouldCancelStreamOnEscape,
} from "./novelcrafterKeyboard";

describe("novelcrafterKeyboard (TC-P3-09)", () => {
  it("resolves 6-tier Escape arbitration strictly one tier at a time", () => {
    const base = {
      key: "Escape",
      defaultPrevented: false,
      isStreaming: false,
      hasInlineDiff: false,
      hasOpenOverlay: false,
      isFindReplaceOpen: false,
      isFocusMode: false,
      hasOpenDrawer: false,
    };

    expect(resolveStudioEscapeAction({ ...base, isStreaming: true, isFocusMode: true })).toBe(
      "abort_stream"
    );
    expect(resolveStudioEscapeAction({ ...base, hasInlineDiff: true, isFocusMode: true })).toBe(
      "discard_inline_diff"
    );
    expect(resolveStudioEscapeAction({ ...base, isStreaming: true, hasOpenOverlay: true })).toBe(
      "close_overlay"
    );
    expect(resolveStudioEscapeAction({ ...base, isFindReplaceOpen: true, isFocusMode: true })).toBe(
      "close_find_replace"
    );
    expect(resolveStudioEscapeAction({ ...base, isFocusMode: true, hasOpenDrawer: true })).toBe(
      "exit_focus_mode"
    );
    expect(resolveStudioEscapeAction({ ...base, hasOpenDrawer: true })).toBe("close_drawer");
    expect(resolveStudioEscapeAction(base)).toBe("none");

    expect(
      shouldCancelStreamOnEscape({
        key: "Escape",
        defaultPrevented: false,
        isStreaming: true,
        hasOpenModalOrPopover: false,
      })
    ).toBe(true);
  });

  it("maps Ctrl+Shift+F, Ctrl+F, and Ctrl+Shift+H global shortcuts", () => {
    expect(
      resolveStudioGlobalShortcut({ key: "F", ctrlKey: true, metaKey: false, shiftKey: true })
    ).toBe("toggle_focus_mode");
    expect(
      resolveStudioGlobalShortcut({ key: "f", ctrlKey: true, metaKey: false, shiftKey: false })
    ).toBe("open_find");
    expect(
      resolveStudioGlobalShortcut({ key: "H", ctrlKey: true, metaKey: false, shiftKey: true })
    ).toBe("open_replace");
    expect(
      resolveStudioGlobalShortcut({ key: "h", ctrlKey: true, metaKey: false, shiftKey: false })
    ).toBeNull();
  });
});
