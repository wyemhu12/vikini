// /app/features/novelcrafter/hooks/useStudioWorkspaceActions.ts
"use client";

import { useCallback, useEffect, useMemo } from "react";
import {
  getEffectiveCodexEntries,
  parseAiTextIntoCodexEntries,
} from "@/lib/features/novelcrafter/codexMigration";
import { buildCrossChapterSelection } from "@/lib/features/novelcrafter/crossChapterFeedback";
import type { PromptStudioPreviewSource } from "@/lib/features/novelcrafter/promptStudioPreview";
import type { EditorSelectionRange } from "@/lib/features/novelcrafter/tiptapPosMap";
import {
  createDefaultStoryState,
  type NovelcrafterBibleTarget,
} from "@/lib/features/novelcrafter/types";
import type { TranslationKey } from "@/lib/utils/translations";
import {
  applyImportedManuscriptToState,
  type ImportedManuscriptChapter,
} from "@/lib/features/novelcrafter/manuscriptImporter";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import type { ManuscriptImportMode } from "../components/ManuscriptImportModal";
import type { NovelcrafterBibleSectionId } from "../components/NovelcrafterLeftNavigator";
import type { ManuscriptExportOptions } from "../components/NovelcrafterTopBarMenu";
import type { NovelcrafterView } from "../components/NovelcrafterViewTabs";
import {
  hasActiveOverlayInDom,
  resolveStudioEscapeAction,
  resolveStudioGlobalShortcut,
} from "../utils/novelcrafterKeyboard";
import type { useDockedPanes } from "./useDockedPanes";
import type { useInlineAiDiff } from "./useInlineAiDiff";
import type { useNovelcrafterStory } from "./useNovelcrafterStory";
import type { useStudioLayout } from "./useStudioLayout";
import type { useStudioWorkspaceControls } from "./useStudioWorkspaceControls";

export interface UseStudioWorkspaceActionsParams {
  story: ReturnType<typeof useNovelcrafterStory>;
  controls: ReturnType<typeof useStudioWorkspaceControls>;
  inlineDiff: ReturnType<typeof useInlineAiDiff>;
  panes: ReturnType<typeof useDockedPanes>;
  layout: Pick<ReturnType<typeof useStudioLayout>, "navigatorMode" | "historyMode">;
  view: NovelcrafterView;
  setView: (view: NovelcrafterView) => void;
  aiSettingsTab: null | "defaults" | "studio";
  isStreaming: boolean;
  selection: EditorSelectionRange | null;
  setSelection: (sel: EditorSelectionRange | null) => void;
  mobileSidebarOpen: boolean;
  setMobileSidebarOpen: (open: boolean) => void;
  setActiveBibleSection: (section: NovelcrafterBibleSectionId) => void;
  setBibleJumpRequest: (
    req: { section: NovelcrafterBibleSectionId; entityId?: string | null; nonce: number } | null
  ) => void;
  chapterIdsOrder: string[];
  allowedModelIds: Set<string>;
  currentTitle: string;
  language: "vi" | "en";
  t: (key: TranslationKey) => string;
}

export interface StudioWorkspaceActions {
  previewSource: PromptStudioPreviewSource;
  handleAppendToChapter: (text: string) => void;
  handleReplaceSelection: (text: string) => void;
  handleApplyToBible: (target: NovelcrafterBibleTarget, text: string) => void;
  jumpToBibleSection: (section: NovelcrafterBibleSectionId, entityId?: string) => void;
  handleExportManuscript: (options: ManuscriptExportOptions) => Promise<void>;
  handleImportBackupFile: (file: File) => void;
  handleApplyImportedManuscript: (payload: {
    mode: ManuscriptImportMode;
    storyTitle: string;
    chapters: ImportedManuscriptChapter[];
  }) => Promise<void>;
}

