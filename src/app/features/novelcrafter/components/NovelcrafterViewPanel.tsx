// /app/features/novelcrafter/components/NovelcrafterViewPanel.tsx
"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils/cn";
import type {
  CodexEntry,
  PlotMatrixCell,
  PlotMatrixData,
} from "@/lib/features/novelcrafter/codexSchemas";
import type {
  NovelcrafterChapter,
  NovelcrafterRoutingConfig,
  StoryBible,
} from "@/lib/features/novelcrafter/types";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type { TriggerNovelcrafterStreamParams } from "../hooks/useNovelcrafterStream";
import type { NovelcrafterBibleSectionId } from "./NovelcrafterLeftNavigator";
import type { NovelcrafterView, NovelcrafterViewIds } from "./NovelcrafterViewTabs";

const PanelChunkFallback = () => (
  <div className="flex-1 min-h-[240px] p-6 space-y-3">
    <Skeleton className="h-7 w-48" />
    <Skeleton className="h-40 w-full rounded-xl" />
  </div>
);

const NovelcrafterOutlineBoard = dynamic(() => import("./NovelcrafterOutlineBoard"), {
  ssr: false,
  loading: () => <PanelChunkFallback />,
});
const NovelcrafterOutlineDetailPanel = dynamic(() => import("./NovelcrafterOutlineDetailPanel"), {
  ssr: false,
  loading: () => <PanelChunkFallback />,
});
const NovelcrafterPlotMatrixView = dynamic(() => import("./NovelcrafterPlotMatrixView"), {
  ssr: false,
  loading: () => <PanelChunkFallback />,
});
const StoryBibleWorkspace = dynamic(() => import("./StoryBibleWorkspace"), {
  ssr: false,
  loading: () => <PanelChunkFallback />,
});

export interface NovelcrafterViewPanelStory {
  validStoryId?: string | null;
  storyState: {
    selectedModel?: string;
    routing?: NovelcrafterRoutingConfig;
    chapters: readonly NovelcrafterChapter[];
    storyBible: StoryBible;
    plotMatrix?: PlotMatrixData;
  };
  activeChapter: NovelcrafterChapter;
  ensureActiveStory?: () => Promise<string | null>;
  addChapter: () => void;
  selectChapter: (chapterId: string) => void;
  updateChapter: (chapterId: string, patch: Partial<NovelcrafterChapter>) => void;
  updateStoryBible: (patch: Partial<StoryBible>) => void;
  reorderChapters?: (activeId: string, overId: string, targetActTitle?: string | null) => void;
  reorderActs?: (activeActKey: string, overActKey: string) => void;
  upsertPlotMatrixCell?: (
    chapterId: string,
    codexId: string,
    patch: Partial<PlotMatrixCell>
  ) => void;
}

interface NovelcrafterViewPanelProps {
  view: NovelcrafterView;
  ids: NovelcrafterViewIds;
  story: NovelcrafterViewPanelStory;
  allowedModelIds?: ReadonlySet<string>;
  bibleNav: {
    section: NovelcrafterBibleSectionId;
    jump: { section: NovelcrafterBibleSectionId; entityId?: string | null; nonce: number } | null;
  };
  isStreaming: boolean;
  isLoadLocked?: boolean;
  onTriggerStream: (params: TriggerNovelcrafterStreamParams) => Promise<void>;
  onStopStream?: () => void;
  onArchiveCodexToTrash?: (entry: CodexEntry) => Promise<boolean>;
  onReturnToWrite: (opts?: { clearSelection?: boolean; openBeats?: boolean }) => void;
  children: React.ReactNode;
}

