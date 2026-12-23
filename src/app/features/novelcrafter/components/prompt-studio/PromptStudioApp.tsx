// /app/features/novelcrafter/components/prompt-studio/PromptStudioApp.tsx
"use client";

import React, { useEffect, useMemo, useState } from "react";
import { signIn, signOut, useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { buildCrossChapterSelection } from "@/lib/features/novelcrafter/crossChapterFeedback";
import {
  hydratePromptStudioFromCloud,
  subscribePromptStudioWindowSync,
  usePromptStudioStore,
} from "@/lib/features/novelcrafter/promptStudioStore";
import { useCommandPaletteStore } from "@/lib/store/commandPaletteStore";
import { useByokStore } from "@/lib/store/byokStore";
import { useLayoutStore } from "@/lib/store/layoutStore";
import { useAllowedModels } from "../../../chat/components/hooks/useAllowedModels";
import { useLanguage } from "../../../chat/hooks/useLanguage";
import { useTheme } from "../../../chat/hooks/useTheme";
import HeaderBar from "../../../layout/components/HeaderBar";
import { getShellPaddingClass } from "../../../layout/utils/shellNav";
import Sidebar from "../../../sidebar/components/Sidebar";
import { useNovelcrafterModelGuard } from "../../hooks/useNovelcrafterModelGuard";
import { useNovelcrafterStory } from "../../hooks/useNovelcrafterStory";
import ConflictResolutionModal from "../ConflictResolutionModal";
import DestructiveSaveConfirmModal from "../DestructiveSaveConfirmModal";
import { NovelcrafterTooltipProvider } from "../NovelcrafterActionTooltip";
import NovelcrafterAiSettingsWorkspace from "../NovelcrafterAiSettingsWorkspace";
import StudioLoadingSkeleton from "../StudioLoadingSkeleton";

export default function PromptStudioApp() {
  const { data: session, status } = useSession();
  const isAuthed = status === "authenticated";
  useTheme();
  const { t } = useLanguage();
  const router = useRouter();

  const {
    allowedModelIds,
    loading: modelsLoading,
    isResolved: modelsResolved,
  } = useAllowedModels(isAuthed);
  const story = useNovelcrafterStory(isAuthed);
  useNovelcrafterModelGuard({
    selectedModel: story.storyState.selectedModel,
    setSelectedModel: story.setSelectedModel,
    isLoadingState: story.isLoadingState,
    allowedModelIds,
    modelsLoading,
    modelsResolved,
    t,
  });

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const sidebarCollapsed = useLayoutStore((s) => s.panelCollapsedBySection.novelcrafter);
  const togglePanel = useLayoutStore((s) => s.togglePanel);
  const openPalette = useCommandPaletteStore((s) => s.open);

  useEffect(() => {
    if (status === "unauthenticated") {
      void signIn();
    }
  }, [status]);

  useEffect(() => subscribePromptStudioWindowSync(), []);

  useEffect(() => {
    if (!isAuthed) return;
    void useByokStore.getState().fetchStatus();
    void hydratePromptStudioFromCloud();
  }, [isAuthed]);

  const previewSource = useMemo(() => {
    const chapters = story.storyState.chapters ?? [];
    const crossSel = buildCrossChapterSelection({
      chapters,
      scope: "all",
      rangeStart: 1,
      rangeEnd: chapters.length,
    });
    return {
      storyBible: story.storyState.storyBible,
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
    story.storyState.storyBible,
    story.storyState.chapters,
    story.activeChapter,
    story.previousChapterProseTail,
    story.previousChapterSummaries,
  ]);

  if (status === "loading") {
    return <StudioLoadingSkeleton variant="full" />;
  }
  if (!isAuthed) {
    return null;
  }

  const currentStoryObj = story.stories.find((s) => s.id === story.validStoryId);
  const currentTitle = currentStoryObj?.title || t("novelcrafterDefaultStoryTitle");

  return (
    <NovelcrafterTooltipProvider delayDuration={150}>
      <div className="h-dvh w-full bg-(--bg) text-(--text) overflow-hidden relative font-sans flex">
        <a
          href="#nc-ai-settings"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-(--z-banner) focus:px-3 focus:py-1.5 focus:rounded-lg focus:bg-(--accent) focus:text-(--on-accent) focus:text-xs focus:font-semibold"
        >
          {t("skipToMainContent")}
        </a>

        <Sidebar
          conversations={story.stories}
          selectedConversationId={story.validStoryId}
          onSelectConversation={(id) => {
            story.setSelectedConversationId(id);
            setMobileSidebarOpen(false);
          }}
          onNewChat={() => router.push("/")}
          sectionActionLabel={t("novelcrafterNewStory")}
          onSectionAction={() => void story.handleCreateStory()}
          conversationsLabel={t("yourStories")}
          onDeleteConversation={(id) => void story.handleDeleteStory(id)}
          onLogout={() => {
            useByokStore.getState().reset();
            usePromptStudioStore.getState().resetCloudSession();
            void signOut({ callbackUrl: "/auth/signin" });
          }}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => togglePanel("novelcrafter")}
          onOpenCommandPalette={openPalette}
          session={session}
          isCreatingChat={story.creatingConversation}
        />

        <div
          className={`flex-1 h-full flex flex-col min-w-0 relative z-10 transition-[padding] duration-300 ${getShellPaddingClass(sidebarCollapsed)} pr-[var(--sar,0px)]`}
        >
          <HeaderBar
            hideOnDesktop
            onToggleSidebar={() => setMobileSidebarOpen(true)}
            showMobileControls={true}
          />

          <div
            id="nc-ai-settings"
            className="flex-1 min-h-0 flex flex-col pt-[calc(4.75rem+var(--sat,0px))] md:pt-0"
          >
            <NovelcrafterAiSettingsWorkspace
              storyTitle={currentTitle}
              selectedModel={story.storyState.selectedModel}
              allowedModelIds={allowedModelIds}
              routing={story.storyState.routing}
              gems={story.gems}
              personas={story.personas}
              onUpdateRouting={story.updateRouting}
              onUpdateFeaturePersonaSlot={story.updateFeaturePersonaSlot}
              onUpdateFeatureModelSlot={story.updateFeatureModelSlot}
              backHref="/novelcrafter"
              initialTab="studio"
              previewSource={previewSource}
              testRunContext={{
                conversationId: story.validStoryId,
                ensureStoryConversation: story.ensureActiveStory,
                selectedModel: story.storyState.selectedModel,
                allowedModelIds,
                routing: story.storyState.routing,
                storyBible: story.storyState.storyBible,
                activeChapter: story.activeChapter,
                chapters: story.storyState.chapters,
                previousChapterProseTail: story.previousChapterProseTail,
                previousChapterSummaries: story.previousChapterSummaries,
              }}
            />
          </div>
        </div>

        <DestructiveSaveConfirmModal
          prompt={story.destructivePrompt}
          onConfirmOverwrite={() => void story.confirmDestructiveSave()}
          onReloadSafe={() => void story.reloadAfterDestructiveRejection()}
        />

        <ConflictResolutionModal
          prompt={story.conflictPrompt}
          isResolving={story.isResolvingConflict}
          onKeepLocal={() => void story.confirmConflictKeepLocal()}
          onSnapshotThenLoadServer={() => void story.confirmConflictSnapshotThenLoadServer()}
          onLoadServer={() => void story.confirmConflictLoadServer()}
        />
      </div>
    </NovelcrafterTooltipProvider>
  );
}
