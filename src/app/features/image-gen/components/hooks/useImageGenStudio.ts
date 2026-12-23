"use client";

import { useState, useMemo, useEffect, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import type { StudioImageRecord as GeneratedImage, StudioMode } from "@/types/image-gen";
import { buildEditLineageChain } from "@/lib/features/image-gen/editThreadHelpers";
import {
  IMAGE_MODEL_CAPABILITIES,
  isModeSupportedByModel,
  resolveDefaultStudioModel,
  STUDIO_MODES,
  type LayersPreset,
} from "@/lib/features/image-gen/modelCapabilities";
import {
  getAcceptedStudioMimeTypes,
  resolveStudioFileMime,
} from "@/lib/features/image-gen/studioMediaValidation";
import type { ImageTemplate } from "@/lib/features/image-gen/templates";
import { toast } from "@/lib/store/toastStore";
import { useConversation } from "../../../chat/hooks/useConversation";
import { useLanguage } from "../../../chat/hooks/useLanguage";
import {
  mapMessagesToGeneratedImages,
  type StudioErrorDisplay,
} from "@/lib/features/image-gen/studioHelpers";
import { usePromptHistory } from "./usePromptHistory";
import { useMaskCanvas } from "./useMaskCanvas";
import { useImageStudioActions } from "./useImageStudioActions";
import { useStudioSettings } from "./useStudioSettings";
import { useStudioProjects } from "./useStudioProjects";

const VALID_MODES = new Set<string>(STUDIO_MODES);

export function useImageGenStudio() {
  const { t, language } = useLanguage();
  const {
    conversations,
    selectedConversationId,
    setSelectedConversationId,
    createConversation,
    loadConversation,
    deleteConversation,
    renameConversation,
    messages,
    refreshConversations,
  } = useConversation();

  const settings = useStudioSettings();
  const { setBatchQuota, setQuotaLoaded, ...publicSettings } = settings;
  const projects = useStudioProjects({
    conversations,
    createConversation,
    renameConversation,
    deleteConversation,
    setSelectedConversationId,
    t,
  });

  const [generating, setGenerating] = useState(false);
  const [mobileTab, setMobileTab] = useState<"studio" | "results">("studio");
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showApiKeyWarning, setShowApiKeyWarning] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<string | null>(null);
  const [showError, setShowError] = useState<StudioErrorDisplay | null>(null);
  const [generatingLabel, setGeneratingLabel] = useState<string | null>(null);

  const [activeImageId, setActiveImageId] = useState<string | null>(null);
  const [sourceHandoff, setSourceHandoff] = useState<{
    storagePath: string;
    url: string;
    interactionId?: string;
  } | null>(null);
  const [referenceImages, setReferenceImages] = useState<File[]>([]);
  const [excludeActiveSource, setExcludeActiveSource] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [templateModalTarget, setTemplateModalTarget] = useState<ImageTemplate | null>(null);
  const [maskDimensions, setMaskDimensions] = useState<{ width: number; height: number } | null>(
    null
  );
  const maskController = useMaskCanvas();

  const {
    setPrompt,
    setMode,
    handleModelChange,
    setLayersPreset,
    setAspectRatio,
    setStyle,
    setIsEnhancerOn,
    setMaskActive,
    setMarkupActive,
    accessCtx,
  } = settings;
  const searchParams = useSearchParams();
  useEffect(() => {
    const promptParam = searchParams.get("prompt");
    if (promptParam) setPrompt(promptParam);
    const projectIdParam = searchParams.get("projectId");
    if (projectIdParam) setSelectedConversationId(projectIdParam);
    const modeParam = searchParams.get("mode");
    if (modeParam && VALID_MODES.has(modeParam)) setMode(modeParam as StudioMode);
    const srcPath = searchParams.get("sourceStoragePath");
    const srcUrl = searchParams.get("sourceUrl");
    if (srcPath && srcUrl) {
      setSourceHandoff({
        storagePath: srcPath,
        url: srcUrl,
        interactionId: searchParams.get("interactionId") || undefined,
      });
    }
  }, [searchParams, setMode, setPrompt, setSelectedConversationId]);

  const generatedImages = useMemo(() => mapMessagesToGeneratedImages(messages), [messages]);
  const activeImage = useMemo(() => {
    if (generatedImages.length === 0) return null;
    if (activeImageId) {
      const found = generatedImages.find((img) => img.id === activeImageId);
      if (found) return found;
    }
    return generatedImages[0];
  }, [activeImageId, generatedImages]);

  const editLineage = useMemo(
    () => buildEditLineageChain(generatedImages, activeImage?.id),
    [activeImage?.id, generatedImages]
  );

  useEffect(() => {
    setExcludeActiveSource(false);
    if (selectedConversationId) void loadConversation(selectedConversationId);
  }, [selectedConversationId, loadConversation]);

  useEffect(() => {
    const allowed = new Set<string>(getAcceptedStudioMimeTypes(settings.model, settings.mode));
    setReferenceImages((prev) => {
      if (prev.length === 0) return prev;
      const kept = prev.filter((f) => allowed.has(resolveStudioFileMime(f)));
      if (kept.length !== prev.length) {
        toast.info(t("studioRefFilteredUnsupported"));
        return kept;
      }
      return prev;
    });
  }, [settings.mode, settings.model, t]);

  const { promptHistory, addToPromptHistory, clearPromptHistory, restorePromptHistory } =
    usePromptHistory();

  const handleClearPromptHistory = useCallback(() => {
    const previous = clearPromptHistory();
    if (previous.length === 0) return;
    toast.info(t("studioPromptHistoryCleared"), {
      action: {
        label: t("undo"),
        onClick: () => restorePromptHistory(previous),
      },
    });
  }, [clearPromptHistory, restorePromptHistory, t]);

  const resetCanvasOverlays = useCallback(
    (nextMask = false) => {
      maskController.clearMask();
      setMaskActive(nextMask);
      setMarkupActive(false);
    },
    [maskController, setMaskActive, setMarkupActive]
  );

  const clearMaskAndMarkup = useCallback(() => resetCanvasOverlays(false), [resetCanvasOverlays]);

  const handleModeChange = useCallback(
    (nextMode: StudioMode) => {
      setMode(nextMode);
      resetCanvasOverlays(false);
    },
    [resetCanvasOverlays, setMode]
  );

  const handleLayersPresetChange = useCallback(
    (nextPreset: LayersPreset) => {
      setLayersPreset(nextPreset);
      resetCanvasOverlays(false);
    },
    [resetCanvasOverlays, setLayersPreset]
  );

  const {
    fetchBatchQuota,
    handleGenerate,
    handleDeleteConfirm,
    handleVariation,
    handleToggleFavorite,
  } = useImageStudioActions({
    prompt: settings.prompt,
    negativePrompt: settings.negativePrompt,
    model: settings.model,
    mode: settings.mode,
    aspectRatio: settings.aspectRatio,
    customDimensions: settings.customDimensions,
    resolution: settings.resolution,
    mimeType: settings.mimeType,
    background: settings.background,
    thinkingLevel: settings.thinkingLevel,
    searchTypes: settings.searchTypes,
    layersPreset: settings.layersPreset,
    targetLayerCount: settings.targetLayerCount,
    perceptionType: settings.perceptionType,
    style: settings.style,
    isEnhancerOn: settings.isEnhancerOn,
    numberOfImages: settings.numberOfImages,
    referenceImages,
    sourceImage: activeImage,
    sourceStoragePathOverride: sourceHandoff?.storagePath,
    sourceHandoff,
    excludeActiveSource,
    continueEditTurn: settings.continueEditTurn,
    hasMaskStroke: maskController.hasMask,
    hasMarkupStroke: maskController.hasMarkupStroke,
    exportMaskFile: () =>
      maskController.exportBinaryMaskFile(
        maskDimensions?.width ?? 1024,
        maskDimensions?.height ?? 1024
      ),
    exportVisualMarkupFile: maskController.exportVisualMarkupFile,
    onEditMaskSuccess: clearMaskAndMarkup,
    onMarkupSuccess: clearMaskAndMarkup,
    onGenerationComplete: () => setSourceHandoff(null),
    generating,
    showDeleteConfirm,
    selectedConversationId,
    language,
    t,
    createConversation,
    loadConversation,
    refreshConversations,
    setSelectedConversationId,
    setGenerating,
    setGeneratingLabel,
    setMobileTab,
    setShowApiKeyWarning,
    setShowError,
    setShowDeleteConfirm,
    setBatchQuota,
    setQuotaLoaded,
    addToPromptHistory,
  });

  const handleSelectImage = useCallback(
    (image: GeneratedImage) => {
      if (image.id) setActiveImageId(image.id);
      setSourceHandoff(null);
      setExcludeActiveSource(false);
      resetCanvasOverlays(false);
    },
    [resetCanvasOverlays]
  );

  const handleSendToMode = useCallback(
    (image: GeneratedImage, targetMode: StudioMode) => {
      if (image.id) setActiveImageId(image.id);
      if (image.storagePath && image.url) {
        setSourceHandoff({
          storagePath: image.storagePath,
          url: image.url,
          interactionId: image.interactionId,
        });
      }
      if (!isModeSupportedByModel(settings.model, targetMode)) {
        handleModelChange(resolveDefaultStudioModel(accessCtx));
      }
      setExcludeActiveSource(false);
      setMode(targetMode);
      resetCanvasOverlays(targetMode === "edit_mask");
    },
    [accessCtx, handleModelChange, resetCanvasOverlays, setMode, settings.model]
  );

  const handleRemix = useCallback(
    (image: GeneratedImage) => {
      setPrompt(image.prompt);
      if (image.aspectRatio) setAspectRatio(image.aspectRatio);
      if (image.style) setStyle(image.style);
      if (image.enhancer !== undefined) setIsEnhancerOn(image.enhancer);
      setMode("create");
    },
    [setAspectRatio, setIsEnhancerOn, setMode, setPrompt, setStyle]
  );

  const handleSelectTemplate = useCallback(
    (template: ImageTemplate) => {
      if (template.requiresPhoto) {
        setTemplateModalTarget(template);
      } else {
        setPrompt(template.prompt);
        if (template.style && template.style !== "none") setStyle(template.style);
      }
    },
    [setPrompt, setStyle]
  );

  const handleTemplatePhoto = useCallback(
    (template: ImageTemplate, file: File) => {
      setPrompt(template.prompt);
      if (template.style && template.style !== "none") setStyle(template.style);
      if (IMAGE_MODEL_CAPABILITIES[settings.model].maxReferenceImages === 0) {
        handleModelChange(resolveDefaultStudioModel(accessCtx));
        toast.info(t("studioOpenUncensoredNoRefs"));
      }
      setReferenceImages([file]);
      setTemplateModalTarget(null);
    },
    [accessCtx, handleModelChange, setPrompt, setStyle, settings.model, t]
  );

  return {
    t,
    language,
    generatedImages,
    activeImage,
    selectedConversationId,
    setSelectedConversationId,
    ...publicSettings,
    setMode: handleModeChange,
    setLayersPreset: handleLayersPresetChange,
    ...projects,
    editLineage,
    excludeActiveSource,
    clearActiveSource: () => {
      setSourceHandoff(null);
      setExcludeActiveSource(true);
    },
    generating,
    mobileTab,
    setMobileTab,
    inspectorOpen,
    setInspectorOpen,
    settingsOpen,
    setSettingsOpen,
    generatingLabel,
    showApiKeyWarning,
    setShowApiKeyWarning,
    showDeleteConfirm,
    setShowDeleteConfirm,
    showError,
    setShowError,
    referenceImages,
    setReferenceImages,
    sourceHandoff,
    clearSourceHandoff: () => setSourceHandoff(null),
    lightboxIndex,
    setLightboxIndex,
    templateModalTarget,
    setTemplateModalTarget,
    promptHistory,
    clearPromptHistory: handleClearPromptHistory,
    maskController,
    setMaskDimensions,
    handleGenerate,
    handleSelectImage,
    handleSendToMode,
    handleRemix,
    handleSelectTemplate,
    handleTemplatePhoto,
    handleDeleteRequest: (id: string) => setShowDeleteConfirm(id),
    handleDeleteConfirm,
    handleVariation,
    handleToggleFavorite,
    fetchBatchQuota,
  };
}
