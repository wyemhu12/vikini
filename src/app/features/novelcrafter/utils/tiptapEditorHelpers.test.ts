// /app/features/novelcrafter/utils/tiptapEditorHelpers.test.ts
import { describe, expect, it, vi } from "vitest";
import type { Editor } from "@tiptap/react";
import {
  applyManuscriptFormat,
  EMPTY_FORMAT_KEY,
  handleSlashMenuKeyDown,
  hasLiveView,
  parseActiveFormats,
  readActiveFormatKey,
  runSlashMenuCommand,
} from "./tiptapEditorHelpers";

function mockEditor(overrides: Record<string, unknown> = {}): Editor {
  return {
    isDestroyed: false,
    view: { isDestroyed: false },
    isActive: () => false,
    ...overrides,
  } as unknown as Editor;
}

describe("tiptapEditorHelpers", () => {
  it("hasLiveView returns false for null, destroyed, or throwing editor view and true when live", () => {
    expect(hasLiveView(null)).toBe(false);
    expect(hasLiveView(mockEditor({ isDestroyed: true }))).toBe(false);
    expect(hasLiveView(mockEditor({ view: { isDestroyed: true } }))).toBe(false);

    const throwing = {
      isDestroyed: false,
      get view() {
        throw new Error("no view mounted");
      },
    } as unknown as Editor;
    expect(hasLiveView(throwing)).toBe(false);
    expect(hasLiveView(mockEditor())).toBe(true);
  });

  it("readActiveFormatKey & parseActiveFormats map all 8 formatting flags and fall back cleanly", () => {
    expect(readActiveFormatKey(null)).toBe(EMPTY_FORMAT_KEY);
    expect(parseActiveFormats(EMPTY_FORMAT_KEY)).toEqual({
      bold: false,
      italic: false,
      strike: false,
      h1: false,
      h2: false,
      blockquote: false,
      ul: false,
      ol: false,
    });

    const ed = mockEditor({
      isActive: (name: string, attrs?: { level?: number }) =>
        name === "bold" || (name === "heading" && attrs?.level === 2) || name === "orderedList",
    });
    const key = readActiveFormatKey(ed);
    expect(key).toBe("10001001");
    expect(parseActiveFormats(key)).toEqual({
      bold: true,
      italic: false,
      strike: false,
      h1: false,
      h2: true,
      blockquote: false,
      ul: false,
      ol: true,
    });
  });

  it("handleSlashMenuKeyDown navigates cyclically, selects on Enter, dismisses on Escape, and returns false when inactive/empty", () => {
    const handlers = {
      setIndex: vi.fn(),
      onSelect: vi.fn(),
      onDismiss: vi.fn(),
    };
    const makeKeyEvent = (key: string) =>
      ({ key, preventDefault: vi.fn() }) as unknown as KeyboardEvent;

    expect(
      handleSlashMenuKeyDown(
        makeKeyEvent("ArrowDown"),
        { active: false, query: "", range: null },
        0,
        handlers
      )
    ).toBe(false);
    expect(
      handleSlashMenuKeyDown(
        makeKeyEvent("ArrowDown"),
        { active: true, query: "zzzz_unknown", range: { from: 0, to: 4 } },
        0,
        handlers
      )
    ).toBe(false);

    const activeState = { active: true, query: "", range: { from: 0, to: 1 } };
    expect(handleSlashMenuKeyDown(makeKeyEvent("ArrowDown"), activeState, 0, handlers)).toBe(true);
    expect(handleSlashMenuKeyDown(makeKeyEvent("ArrowUp"), activeState, 0, handlers)).toBe(true);
    expect(handleSlashMenuKeyDown(makeKeyEvent("Enter"), activeState, 0, handlers)).toBe(true);
    expect(handlers.onSelect).toHaveBeenCalledWith("beat");
    expect(handleSlashMenuKeyDown(makeKeyEvent("Escape"), activeState, 0, handlers)).toBe(true);
    expect(handlers.onDismiss).toHaveBeenCalledTimes(1);
  });

  it("applyManuscriptFormat & runSlashMenuCommand no-op safely when readOnly=true or view destroyed", () => {
    const chainFn = vi.fn();
    const deadEd = mockEditor({ isDestroyed: true, chain: chainFn });
    const liveEd = mockEditor({ chain: chainFn });

    applyManuscriptFormat(deadEd, "bold", false);
    applyManuscriptFormat(liveEd, "bold", true);
    runSlashMenuCommand(
      liveEd,
      { active: true, query: "", range: { from: 0, to: 1 } },
      "beat",
      vi.fn(),
      vi.fn(),
      true
    );
    expect(chainFn).not.toHaveBeenCalled();
  });
});