/** Active tabpanel for Write, Outline (+ detail panel), or Story Bible views (phase 5B–5E). */
export default function NovelcrafterViewPanel({
  view,
  ids,
  story,
  allowedModelIds,
  bibleNav,
  isStreaming,
  isLoadLocked = false,
  onTriggerStream,
  onStopStream = () => {},
  onArchiveCodexToTrash,
  onReturnToWrite,
  children,
}: NovelcrafterViewPanelProps) {
  const { t } = useLanguage();
  const [isDesktopDetail, setIsDesktopDetail] = useState<boolean>(true);
  const [inlineDetailOpen, setInlineDetailOpen] = useState(true);
  const [sheetDetailOpen, setSheetDetailOpen] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onResize = () => setIsDesktopDetail(window.innerWidth >= 1024);
    onResize();
    window.addEventListener("resize", onResize, { passive: true });
    return () => window.removeEventListener("resize", onResize);
  }, []);

  if (view === "write") {
    return (
      <div
        role="tabpanel"
        id={ids.panel("write")}
        aria-labelledby={ids.tab("write")}
        className="flex-1 min-h-0 flex flex-col"
      >
        {children}
      </div>
    );
  }

  const { activeChapter } = story;
  const chapters = story.storyState.chapters;
  const activeIndex = Math.max(
    0,
    chapters.findIndex((c) => c.id === activeChapter.id)
  );

  const handleOpenChapter = (chapterId: string) => {
    setSheetDetailOpen(false);
    onReturnToWrite({ clearSelection: true });
    story.selectChapter(chapterId);
  };

  const handleSelectOutlineChapter = (chapterId: string) => {
    story.selectChapter(chapterId);
    if (isDesktopDetail) {
      setInlineDetailOpen(true);
    } else {
      setSheetDetailOpen(true);
    }
  };

  return (
    <div
      role="tabpanel"
      id={ids.panel(view)}
      aria-labelledby={ids.tab(view)}
      className={cn(
        "flex-1 min-h-0 flex",
        view === "outline" ? "flex-row overflow-hidden" : "flex-col"
      )}
    >
      {view === "outline" ? (
        <>
          <div className="flex-1 min-w-0 min-h-0 overflow-y-auto custom-scrollbar">
            <NovelcrafterOutlineBoard
              chapters={chapters}
              activeChapterId={activeChapter.id}
              selectedChapterId={activeChapter.id}
              onSelectChapter={handleSelectOutlineChapter}
              onOpenChapter={handleOpenChapter}
              onAddChapter={story.addChapter}
              onReorderChapters={story.reorderChapters}
              onReorderActs={story.reorderActs}
            />
          </div>

          {isDesktopDetail && inlineDetailOpen && chapters.length > 0 && (
            <NovelcrafterOutlineDetailPanel
              chapter={activeChapter}
              chapterIndex={activeIndex}
              storyBible={story.storyState.storyBible}
              isStreaming={isStreaming}
              isLoadLocked={isLoadLocked}
              onUpdateChapter={story.updateChapter}
              onTriggerStream={onTriggerStream}
              onStopStream={onStopStream}
              onOpenChapter={handleOpenChapter}
              onClose={() => setInlineDetailOpen(false)}
            />
          )}

          {!isDesktopDetail && chapters.length > 0 && (
            <Sheet open={sheetDetailOpen} onOpenChange={setSheetDetailOpen}>
              <SheetContent
                side="responsive"
                size="full"
                className="p-0 flex flex-col overflow-hidden"
              >
                <SheetHeader className="sr-only">
                  <SheetTitle>
                    {t("novelcrafterOutlineDetailAria").replace(
                      "{number}",
                      String(activeIndex + 1)
                    )}
                  </SheetTitle>
                  <SheetDescription>{activeChapter.title}</SheetDescription>
                </SheetHeader>
                <NovelcrafterOutlineDetailPanel
                  chapter={activeChapter}
                  chapterIndex={activeIndex}
                  storyBible={story.storyState.storyBible}
                  isStreaming={isStreaming}
                  isLoadLocked={isLoadLocked}
                  onUpdateChapter={story.updateChapter}
                  onTriggerStream={onTriggerStream}
                  onStopStream={onStopStream}
                  onOpenChapter={handleOpenChapter}
                  onClose={() => setSheetDetailOpen(false)}
                  isInSheet
                />
              </SheetContent>
            </Sheet>
          )}
        </>
      ) : view === "matrix" ? (
        <NovelcrafterPlotMatrixView
          chapters={chapters}
          storyBible={story.storyState.storyBible}
          plotMatrix={story.storyState.plotMatrix}
          onUpsertCell={(chapterId, codexId, patch) =>
            story.upsertPlotMatrixCell?.(chapterId, codexId, patch)
          }
          onOpenChapter={handleOpenChapter}
        />
      ) : (
        <StoryBibleWorkspace
          storyBible={story.storyState.storyBible}
          onUpdateStoryBible={story.updateStoryBible}
          chapters={chapters}
          activeChapterId={activeChapter.id}
          conversationId={story.validStoryId ?? null}
          selectedModel={story.storyState.selectedModel}
          allowedModelIds={allowedModelIds}
          routing={story.storyState.routing}
          ensureActiveStory={story.ensureActiveStory}
          onOpenChapter={handleOpenChapter}
          activeSection={bibleNav.section}
          jumpRequest={bibleNav.jump}
          embedded={false}
          onClose={() => onReturnToWrite()}
          isStreaming={isStreaming}
          isLoadLocked={isLoadLocked}
          onTriggerStream={onTriggerStream}
          onStopStream={onStopStream}
          onArchiveCodexToTrash={onArchiveCodexToTrash}
          onSendOutlineToChapterScenes={(beats) => {
            const sep = activeChapter.scenes.trim() ? "\n\n" : "";
            story.updateChapter(activeChapter.id, {
              scenes: `${activeChapter.scenes}${sep}${beats.trim()}`,
            });
            onReturnToWrite({ openBeats: true });
          }}
        />
      )}
    </div>
  );
}
