"use client";

import { useEffect, useState } from "react";
import { useSession, signIn, signOut } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Key, SlidersHorizontal } from "lucide-react";
import Sidebar from "../../sidebar/components/Sidebar";
import HeaderBar from "../../layout/components/HeaderBar";
import { useTheme } from "../../chat/hooks/useTheme";
import { useLayoutStore } from "@/lib/store/layoutStore";
import { useCommandPaletteStore } from "@/lib/store/commandPaletteStore";
import { useByokStore } from "@/lib/store/byokStore";
import { getShellPaddingClass } from "../../layout/utils/shellNav";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ImageSectionHeader } from "./ImageSectionHeader";
import ImageLightbox from "./ImageLightbox";
import SettingsModal from "./SettingsModal";
import { StudioComposer } from "./StudioComposer";
import { StudioInspector } from "./StudioInspector";
import { StudioStage } from "./StudioStage";
import TemplateModal from "./TemplateModal";
import { useImageGenStudio } from "./hooks/useImageGenStudio";

export function ImageGenStudio() {
  const { data: session, status } = useSession();
  const isAuthed = status === "authenticated";
  const { theme: _theme } = useTheme();
  const studio = useImageGenStudio();
  const { t, fetchBatchQuota } = studio;

  const [mobileOpen, setMobileOpen] = useState(false);
  const [lightboxMounted, setLightboxMounted] = useState(false);
  const panelCollapsed = useLayoutStore((s) => s.panelCollapsedBySection.images);
  const togglePanel = useLayoutStore((s) => s.togglePanel);
  const openPalette = useCommandPaletteStore((s) => s.open);
  const router = useRouter();

  useEffect(() => {
    if (studio.lightboxIndex !== null) setLightboxMounted(true);
  }, [studio.lightboxIndex]);

  useEffect(() => {
    if (isAuthed) void fetchBatchQuota();
  }, [isAuthed, fetchBatchQuota]);

  useEffect(() => {
    if (status === "unauthenticated") void signIn();
  }, [status]);

  if (status === "loading") {
    return (
      <div className="h-dvh flex items-center justify-center bg-(--bg) text-(--text)">
        {t("loading")}
      </div>
    );
  }
  if (!isAuthed) return null;

  const effectiveSourceImg = studio.excludeActiveSource ? null : studio.activeImage;
  const activeSourceUrl = studio.excludeActiveSource
    ? null
    : studio.sourceHandoff?.url || effectiveSourceImg?.url || null;
  const hasActiveSource = Boolean(
    !studio.excludeActiveSource &&
    (studio.sourceHandoff?.storagePath ||
      effectiveSourceImg?.storagePath ||
      effectiveSourceImg?.url)
  );
  const reservedSlots =
    studio.mode === "layers" && studio.layersPreset === "visual_markup_cutout"
      ? 14
      : studio.mode === "edit_mask"
        ? (studio.maskActive || studio.maskController.hasMask ? 1 : 0) + (hasActiveSource ? 1 : 0)
        : studio.mode === "upscale" || studio.mode === "layers" || studio.mode === "perception"
          ? hasActiveSource
            ? 1
            : 0
          : 0;

  return (
    <div className="h-dvh w-screen text-(--text) overflow-hidden relative font-sans bg-(--surface) flex">
      <Sidebar
        conversations={studio.studioProjects}
        conversationsLabel={t("studioProjectsLabel")}
        selectedConversationId={studio.selectedConversationId}
        onSelectConversation={(id) => {
          studio.setSelectedConversationId(id);
          setMobileOpen(false);
        }}
        onNewChat={() => router.push("/")}
        sectionActionLabel={t("studioNewProject")}
        onSectionAction={() => void studio.handleCreateProject()}
        onDeleteConversation={studio.handleDeleteProject}
        onRenameChat={studio.handleRename}
        onLogout={() => {
          useByokStore.getState().reset();
          void signOut({ callbackUrl: "/auth/signin" });
        }}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        collapsed={panelCollapsed}
        onToggleCollapse={() => togglePanel("images")}
        onOpenCommandPalette={openPalette}
        session={session}
      />

      <div
        className={`flex-1 flex flex-col h-full min-w-0 transition-colors duration-150 relative z-10 pt-[calc(4.75rem+var(--sat,0px))] md:pt-0 ${getShellPaddingClass(panelCollapsed)} pr-[var(--sar,0px)]`}
      >
        <HeaderBar hideOnDesktop onToggleSidebar={() => setMobileOpen(true)} />
        <div className="flex items-center justify-between border-b border-(--line) bg-(--bg) pr-3 md:pr-5">
          <ImageSectionHeader className="border-b-0 flex-1 min-w-0" />
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => studio.setSettingsOpen(true)}
              aria-label={t("studioSettingsTitle")}
              title={t("studioSettingsTitle")}
              className="inline-flex items-center gap-1.5 rounded-full border border-(--line) bg-(--surface) px-3 py-1.5 text-xs font-medium text-(--text) hover:border-(--accent)"
            >
              <Key aria-hidden="true" className="h-3.5 w-3.5 text-(--accent)" />
              <span className="hidden sm:inline">{t("studioByokButton")}</span>
            </button>
            <button
              type="button"
              onClick={() => studio.setInspectorOpen(true)}
              aria-label={t("studioInspectorTitle")}
              className="lg:hidden inline-flex items-center gap-1.5 rounded-full border border-(--line) bg-(--surface) px-3 py-1.5 text-xs font-medium text-(--text) hover:border-(--accent)"
            >
              <SlidersHorizontal aria-hidden="true" className="h-3.5 w-3.5 text-(--accent)" />
              {t("studioInspectorShort")}
            </button>
          </div>
        </div>

        <div className="flex flex-1 min-h-0 w-full overflow-hidden">
          <div className="flex flex-1 flex-col min-w-0 min-h-0 bg-(--bg)">
            <StudioStage
              images={studio.generatedImages}
              activeImage={studio.activeImage}
              sourceHandoff={studio.excludeActiveSource ? null : studio.sourceHandoff}
              mode={studio.mode}
              layersPreset={studio.layersPreset}
              nb3Unlocked={studio.nb3Unlocked}
              generating={studio.generating}
              generatingLabel={studio.generatingLabel}
              maskController={studio.maskController}
              maskActive={studio.maskActive}
              markupActive={studio.markupActive}
              onToggleMaskActive={() => studio.setMaskActive((v) => !v)}
              onToggleMarkupActive={() => studio.setMarkupActive((v) => !v)}
              onMaskDimensionsReady={studio.setMaskDimensions}
              editLineage={studio.editLineage}
              continueEditTurn={studio.continueEditTurn}
              onToggleContinueEditTurn={() => studio.setContinueEditTurn((v) => !v)}
              onSelectThreadImage={(img) => studio.handleSelectImage(img)}
              onSelectImage={(img) => studio.handleSelectImage(img)}
              onOpenLightbox={(idx) => studio.setLightboxIndex(idx)}
              onSelectTemplate={studio.handleSelectTemplate}
              onSendToMode={studio.handleSendToMode}
              onVariation={studio.handleVariation}
              onToggleFavorite={studio.handleToggleFavorite}
              onDeleteRequest={studio.handleDeleteRequest}
            />

            <StudioComposer
              mode={studio.mode}
              layersPreset={studio.layersPreset}
              onModeChange={studio.setMode}
              model={studio.model}
              nb3Unlocked={studio.nb3Unlocked}
              onAspectRatioChange={studio.setAspectRatio}
              prompt={studio.prompt}
              onPromptChange={studio.setPrompt}
              negativePrompt={studio.negativePrompt}
              onNegativePromptChange={studio.setNegativePrompt}
              isEnhancerOn={studio.isEnhancerOn}
              onEnhancerToggle={() => studio.setIsEnhancerOn((v) => !v)}
              referenceImages={studio.referenceImages}
              onReferenceImagesChange={studio.setReferenceImages}
              hasActiveSourceImage={hasActiveSource}
              hasMarkupStroke={studio.maskController.hasMarkupStroke}
              reservedSlots={reservedSlots}
              sourcePreviewUrl={
                studio.excludeActiveSource
                  ? null
                  : studio.sourceHandoff?.url || (studio.mode !== "create" ? activeSourceUrl : null)
              }
              onClearSourceImage={hasActiveSource ? studio.clearActiveSource : undefined}
              promptHistory={studio.promptHistory}
              onClearHistory={studio.clearPromptHistory}
              generating={studio.generating}
              onSubmit={() => void studio.handleGenerate()}
            />
          </div>

          <StudioInspector
            mode={studio.mode}
            model={studio.model}
            onModelChange={studio.handleModelChange}
            nb3Unlocked={studio.nb3Unlocked}
            openUncensoredUnlocked={studio.openUncensoredUnlocked}
            onOpenSettings={() => studio.setSettingsOpen(true)}
            aspectRatio={studio.aspectRatio}
            onAspectRatioChange={studio.setAspectRatio}
            customDimensions={studio.customDimensions}
            onCustomDimensionsChange={studio.setCustomDimensions}
            resolution={studio.resolution}
            onResolutionChange={studio.setResolution}
            mimeType={studio.mimeType}
            onMimeTypeChange={studio.setMimeType}
            background={studio.background}
            onBackgroundChange={studio.handleBackgroundChange}
            thinkingLevel={studio.thinkingLevel}
            onThinkingLevelChange={studio.setThinkingLevel}
            searchTypes={studio.searchTypes}
            onToggleSearchType={studio.handleToggleSearchType}
            layersPreset={studio.layersPreset}
            onLayersPresetChange={studio.setLayersPreset}
            targetLayerCount={studio.targetLayerCount}
            onTargetLayerCountChange={studio.setTargetLayerCount}
            perceptionType={studio.perceptionType}
            onPerceptionTypeChange={studio.setPerceptionType}
            style={studio.style}
            onStyleChange={studio.setStyle}
            numberOfImages={studio.numberOfImages}
            onNumberOfImagesChange={studio.setNumberOfImages}
            batchQuota={studio.batchQuota}
            mobileOpen={studio.inspectorOpen}
            onMobileOpenChange={studio.setInspectorOpen}
          />
        </div>
      </div>

      <SettingsModal
        open={studio.settingsOpen}
        onOpenChange={studio.setSettingsOpen}
        onKeySaved={studio.refreshByokStatus}
      />

      <TemplateModal
        template={studio.templateModalTarget}
        open={!!studio.templateModalTarget}
        onOpenChange={(open) => !open && studio.setTemplateModalTarget(null)}
        onChoosePhoto={studio.handleTemplatePhoto}
      />

      {lightboxMounted && (
        <ImageLightbox
          images={studio.generatedImages}
          currentIndex={studio.lightboxIndex}
          onClose={() => studio.setLightboxIndex(null)}
          onNavigate={studio.setLightboxIndex}
          onRemix={(img) => {
            studio.setLightboxIndex(null);
            studio.handleRemix(img);
          }}
          onEdit={(img) => {
            studio.setLightboxIndex(null);
            studio.handleSendToMode(img, "edit_mask");
          }}
          onDelete={(id) => {
            studio.handleDeleteRequest(id);
            studio.setLightboxIndex(null);
          }}
        />
      )}

      <AlertDialog open={studio.showApiKeyWarning} onOpenChange={studio.setShowApiKeyWarning}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("studioApiKeyRequired")}</AlertDialogTitle>
            <AlertDialogDescription>{t("studioMissingApiKey")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => studio.setShowApiKeyWarning(false)}>
              {t("done")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!studio.showDeleteConfirm}
        onOpenChange={() => studio.setShowDeleteConfirm(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("galleryDeleteImage")}</AlertDialogTitle>
            <AlertDialogDescription>{t("studioDeleteConfirm")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={studio.handleDeleteConfirm}
              className="bg-(--danger) text-(--danger-foreground) hover:bg-(--danger-hover)"
            >
              {t("modalDeleteButton")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!studio.showError} onOpenChange={() => studio.setShowError(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("error")}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm text-(--muted)">
                <p>{studio.showError?.message}</p>
                {studio.showError?.suggestion && (
                  <p className="text-xs text-(--warning) bg-(--warning)/10 border border-(--warning)/20 rounded-lg px-3 py-2 mt-2">
                    {studio.showError.suggestion}
                  </p>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("done")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                studio.setShowError(null);
                void studio.handleGenerate();
              }}
              className="bg-(--accent) text-(--on-accent) hover:brightness-110"
            >
              {t("studioRetry")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!studio.showRenameModal}
        onOpenChange={(open) => !open && studio.setShowRenameModal(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("renameChat") || "Rename Project"}</AlertDialogTitle>
            <AlertDialogDescription className="sr-only">
              {t("renameChat") || "Rename Project"}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <input
            type="text"
            value={studio.renameValue}
            onChange={(e) => studio.setRenameValue(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && studio.confirmRename()}
            autoFocus
            aria-label={t("renameChat") || "Rename Project"}
            className="w-full px-4 py-3 rounded-lg bg-(--raised) border border-(--line) text-(--text) placeholder:text-(--muted) focus:outline-none focus:ring-2 focus:ring-(--ring)"
            placeholder={t("renameChat") || "Enter new name"}
          />
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel") || "Cancel"}</AlertDialogCancel>
            <AlertDialogAction onClick={studio.confirmRename} disabled={!studio.renameValue.trim()}>
              {t("save") || "Save"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
