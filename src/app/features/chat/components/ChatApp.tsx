"use client";

import React, { useCallback, useEffect, useState, lazy, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";

// UI Components
import Sidebar from "../../sidebar/components/Sidebar";
import HeaderBar from "../../layout/components/HeaderBar";
import AccessPendingScreen from "@/app/components/AccessPendingScreen";
import DashboardView from "./DashboardView";
import ChatControls from "./ChatControls";
import StreamErrorBanner from "./StreamErrorBanner";
import ScrollToBottomButton from "./ScrollToBottomButton";
import ChatOverlays from "./ChatOverlays";
import ChatLoadingScreen from "./ChatLoadingScreen";
import ChatConversationView from "./ChatConversationView";
import ChatHeader from "./ChatHeader";
import LandingDisclaimer from "./LandingDisclaimer";
import { buildChatControlsProps } from "./chatControlsProps";
import type { SaveLiveTranscriptPayload } from "../../live/components/VikiniLiveOverlay";
import { saveChatLiveTranscript } from "./chatLiveTranscript";
import { shouldRedirectToFeaturesOnboarding } from "@/lib/features/hub/onboardingStorage";

const ProjectChatView = lazy(() => import("../../projects/components/ProjectChatView"));

// Hooks
import { useConversation } from "../hooks/useConversation";
import { useTTS } from "../hooks/useTTS";
import { useAuthGate } from "./hooks/useAuthGate";
import { useWebSearchPreference } from "./hooks/useWebSearchPreference";
import { useAutoRouterPreference } from "./hooks/useAutoRouterPreference";
import { useChatStreamController } from "./hooks/useChatStreamController";
import { useImageGenController } from "./hooks/useImageGenController";
import { useChatModals } from "./hooks/useChatModals";
import { useLanguage } from "../hooks/useLanguage";
import { useUrlSync } from "./hooks/useUrlSync";
import { useChatScroll } from "./hooks/useChatScroll";
import { useAllowedModels } from "./hooks/useAllowedModels";
import { useLandingModel, useModelSelection } from "./hooks/useModelSelection";
import { useConversationSelectors } from "./hooks/useConversationSelectors";
import { useConversationBranching } from "./hooks/useConversationBranching";
import { useChatAttachments } from "./hooks/useChatAttachments";
import { useThinkingRegenerate } from "./hooks/useThinkingRegenerate";
import { useGemPersonaSync } from "./hooks/useGemPersonaSync";
import { useChatLayoutState } from "./hooks/useChatLayoutState";
import { useProjectNavigation } from "./hooks/useProjectNavigation";
import { useChatShortcuts } from "./hooks/useChatShortcuts";
import { getShellPaddingClass } from "../../layout/utils/shellNav";
import { useProjectStore } from "@/lib/store/projectStore";
import { useSidebarActions } from "./hooks/useSidebarActions";
import { useRemixPrompt } from "./hooks/useRemixPrompt";
import { useCompareChatController } from "./hooks/useCompareChatController";

/**
 * Layout shell coordinator for the chat experience: wires domain hooks
 * together and composes sidebar, header, chat area, controls and overlays.
 */
export default function ChatApp() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const hasConversationParam = Boolean(searchParams.get("id"));
  const { session, isAuthLoading, isAuthed, isPendingAccess } = useAuthGate();

  const { t } = useLanguage();

  // Image Mode State (activated from DashboardView)
  const [pendingImageMode, setPendingImageMode] = useState(false);
  const [liveOverlayOpen, setLiveOverlayOpen] = useState(false);
  const activateImageMode = useCallback(() => setPendingImageMode(true), []);

  // Prompt Preview State (hover suggestion → preview in input)
  const [previewPrompt, setPreviewPrompt] = useState<string | null>(null);

  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);

  const allowedModelsState = useAllowedModels(isAuthed);
  const {
    landingModel,
    effectiveDefaultModel,
    getCurrentLandingModel,
    saveLandingModel,
    resetLandingModelToDefault,
  } = useLandingModel({
    userDefaultModel: allowedModelsState.defaultModel,
    allowedModelIds: allowedModelsState.allowedModelIds,
    isPermissionsResolved: allowedModelsState.isResolved,
  });

  const conversation = useConversation();
  const { conversations, selectedConversationId, createConversation, refreshConversations } =
    conversation;

  const { setSelectedConversationIdAndUrl, isRemixMode } = useUrlSync({
    selectedConversationId,
    setSelectedConversationId: conversation.setSelectedConversationId,
  });

  const { filteredConversations, currentConversation, parentConversation } =
    useConversationSelectors({
      conversations,
      personalConversations: conversation.personalConversations,
      selectedConversationId,
    });
  const currentModel = currentConversation?.model || landingModel;

  const webSearch = useWebSearchPreference();
  const autoRouter = useAutoRouterPreference(currentModel);

  const createLandingConversation = useCallback(
    (options?: { onBeforeActivate?: (conversationId: string) => boolean | void }) =>
      createConversation({
        model: getCurrentLandingModel(),
        onBeforeActivate: options?.onBeforeActivate,
      }),
    [createConversation, getCurrentLandingModel]
  );

  const chat = useChatStreamController({
    isAuthed,
    selectedConversationId,
    setSelectedConversationId: setSelectedConversationIdAndUrl,
    createConversation: createLandingConversation,
    refreshConversations,
    renameConversationOptimistic: conversation.renameConversationOptimistic,
    renameConversationFinal: conversation.renameConversationFinal,
    onWebSearchMeta: webSearch.applyServerMeta,
    autoRouteEnabled: autoRouter.effectiveAutoRouter,
  });
  const { renderedMessages, setInput, isStreaming, streamingAssistant } = chat;
  const { handleNewChat, handleSelectConversation, markConversationCreated } = chat;

  const branching = useConversationBranching({
    selectedConversationId,
    refreshConversations,
    onBranchCreated: setSelectedConversationIdAndUrl,
    t,
  });

  const attachments = useChatAttachments({
    selectedConversationId,
    renderedMessages,
    landingModel,
    createConversation,
    setSelectedConversationIdAndUrl,
    onBeforeDraftActivate: markConversationCreated,
  });

  const thinking = useThinkingRegenerate({
    currentModel,
    isStreaming,
    handleRegenerate: chat.handleRegenerate,
    t,
  });

  const modals = useChatModals({
    conversations: conversations || [],
    selectedConversationId,
    setSelectedConversationIdAndUrl,
    deleteConversation: conversation.deleteConversation,
    renameConversation: conversation.renameConversation,
    renameConversationOptimistic: conversation.renameConversationOptimistic,
    refreshConversations,
    resetChatUI: chat.resetChatUI,
    messages: chat.messages,
    setMessages: chat.setMessages,
  });

  const { isModelAllowed, handleModelChange, handleSetDefaultModel } = useModelSelection({
    allowedModelsState,
    selectedConversationId,
    currentConversationModel: currentModel,
    saveLandingModel,
    resetLandingModelToDefault,
    patchConversationModel: conversation.patchConversationModel,
    setConversationModel: conversation.setConversationModel,
    openUpgradeModal: modals.openUpgradeModal,
    t,
  });

  const compare = useCompareChatController({
    currentModel,
    allowedModelIds: Array.from(allowedModelsState.allowedModelIds),
    selectedConversationId,
    setMessages: chat.setMessages,
    createConversation: createLandingConversation,
    markConversationCreated,
    setSelectedConversationIdAndUrl,
    refreshConversations,
    t,
  });

  const tts = useTTS(); // Reads AI responses aloud

  const imageGen = useImageGenController({
    selectedConversationId,
    createConversation: createLandingConversation,
    setSelectedConversationIdAndUrl,
    currentModel,
    isAuthed,
    userRank: allowedModelsState.rank,
    t,
    onBeforeConversationActivate: markConversationCreated,
    onSuccess: (targetConvId) => {
      // Reload messages only if user is still viewing the target conversation
      if (targetConvId && targetConvId === selectedConversationId) {
        void handleSelectConversation(targetConvId);
      }
      imageGen.setLastGeneratedImage(null);
    },
  });

  useRemixPrompt(setInput);

  const scroll = useChatScroll({
    isStreaming,
    streamingAssistant,
    streamingGeneratedImagesCount: chat.streamingGeneratedImages.length,
    renderedMessagesLength: renderedMessages.length,
    lastGeneratedImage: imageGen.lastGeneratedImage,
    conversationId: selectedConversationId,
  });

  useGemPersonaSync({
    patchConversationGem: conversation.patchConversationGem,
    patchConversationPersona: conversation.patchConversationPersona,
    refreshConversations: conversation.refreshConversations,
    ensureConversationId: attachments.ensureConversationId,
  });

  const handleNewChatWithDefaultModel = useCallback(async () => {
    resetLandingModelToDefault();
    await handleNewChat();
  }, [resetLandingModelToDefault, handleNewChat]);

  const handleSaveLiveTranscript = useCallback(
    async (payload: SaveLiveTranscriptPayload): Promise<boolean> =>
      saveChatLiveTranscript({
        payload,
        selectedConversationId,
        ensureConversationId: attachments.ensureConversationId,
        refreshConversations: conversation.refreshConversations,
        onSelectConversation: handleSelectConversation,
        patchErrorMessage: t("failedSaveConfigs"),
      }),
    [attachments, conversation, handleSelectConversation, selectedConversationId, t]
  );

  const navigateHome = useCallback(() => {
    resetLandingModelToDefault();
    void handleSelectConversation(null);
    setSelectedProjectId(null);
  }, [resetLandingModelToDefault, handleSelectConversation]);
  const layout = useChatLayoutState({ onNavigateHome: navigateHome });
  const { closeMobileSidebar, sidebarCollapsed, showMobileControls } = layout;

  const projectNav = useProjectNavigation({
    selectedProjectId,
    selectedConversationId,
    conversations,
    setSelectedProjectId,
    landingModel,
    createConversation,
    setSelectedConversationIdAndUrl,
    handleSelectConversation,
    closeMobileSidebar,
    onBeforeConversationActivate: markConversationCreated,
  });

  const sidebarActions = useSidebarActions({
    handleSelectConversation,
    handleNewChat: handleNewChatWithDefaultModel,
    openRenameModal: modals.openRenameModal,
    closeMobileSidebar,
  });

  const shortcuts = useChatShortcuts({ onNewChat: handleNewChatWithDefaultModel });

  // Auth gates
  // Must run before the early returns below (rules of hooks).
  const projects = useProjectStore((state) => state.projects);
  const shouldShowOnboarding = shouldRedirectToFeaturesOnboarding({
    isAuthed,
    isPendingAccess,
    hasConversationParam,
    isRemixMode,
  });

  useEffect(() => {
    if (shouldShowOnboarding) {
      router.replace("/features?onboarding=1");
    }
  }, [router, shouldShowOnboarding]);

  if (isAuthLoading || !isAuthed) return <ChatLoadingScreen label={t("loading")} />;

  if (isPendingAccess) return <AccessPendingScreen />;

  if (shouldShowOnboarding) return <ChatLoadingScreen label={t("loading")} />;

  // Main app view state
  const showProjectView = selectedProjectId && !selectedConversationId;
  const { selectedProject } = projectNav;
  const showLanding =
    !isRemixMode &&
    !showProjectView &&
    (!selectedConversationId || (renderedMessages.length === 0 && !compare.compareTurn));

  const controlsProps = buildChatControlsProps({
    chat,
    webSearch,
    autoRouter,
    thinking,
    imageGen,
    attachments,
    compare,
    handleSend: chat.handleSend,
    currentModel,
    handleModelChange,
    isModelAllowed,
    defaultModelId: allowedModelsState.defaultModel,
    effectiveDefaultModelId: effectiveDefaultModel,
    onSetDefaultModel: handleSetDefaultModel,
    isSavingDefaultModel: allowedModelsState.isSavingDefaultModel,
    currentConversation,
    selectedConversationId,
    showMobileControls,
    initialImageMode: pendingImageMode || isRemixMode,
    onImageModeConsumed: () => setPendingImageMode(false),
    previewPrompt,
    onOpenLive: () => setLiveOverlayOpen(true),
  });

  return (
    <div className="h-dvh w-full text-(--text) overflow-hidden relative font-sans bg-(--bg)">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-(--z-banner) focus:px-3 focus:py-1.5 focus:rounded-lg focus:bg-(--accent) focus:text-(--on-accent) focus:text-xs focus:font-semibold"
      >
        {t("skipToMainContent")}
      </a>
      <h1 className="sr-only">{t("appName")}</h1>
      <div className="absolute inset-0 z-0 static-depth-bg pointer-events-none" />

      <StreamErrorBanner error={chat.streamError} onDismiss={chat.clearStreamError} />

      <Sidebar
        conversations={filteredConversations}
        selectedConversationId={selectedConversationId}
        onSelectConversation={sidebarActions.onSelectConversation}
        onNewChat={sidebarActions.onNewChat}
        onDeleteConversation={modals.openDeleteModal}
        onRenameChat={sidebarActions.onRenameChat}
        onLogout={sidebarActions.onLogout}
        mobileOpen={layout.mobileOpen}
        onCloseMobile={closeMobileSidebar}
        session={session}
        collapsed={sidebarCollapsed}
        onToggleCollapse={layout.memoizedOnToggleCollapse}
        onOpenCommandPalette={shortcuts.openCommandPalette}
        onLogoClick={layout.memoizedOnLogoClick}
        allConversations={conversations}
        onCreateProjectChat={projectNav.memoizedOnCreateProjectChat}
        onSelectProject={projectNav.memoizedOnSelectProject}
        onRenameProjectConversation={sidebarActions.onRenameChat}
        onDeleteProjectConversation={modals.openDeleteModal}
        isCreatingChat={conversation.creatingConversation}
      />

      <div
        className={`@container/chat h-full flex flex-col relative z-10 transition-[padding] duration-300 ${getShellPaddingClass(sidebarCollapsed)} pr-[var(--sar,0px)]`}
      >
        <HeaderBar
          hideOnDesktop
          onToggleSidebar={layout.toggleMobileSidebar}
          showMobileControls={showMobileControls}
        />

        {!showProjectView && !showLanding && selectedConversationId && (
          <ChatHeader
            title={currentConversation?.title}
            projectName={
              projects.find((p) => p.id === currentConversation?.projectId)?.name ?? null
            }
            onRename={() => sidebarActions.onRenameChat(selectedConversationId)}
            onDelete={() => modals.openDeleteModal(selectedConversationId)}
          />
        )}

        <div
          id="main-content"
          tabIndex={-1}
          ref={scroll.scrollRef}
          onScroll={scroll.handleScroll}
          onWheel={scroll.handleWheel}
          onTouchStart={scroll.handleTouchStart}
          onTouchEnd={scroll.handleTouchEnd}
          onClick={() => layout.handleContentTap(showLanding)}
          className={`flex-1 overflow-y-auto relative pt-[calc(6rem+var(--sat,0px))] md:pt-0 pb-[calc(8rem+var(--sab,0px))] md:pb-0 cursor-pointer md:cursor-auto focus:outline-none focus-visible:outline-none ${
            !showProjectView && !showLanding
              ? "md:[mask-image:linear-gradient(to_bottom,black_0%,black_calc(100%-24px),transparent_100%)]"
              : ""
          }`}
          role="log"
          aria-live="polite"
          aria-relevant="additions"
        >
          {showProjectView && selectedProject ? (
            <Suspense fallback={null}>
              <ProjectChatView
                project={selectedProject}
                conversations={projectNav.projectConversations}
                onNewChat={() => void projectNav.createProjectChat(selectedProject.id)}
                onSelectConversation={projectNav.openProjectChat}
                onOpenSettings={projectNav.openProjectSettings}
                onRenameConversation={sidebarActions.onRenameChat}
                onDeleteConversation={modals.openDeleteModal}
              />
            </Suspense>
          ) : showLanding ? (
            <div className="min-h-full flex flex-col items-center pt-[12vh] md:pt-[18vh] pb-24 animate-in fade-in-0 duration-200">
              <DashboardView
                onPromptSelect={setInput}
                onPromptPreview={setPreviewPrompt}
                onActivateImageMode={activateImageMode}
              >
                {/* ChatControls rendered between greeting and chips */}
                <ChatControls {...controlsProps} isLanding={true} />
              </DashboardView>
            </div>
          ) : (
            <ChatConversationView
              chat={chat}
              imageGen={imageGen}
              thinking={thinking}
              branching={branching}
              compare={compare}
              currentConversation={currentConversation}
              parentConversation={parentConversation}
              contextMessagesCount={chat.contextMessagesCount}
              selectedConversationId={selectedConversationId}
              currentModel={currentModel}
              openDeleteMessageModal={modals.openDeleteMessageModal}
              setSelectedConversationIdAndUrl={setSelectedConversationIdAndUrl}
              tts={tts}
              scrollContainerRef={scroll.scrollRef}
            />
          )}
        </div>

        {!showProjectView && !showLanding && (
          <>
            <div className="absolute right-[calc(1.5rem+var(--sar,0px))] bottom-[calc(8rem+var(--sab,0px))] z-20 pointer-events-auto">
              <ScrollToBottomButton
                isAtBottom={scroll.isAtBottom}
                unreadCount={scroll.unreadCount}
                onClick={() => scroll.scrollToBottom(true)}
              />
            </div>
            <ChatControls {...controlsProps} />
          </>
        )}
      </div>

      {showLanding && (
        <LandingDisclaimer text={t("aiDisclaimer")} sidebarCollapsed={sidebarCollapsed} />
      )}

      <ChatOverlays
        modals={modals}
        imageGen={imageGen}
        projectNav={projectNav}
        shortcuts={shortcuts}
        conversations={filteredConversations}
        onNewChat={handleNewChatWithDefaultModel}
        onSelectConversation={handleSelectConversation}
        liveOverlayOpen={liveOverlayOpen}
        onLiveOverlayChange={setLiveOverlayOpen}
        conversationId={selectedConversationId}
        gemId={typeof currentConversation?.gemId === "string" ? currentConversation.gemId : null}
        personaId={
          typeof currentConversation?.personaId === "string" ? currentConversation.personaId : null
        }
        onSaveLiveTranscript={handleSaveLiveTranscript}
      />
    </div>
  );
}