export function useStudioWorkspaceActions({
  story,
  controls,
  inlineDiff,
  panes,
  layout,
  view,
  setView,
  aiSettingsTab,
  isStreaming,
  selection,
  setSelection,
  mobileSidebarOpen,
  setMobileSidebarOpen,
  setActiveBibleSection,
  setBibleJumpRequest,
  chapterIdsOrder,
  allowedModelIds,
  currentTitle,
  language,
  t,
}: UseStudioWorkspaceActionsParams): StudioWorkspaceActions {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (aiSettingsTab !== null) return;
      const shortcut = resolveStudioGlobalShortcut(e);
      if (shortcut && view === "write") {
        e.preventDefault();
        if (shortcut === "toggle_focus_mode") controls.toggleFocusMode();
        else if (shortcut === "open_find") controls.openFindReplace(false);
        else if (shortcut === "open_replace") controls.openFindReplace(true);
        return;
      }
      if (e.key !== "Escape") return;
      const action = resolveStudioEscapeAction({
        key: e.key,
        defaultPrevented: e.defaultPrevented,
        isStreaming,
        hasInlineDiff: inlineDiff.isInlineReviewPending,
        hasOpenOverlay: hasActiveOverlayInDom(),
        isFindReplaceOpen: controls.findReplaceOpen,
        isFocusMode: controls.focusMode && view === "write",
        hasOpenDrawer:
          mobileSidebarOpen ||
          (layout.navigatorMode === "drawer" && panes.isOpen("navigator")) ||
          (layout.historyMode === "drawer" && panes.isOpen("history")),
      });
      if (action === "discard_inline_diff") {
        e.preventDefault();
        inlineDiff.discard();
      } else if (action === "close_find_replace") {
        e.preventDefault();
        controls.closeFindReplace();
      } else if (action === "exit_focus_mode") {
        e.preventDefault();
        controls.setFocusMode(false);
      } else if (action === "close_drawer") {
        e.preventDefault();
        if (mobileSidebarOpen) setMobileSidebarOpen(false);
        else {
          panes.close("navigator");
          panes.close("history");
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    aiSettingsTab,
    controls,
    inlineDiff,
    isStreaming,
    layout.historyMode,
    layout.navigatorMode,
    mobileSidebarOpen,
    panes,
    setMobileSidebarOpen,
    view,
  ]);

  const previewSource = useMemo<PromptStudioPreviewSource>(() => {
    const crossSel = buildCrossChapterSelection({
      chapters: story.storyState.chapters,
      scope: "all",
      rangeStart: 1,
      rangeEnd: story.storyState.chapters.length,
    });
    return {
      storyBible: story.storyState.storyBible,
      activeChapterId: story.activeChapter.id,
      chapterIdsOrder,
      chapter: {
        title: story.activeChapter.title,
        content: story.activeChapter.content,
        scenes: story.activeChapter.scenes,
        summary: story.activeChapter.summary ?? "",
        extraInstructions: story.activeChapter.extraInstructions ?? "",
      },
      previousChapterProseTail: story.previousChapterProseTail,
      previousChapterSummaries: story.previousChapterSummaries,
      crossChapterSummaries:
        crossSel.summarizedItems.length >= 2 ? crossSel.summarizedItems : undefined,
    };
  }, [
    chapterIdsOrder,
    story.activeChapter,
    story.previousChapterProseTail,
    story.previousChapterSummaries,
    story.storyState.chapters,
    story.storyState.storyBible,
  ]);

  const handleAppendToChapter = useCallback(
    (text: string) => {
      const cleanCurrent = story.activeChapter.content.replace(/\s+$/, "");
      const cleanText = text
        .trim()
        .replace(/\r\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n");
      if (!cleanText) return;
      story.updateChapter(story.activeChapter.id, {
        content: cleanCurrent.length > 0 ? `${cleanCurrent}\n\n${cleanText}` : cleanText,
      });
    },
    [story]
  );

  const handleReplaceSelection = useCallback(
    (text: string) => {
      const cleanText = text
        .trim()
        .replace(/\r\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n");
      if (!selection) return handleAppendToChapter(cleanText);
      const replaced =
        controls.editorHandleRef.current?.replaceSelectionInEditor(cleanText, selection) ?? false;
      if (!replaced) {
        const current = story.activeChapter.content;
        story.updateChapter(story.activeChapter.id, {
          content: current.slice(0, selection.start) + cleanText + current.slice(selection.end),
        });
      }
      setSelection(null);
    },
    [controls.editorHandleRef, handleAppendToChapter, selection, setSelection, story]
  );

  const handleApplyToBible = useCallback(
    (target: NovelcrafterBibleTarget, text: string) => {
      if (target === "scenes") {
        story.updateChapter(story.activeChapter.id, { scenes: text });
      } else if (target === "chapter_summary") {
        story.updateChapter(story.activeChapter.id, { summary: text });
      } else if (target === "draft") {
        handleAppendToChapter(text);
      } else if (target === "characters" || target === "worldbuilding") {
        const merged = parseAiTextIntoCodexEntries(
          target,
          text,
          getEffectiveCodexEntries(story.storyState.storyBible)
        );
        story.updateStoryBible({
          codexEntries: merged,
          codexMigrated: true,
          characterCards: [],
          worldElements: [],
          characters: "",
          worldbuilding: "",
        });
      } else {
        story.updateStoryBible({ [target]: text });
      }
    },
    [handleAppendToChapter, story]
  );

  const jumpToBibleSection = useCallback(
    (sec: NovelcrafterBibleSectionId, entityId?: string) => {
      controls.setFocusMode(false);
      setActiveBibleSection(sec);
      setView("bible");
      setBibleJumpRequest({ section: sec, entityId: entityId ?? null, nonce: Date.now() });
      if (layout.navigatorMode === "drawer") panes.close("navigator");
    },
    [controls, layout.navigatorMode, panes, setActiveBibleSection, setBibleJumpRequest, setView]
  );

  const handleExportManuscript = useCallback(
    async (options: ManuscriptExportOptions) => {
      try {
        controls.getFreshChapterProse();
        const { exportManuscriptWithToast } = await import("../utils/exportManuscriptAction");
        await exportManuscriptWithToast({
          storyTitle: currentTitle,
          storyState: story.latestStateRef.current.state,
          options,
          language,
          t,
        });
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Unknown error";
        logger.error(`[useStudioWorkspaceActions] export manuscript load failed: ${message}`);
        toast.error(t("exportFailed"));
      }
    },
    [controls, currentTitle, language, story.latestStateRef, t]
  );

  const handleImportBackupFile = useCallback(
    (file: File) => {
      void (async () => {
        try {
          const { importStoryBackupWithConfirm } = await import("../utils/exportManuscriptAction");
          await importStoryBackupWithConfirm({
            file,
            allowedModelIds,
            fallbackModelId: story.storyState.selectedModel,
            onApplyImportedState: async (next) => {
              inlineDiff.discard();
              controls.editorHandleRef.current?.discardPendingChanges();
              story.applyDirectStoryState(next, {
                skipSave: true,
                dirtyScope: { kind: "full" },
              });
              controls.bumpExternalSyncRevision();
              await story.saveNow({
                isManual: true,
                allowDestructive: true,
                scope: { kind: "full" },
                skipBeforeFlush: true,
              });
            },
            onRenameTitle: (title) =>
              story.validStoryId ? story.handleRenameStory(story.validStoryId, title) : undefined,
            t,
          });
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : "Unknown error";
          logger.error(`[useStudioWorkspaceActions] import backup load failed: ${message}`);
          toast.error(t("novelcrafterImportBackupErrorInvalid"));
        }
      })();
    },
    [allowedModelIds, controls, inlineDiff, story, t]
  );

  const handleApplyImportedManuscript = useCallback(
    async (payload: {
      mode: ManuscriptImportMode;
      storyTitle: string;
      chapters: ImportedManuscriptChapter[];
    }) => {
      inlineDiff.discard();
      controls.editorHandleRef.current?.discardPendingChanges();
      if (payload.mode === "new_story") {
        const seed = applyImportedManuscriptToState(
          createDefaultStoryState(t("novelcrafterDefaultChapterTitle")),
          payload.chapters,
          "replace"
        );
        seed.selectedModel = story.storyState.selectedModel;
        const createdId = await story.handleCreateStory();
        if (!createdId) {
          throw new Error(t("novelcrafterCreateStoryError"));
        }
        story.applyDirectStoryState(seed, {
          skipSave: true,
          dirtyScope: { kind: "full" },
        });
        controls.bumpExternalSyncRevision();
        if (payload.storyTitle.trim()) {
          await story.handleRenameStory(createdId, payload.storyTitle.trim());
        }
        await story.saveNow({
          isManual: true,
          allowDestructive: true,
          scope: { kind: "full" },
          skipBeforeFlush: true,
        });
        return;
      }

      const nextState = applyImportedManuscriptToState(
        story.latestStateRef.current.state,
        payload.chapters,
        payload.mode
      );
      story.applyDirectStoryState(nextState, {
        skipSave: true,
        dirtyScope: { kind: "full" },
      });
      controls.bumpExternalSyncRevision();
      await story.saveNow({
        isManual: true,
        allowDestructive: payload.mode === "replace",
        scope: { kind: "full" },
        skipBeforeFlush: true,
      });
    },
    [controls, inlineDiff, story, t]
  );

  return {
    previewSource,
    handleAppendToChapter,
    handleReplaceSelection,
    handleApplyToBible,
    jumpToBibleSection,
    handleExportManuscript,
    handleImportBackupFile,
    handleApplyImportedManuscript,
  };
}
