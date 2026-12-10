"use client";

import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { useSearchParams } from "next/navigation";
import type {
  ActiveImageModelId,
  BatchQuotaInfo,
  ImageBackgroundMode,
  ImageOutputMime,
  ImageResolution,
  ImageThinkingLevel,
  LayersPreset,
  PerceptionType,
  SearchGroundingType,
  StudioImageRecord as GeneratedImage,
  StudioMode,
} from "@/types/image-gen";
import {
  canUseNb3Features,
  coerceStudioSettingsForAccess,
  DEFAULT_NB2_BACKUP_MODEL,
  resolveDefaultStudioModel,
  STUDIO_MODES,
  type ImageAccessContext,
} from "@/lib/features/image-gen/modelCapabilities";
import type { ImageTemplate } from "@/lib/features/image-gen/templates";
import { useConversation, type FrontendConversation } from "../../../chat/hooks/useConversation";
import { useLanguage } from "../../../chat/hooks/useLanguage";
import { confirm } from "@/lib/store/confirmStore";
import {
  mapMessagesToGeneratedImages,
  readStoredApiKey,
  type StudioErrorDisplay,
} from "@/lib/features/image-gen/studioHelpers";
import { usePromptHistory } from "./usePromptHistory";
import { useMaskCanvas } from "./useMaskCanvas";
import { useImageStudioActions } from "./useImageStudioActions";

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

  const studioProjects = useMemo(
    () =>
      (conversations || []).filter((c: FrontendConversation) => c.model === "vikini-image-studio"),
    [conversations]
  );

  const [mode, setMode] = useState<StudioMode>("create");
  const [prompt, setPrompt] = useState("");
  const [negativePrompt, setNegativePrompt] = useState("");
  const [model, setModel] = useState<ActiveImageModelId>(DEFAULT_NB2_BACKUP_MODEL);
  const hasUserSelectedModelRef = useRef(false);
  const [aspectRatio, setAspectRatio] = useState("1:1");
  const [resolution, setResolution] = useState<ImageResolution>("1K");
  const [mimeType, setMimeType] = useState<ImageOutputMime>("image/png");
  const [background, setBackground] = useState<ImageBackgroundMode>("auto");
  const [thinkingLevel, setThinkingLevel] = useState<ImageThinkingLevel>("medium");
  const [searchTypes, setSearchTypes] = useState<SearchGroundingType[]>([]);
  const [layersPreset, setLayersPreset] = useState<LayersPreset>("decompose");
  const [targetLayerCount, setTargetLayerCount] = useState(4);
  const [perceptionType, setPerceptionType] = useState<PerceptionType>("segmentation");
  const [style, setStyle] = useState("none");
  const [isEnhancerOn, setIsEnhancerOn] = useState(false);
  const [numberOfImages, setNumberOfImages] = useState(1);
  const [maskActive, setMaskActive] = useState(false);

  const [hasByokKey, setHasByokKey] = useState(false);
  const [batchQuota, setBatchQuota] = useState<BatchQuotaInfo>({
    rank: "basic",
    maxBatchSize: 2,
    quotas: { 2: { limit: 10, used: 0, remaining: 10 } },
  });
  const refreshByokStatus = useCallback(() => {
    setHasByokKey(readStoredApiKey("vikini-gemini-key").trim().length > 0);
  }, []);
  useEffect(() => {
    refreshByokStatus();
  }, [refreshByokStatus]);

  const accessCtx: ImageAccessContext = useMemo(
    () => ({
      rank: (batchQuota.rank || "basic") as ImageAccessContext["rank"],
      hasByokKey,
    }),
    [batchQuota.rank, hasByokKey]
  );
  const nb3Unlocked = useMemo(() => canUseNb3Features(accessCtx), [accessCtx]);

  useEffect(() => {
    if (!hasUserSelectedModelRef.current) {
      setModel(resolveDefaultStudioModel(accessCtx));
    }
  }, [accessCtx]);

  useEffect(() => {
    const coerced = coerceStudioSettingsForAccess(
      {
        model,
        mode,
        resolution,
        mimeType,
        background,
        thinkingLevel,
        searchTypes,
        batchSize: numberOfImages,
        hasMaskOverlay: maskActive,
      },
      accessCtx,
      { userSelectedModel: hasUserSelectedModelRef.current }
    );
    if (coerced.model !== model) setModel(coerced.model);
    if (coerced.mode !== mode) setMode(coerced.mode);
    if (coerced.resolution !== resolution) setResolution(coerced.resolution);
    if (coerced.mimeType !== mimeType) setMimeType(coerced.mimeType);
    if (coerced.background !== background) setBackground(coerced.background);
    if (coerced.thinkingLevel !== thinkingLevel) setThinkingLevel(coerced.thinkingLevel);
    if (coerced.batchSize !== numberOfImages) setNumberOfImages(coerced.batchSize);
  }, [
    accessCtx,
    model,
    mode,
    resolution,
    mimeType,
    background,
    thinkingLevel,
    searchTypes,
    numberOfImages,
    maskActive,
  ]);

  const [generating, setGenerating] = useState(false);
  const [mobileTab, setMobileTab] = useState<"studio" | "results">("studio");
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showApiKeyWarning, setShowApiKeyWarning] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<string | null>(null);
  const [showError, setShowError] = useState<StudioErrorDisplay | null>(null);
  const [showRenameModal, setShowRenameModal] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [generatingLabel, setGeneratingLabel] = useState<string | null>(null);

  const [activeImageId, setActiveImageId] = useState<string | null>(null);
  const [sourceHandoff, setSourceHandoff] = useState<{
    storagePath: string;
    url: string;
    interactionId?: string;
  } | null>(null);
  const [referenceImages, setReferenceImages] = useState<File[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [templateModalTarget, setTemplateModalTarget] = useState<ImageTemplate | null>(null);
  const [maskDimensions, setMaskDimensions] = useState<{ width: number; height: number } | null>(
    null
  );
  const maskController = useMaskCanvas();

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
  }, [searchParams, setSelectedConversationId]);

  const generatedImages = useMemo(() => mapMessagesToGeneratedImages(messages), [messages]);
  const activeImage = useMemo(() => {
    if (generatedImages.length === 0) return null;
    if (activeImageId) {
      const found = generatedImages.find((img) => img.id === activeImageId);
      if (found) return found;
    }
    return generatedImages[0];
  }, [activeImageId, generatedImages]);

  useEffect(() => {
    if (selectedConversationId) void loadConversation(selectedConversationId);
  }, [selectedConversationId, loadConversation]);

  const { promptHistory, addToPromptHistory, clearPromptHistory } = usePromptHistory();

  const handleEditMaskSuccess = useCallback(() => {
    maskController.clearMask();
    setMaskActive(false);
  }, [maskController]);

  const {
    fetchBatchQuota,
    handleGenerate,
    handleDeleteConfirm,
    handleVariation,
    handleToggleFavorite,
  } = useImageStudioActions({
    prompt,
    negativePrompt,
    model,
    mode,
    aspectRatio,
    resolution,
    mimeType,
    background,
    thinkingLevel,
    searchTypes,
    layersPreset,
    targetLayerCount,
    perceptionType,
    style,
    isEnhancerOn,
    numberOfImages,
    referenceImages,
    sourceImage: activeImage,
    sourceStoragePathOverride: sourceHandoff?.storagePath,
    hasMaskStroke: maskController.hasMask,
    exportMaskFile: () =>
      maskController.exportBinaryMaskFile(
        maskDimensions?.width ?? 1024,
        maskDimensions?.height ?? 1024
      ),
    onEditMaskSuccess: handleEditMaskSuccess,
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
    addToPromptHistory,
  });

  const handleModelChange = useCallback((next: ActiveImageModelId) => {
    hasUserSelectedModelRef.current = true;
    setModel(next);
  }, []);

  const handleBackgroundChange = useCallback((next: ImageBackgroundMode) => {
    setBackground(next);
    if (next === "transparent") setMimeType("image/png");
  }, []);

  const handleToggleSearchType = useCallback((gt: SearchGroundingType) => {
    setSearchTypes((prev) => (prev.includes(gt) ? prev.filter((x) => x !== gt) : [...prev, gt]));
  }, []);

  const handleCreateProject = useCallback(async () => {
    const newProj = await createConversation({
      title: t("studioNewProject"),
      model: "vikini-image-studio",
    });
    if (newProj) setSelectedConversationId(newProj.id);
    return newProj;
  }, [createConversation, t, setSelectedConversationId]);

  const handleSelectImage = useCallback(
    (image: GeneratedImage) => {
      if (image.id) setActiveImageId(image.id);
      setSourceHandoff(null);
      maskController.clearMask();
      setMaskActive(false);
    },
    [maskController]
  );

  const handleSendToMode = useCallback((image: GeneratedImage, targetMode: StudioMode) => {
    if (image.id) setActiveImageId(image.id);
    if (image.storagePath && image.url) {
      setSourceHandoff({
        storagePath: image.storagePath,
        url: image.url,
        interactionId: image.interactionId,
      });
    }
    setMode(targetMode);
    if (targetMode === "edit_mask") setMaskActive(true);
  }, []);

  const handleRemix = useCallback((image: GeneratedImage) => {
    setPrompt(image.prompt);
    if (image.aspectRatio) setAspectRatio(image.aspectRatio);
    if (image.style) setStyle(image.style);
    if (image.enhancer !== undefined) setIsEnhancerOn(image.enhancer);
    setMode("create");
  }, []);

  const handleSelectTemplate = useCallback((template: ImageTemplate) => {
    if (template.requiresPhoto) {
      setTemplateModalTarget(template);
    } else {
      setPrompt(template.prompt);
      if (template.style && template.style !== "none") setStyle(template.style);
    }
  }, []);

  const handleTemplatePhoto = useCallback((template: ImageTemplate, file: File) => {
    setPrompt(template.prompt);
    if (template.style && template.style !== "none") setStyle(template.style);
    setReferenceImages([file]);
    setTemplateModalTarget(null);
  }, []);

  const handleRename = useCallback(
    (id: string) => {
      const current = studioProjects.find((p: FrontendConversation) => p.id === id);
      setRenameValue(current?.title || "");
      setShowRenameModal(id);
    },
    [studioProjects]
  );

  const confirmRename = useCallback(async () => {
    if (!showRenameModal || !renameValue.trim()) return;
    void renameConversation(showRenameModal, renameValue.trim());
    setShowRenameModal(null);
    setRenameValue("");
  }, [showRenameModal, renameValue, renameConversation]);

  const handleDeleteProject = useCallback(
    async (id: string) => {
      const ok = await confirm({
        title: t("studioDeleteProjectTitle") || "Delete this project?",
        description:
          t("studioDeleteProjectDesc") ||
          "All generated images in this project will be permanently deleted.",
        variant: "danger",
        confirmLabel: t("modalDeleteButton") || "Delete",
        cancelLabel: t("cancel") || "Cancel",
      });
      if (ok) void deleteConversation(id);
    },
    [t, deleteConversation]
  );

  return {
    t,
    language,
    studioProjects,
    generatedImages,
    activeImage,
    selectedConversationId,
    setSelectedConversationId,
    mode,
    setMode,
    prompt,
    setPrompt,
    negativePrompt,
    setNegativePrompt,
    model,
    handleModelChange,
    nb3Unlocked,
    refreshByokStatus,
    aspectRatio,
    setAspectRatio,
    resolution,
    setResolution,
    mimeType,
    setMimeType,
    background,
    handleBackgroundChange,
    thinkingLevel,
    setThinkingLevel,
    searchTypes,
    handleToggleSearchType,
    layersPreset,
    setLayersPreset,
    targetLayerCount,
    setTargetLayerCount,
    perceptionType,
    setPerceptionType,
    style,
    setStyle,
    isEnhancerOn,
    setIsEnhancerOn,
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
    showRenameModal,
    setShowRenameModal,
    renameValue,
    setRenameValue,
    referenceImages,
    setReferenceImages,
    sourceHandoff,
    clearSourceHandoff: () => setSourceHandoff(null),
    lightboxIndex,
    setLightboxIndex,
    templateModalTarget,
    setTemplateModalTarget,
    numberOfImages,
    setNumberOfImages,
    batchQuota,
    promptHistory,
    clearPromptHistory,
    maskController,
    maskActive,
    setMaskActive,
    setMaskDimensions,
    handleCreateProject,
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
    handleRename,
    confirmRename,
    handleDeleteProject,
    fetchBatchQuota,
  };
}
