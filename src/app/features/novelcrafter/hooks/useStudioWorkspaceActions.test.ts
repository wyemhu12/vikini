// /app/features/novelcrafter/hooks/useStudioWorkspaceActions.test.ts
import { act, fireEvent, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import * as exportManuscriptModule from "../utils/exportManuscriptAction";
import {
  useStudioWorkspaceActions,
  type UseStudioWorkspaceActionsParams,
} from "./useStudioWorkspaceActions";

function makeBaseParams(
  overrides: Partial<UseStudioWorkspaceActionsParams> = {}
): UseStudioWorkspaceActionsParams {
  const storyState = createDefaultStoryState("Chương 1");
  storyState.chapters[0].content = "Mở đầu.";
  const story = {
    storyState,
    activeChapter: storyState.chapters[0],
    previousChapterProseTail: "",
    previousChapterSummaries: "",
    validStoryId: "story-1",
    latestStateRef: { current: { ownerStoryId: "story-1", state: storyState } },
    updateChapter: vi.fn(),
    updateStoryBible: vi.fn(),
    applyDirectStoryState: vi.fn(),
    saveNow: vi.fn().mockResolvedValue(true),
    handleRenameStory: vi.fn(),
  } as unknown as UseStudioWorkspaceActionsParams["story"];

  const controls = {
    findReplaceOpen: false,
    focusMode: false,
    editorHandleRef: {
      current: {
        replaceSelectionInEditor: vi.fn().mockReturnValue(false),
        discardPendingChanges: vi.fn(),
      },
    },
    toggleFocusMode: vi.fn(),
    openFindReplace: vi.fn(),
    closeFindReplace: vi.fn(),
    setFocusMode: vi.fn(),
    getFreshChapterProse: vi.fn().mockReturnValue("Mở đầu."),
    bumpExternalSyncRevision: vi.fn(),
  } as unknown as UseStudioWorkspaceActionsParams["controls"];

  const inlineDiff = {
    isInlineReviewPending: false,
    discard: vi.fn(),
  } as unknown as UseStudioWorkspaceActionsParams["inlineDiff"];

  const panes = {
    isOpen: vi.fn().mockReturnValue(false),
    close: vi.fn(),
  } as unknown as UseStudioWorkspaceActionsParams["panes"];

  return {
    story,
    controls,
    inlineDiff,
    panes,
    layout: { navigatorMode: "drawer", historyMode: "drawer" },
    view: "write",
    setView: vi.fn(),
    aiSettingsTab: null,
    isStreaming: false,
    selection: null,
    setSelection: vi.fn(),
    mobileSidebarOpen: false,
    setMobileSidebarOpen: vi.fn(),
    setActiveBibleSection: vi.fn(),
    setBibleJumpRequest: vi.fn(),
    chapterIdsOrder: ["ch-1"],
    allowedModelIds: new Set(["gemini-2.5-flash"]),
    currentTitle: "Truyện mẫu",
    language: "vi",
    t: (key) => key,
    ...overrides,
  };
}

describe("useStudioWorkspaceActions (TC-W3-06)", () => {
  it("handles Ctrl+F, Ctrl+H, Escape cascade priority, and disables shortcuts when aiSettingsTab is open", () => {
    const base = makeBaseParams();
    const { rerender } = renderHook(
      (p: UseStudioWorkspaceActionsParams) => useStudioWorkspaceActions(p),
      {
        initialProps: base,
      }
    );

    fireEvent.keyDown(window, { key: "f", ctrlKey: true });
    expect(base.controls.openFindReplace).toHaveBeenCalledWith(false);

    fireEvent.keyDown(window, { key: "h", ctrlKey: true, shiftKey: true });
    expect(base.controls.openFindReplace).toHaveBeenCalledWith(true);

    // Inline diff has highest Escape priority
    const withAll = makeBaseParams({
      inlineDiff: { isInlineReviewPending: true, discard: vi.fn() } as never,
      controls: { ...base.controls, findReplaceOpen: true, focusMode: true } as never,
      mobileSidebarOpen: true,
    });
    rerender(withAll);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(withAll.inlineDiff.discard).toHaveBeenCalledTimes(1);
    expect(withAll.controls.closeFindReplace).not.toHaveBeenCalled();

    // Next: find/replace
    const withFind = makeBaseParams({
      controls: { ...base.controls, findReplaceOpen: true, focusMode: true } as never,
      mobileSidebarOpen: true,
    });
    rerender(withFind);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(withFind.controls.closeFindReplace).toHaveBeenCalledTimes(1);
    expect(withFind.controls.setFocusMode).not.toHaveBeenCalled();

    // Next: focus mode
    const withFocus = makeBaseParams({
      controls: { ...base.controls, focusMode: true } as never,
      mobileSidebarOpen: true,
    });
    rerender(withFocus);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(withFocus.controls.setFocusMode).toHaveBeenCalledWith(false);
    expect(withFocus.setMobileSidebarOpen).not.toHaveBeenCalled();

    // Next: drawer / mobile sidebar
    const withDrawer = makeBaseParams({ mobileSidebarOpen: true });
    rerender(withDrawer);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(withDrawer.setMobileSidebarOpen).toHaveBeenCalledWith(false);

    // Blocked when aiSettingsTab is open
    const blocked = makeBaseParams({ aiSettingsTab: "studio" });
    rerender(blocked);
    fireEvent.keyDown(window, { key: "f", ctrlKey: true });
    expect(blocked.controls.openFindReplace).not.toHaveBeenCalled();
  });

  it("handles append, replace (with fallback), applyToBible targets, and jumpToBibleSection", () => {
    const params = makeBaseParams();
    const { result } = renderHook(() => useStudioWorkspaceActions(params));

    // Whitespace append is ignored
    act(() => {
      result.current.handleAppendToChapter("   \n\t  ");
    });
    expect(params.story.updateChapter).not.toHaveBeenCalled();

    // Replace without selection falls back to append
    act(() => {
      result.current.handleReplaceSelection("Đoạn nối.");
    });
    expect(params.story.updateChapter).toHaveBeenCalledWith("ch-1", {
      content: "Mở đầu.\n\nĐoạn nối.",
    });

    // Apply to bible targets
    act(() => {
      result.current.handleApplyToBible("scenes", "- Cảnh A");
      result.current.handleApplyToBible("chapter_summary", "Tóm tắt A");
      result.current.handleApplyToBible("draft", "Bản nháp A");
      result.current.handleApplyToBible("synopsis", "Cốt truyện mới");
      result.current.handleApplyToBible("characters", "Minh - Nhân vật chính");
    });
    expect(params.story.updateChapter).toHaveBeenCalledWith("ch-1", { scenes: "- Cảnh A" });
    expect(params.story.updateChapter).toHaveBeenCalledWith("ch-1", { summary: "Tóm tắt A" });
    expect(params.story.updateStoryBible).toHaveBeenCalledWith({ synopsis: "Cốt truyện mới" });
    expect(params.story.updateStoryBible).toHaveBeenCalledWith(
      expect.objectContaining({ codexMigrated: true, characterCards: [], worldElements: [] })
    );

    // jumpToBibleSection closes drawer navigator and switches view
    act(() => {
      result.current.jumpToBibleSection("codex", "cx-minh");
    });
    expect(params.controls.setFocusMode).toHaveBeenCalledWith(false);
    expect(params.setActiveBibleSection).toHaveBeenCalledWith("codex");
    expect(params.setView).toHaveBeenCalledWith("bible");
    expect(params.setBibleJumpRequest).toHaveBeenCalledWith(
      expect.objectContaining({ section: "codex", entityId: "cx-minh" })
    );
    expect(params.panes.close).toHaveBeenCalledWith("navigator");
  });

  it("MINOR-05: catches dynamic export/import backup rejections with logger.error and toast.error", async () => {
    const loggerErrorSpy = vi.spyOn(logger, "error").mockImplementation(() => {});
    const toastErrorSpy = vi.spyOn(toast, "error").mockImplementation(() => "");
    const importSpy = vi
      .spyOn(exportManuscriptModule, "importStoryBackupWithConfirm")
      .mockRejectedValueOnce(new Error("chunk load failed"));
    const exportSpy = vi
      .spyOn(exportManuscriptModule, "exportManuscriptWithToast")
      .mockRejectedValueOnce(new Error("export chunk failed"));

    try {
      const params = makeBaseParams();
      const { result } = renderHook(() => useStudioWorkspaceActions(params));

      await act(async () => {
        await result.current.handleExportManuscript({
          format: "docx",
          includeStoryBible: false,
          includeChapterSummaries: false,
        });
      });
      expect(loggerErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining("export manuscript load failed")
      );
      expect(toastErrorSpy).toHaveBeenCalledWith("exportFailed");

      loggerErrorSpy.mockClear();
      toastErrorSpy.mockClear();

      const dummyFile = new File(["{}"], "backup.json", { type: "application/json" });
      await act(async () => {
        result.current.handleImportBackupFile(dummyFile);
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(loggerErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining("import backup load failed")
      );
      expect(toastErrorSpy).toHaveBeenCalledWith("novelcrafterImportBackupErrorInvalid");
    } finally {
      loggerErrorSpy.mockRestore();
      toastErrorSpy.mockRestore();
      importSpy.mockRestore();
      exportSpy.mockRestore();
    }
  });
});
