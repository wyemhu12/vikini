"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ActiveImageModelId,
  BatchQuotaInfo,
  CustomDimensions,
  ImageBackgroundMode,
  ImageOutputMime,
  ImageResolution,
  ImageThinkingLevel,
  LayersPreset,
  PerceptionType,
  SearchGroundingType,
  StudioMode,
} from "@/types/image-gen";
import {
  canUseNb3Features,
  canUseOpenUncensoredImageModels,
  DEFAULT_NB2_BACKUP_MODEL,
  resolveDefaultStudioModel,
  type ImageAccessContext,
  type StudioAspectRatio,
} from "@/lib/features/image-gen/modelCapabilities";
import {
  coerceStudioSettingsForAccess,
  isModeSupportsCustomDimensions,
} from "@/lib/features/image-gen/studioAccessPolicy";
import { useByokStore } from "@/lib/store/byokStore";

export function useStudioSettings() {
  const [mode, setMode] = useState<StudioMode>("create");
  const [prompt, setPrompt] = useState("");
  const [negativePrompt, setNegativePrompt] = useState("");
  const [model, setModel] = useState<ActiveImageModelId>(DEFAULT_NB2_BACKUP_MODEL);
  const hasUserSelectedModelRef = useRef(false);
  const [aspectRatio, setAspectRatio] = useState("1:1");
  const [customDimensions, setCustomDimensions] = useState<CustomDimensions | null>(null);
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
  const [markupActive, setMarkupActive] = useState(false);
  const [continueEditTurn, setContinueEditTurn] = useState(true);

  const hasByokKey = useByokStore((s) => s.configured);
  const byokLoaded = useByokStore((s) => s.loaded);
  const fetchByokStatus = useByokStore((s) => s.fetchStatus);
  const [quotaLoaded, setQuotaLoaded] = useState(false);
  const [batchQuota, setBatchQuota] = useState<BatchQuotaInfo>({
    rank: "basic",
    maxBatchSize: 2,
    quotas: { 2: { limit: 10, used: 0, remaining: 10 } },
  });

  const refreshByokStatus = useCallback(() => {
    void fetchByokStatus({ force: true });
  }, [fetchByokStatus]);

  useEffect(() => {
    void fetchByokStatus();
  }, [fetchByokStatus]);

  const accessCtx: ImageAccessContext = useMemo(
    () => ({
      rank: (batchQuota.rank || "basic") as ImageAccessContext["rank"],
      hasByokKey,
    }),
    [batchQuota.rank, hasByokKey]
  );
  const nb3Unlocked = useMemo(() => canUseNb3Features(accessCtx), [accessCtx]);
  const openUncensoredUnlocked = useMemo(
    () => canUseOpenUncensoredImageModels(accessCtx),
    [accessCtx]
  );
  const isElevatedRank = accessCtx.rank === "pro" || accessCtx.rank === "admin";
  const accessResolved = hasByokKey || (quotaLoaded && (isElevatedRank || byokLoaded));

  useEffect(() => {
    if (!accessResolved) {
      return;
    }
    if (!hasUserSelectedModelRef.current) {
      setModel(resolveDefaultStudioModel(accessCtx));
    }
  }, [accessCtx, accessResolved]);

  useEffect(() => {
    if (!accessResolved) {
      return;
    }
    const coerced = coerceStudioSettingsForAccess(
      {
        model,
        mode,
        aspectRatio: aspectRatio as StudioAspectRatio,
        resolution,
        mimeType,
        background,
        thinkingLevel,
        searchTypes,
        batchSize: numberOfImages,
        hasMaskOverlay: maskActive,
        customDimensions,
      },
      accessCtx,
      { userSelectedModel: hasUserSelectedModelRef.current }
    );
    if (coerced.model !== model) setModel(coerced.model);
    if (coerced.mode !== mode) setMode(coerced.mode);
    if (coerced.aspectRatio && coerced.aspectRatio !== aspectRatio) {
      setAspectRatio(coerced.aspectRatio);
    }
    if (coerced.resolution !== resolution) setResolution(coerced.resolution);
    if (coerced.mimeType !== mimeType) setMimeType(coerced.mimeType);
    if (coerced.background !== background) setBackground(coerced.background);
    if (coerced.thinkingLevel !== thinkingLevel) setThinkingLevel(coerced.thinkingLevel);
    if (coerced.batchSize !== numberOfImages) setNumberOfImages(coerced.batchSize);
    const searchChanged =
      coerced.searchTypes.length !== searchTypes.length ||
      coerced.searchTypes.some((s, i) => s !== searchTypes[i]);
    if (searchChanged) setSearchTypes([...coerced.searchTypes]);
    const nextDims = coerced.customDimensions ?? null;
    const dimsChanged =
      nextDims?.width !== customDimensions?.width || nextDims?.height !== customDimensions?.height;
    if (dimsChanged) setCustomDimensions(nextDims);
  }, [
    accessCtx,
    accessResolved,
    model,
    mode,
    aspectRatio,
    resolution,
    mimeType,
    background,
    thinkingLevel,
    searchTypes,
    numberOfImages,
    maskActive,
    customDimensions,
  ]);

  useEffect(() => {
    if (!isModeSupportsCustomDimensions(mode)) {
      setCustomDimensions(null);
    }
    if (mode !== "layers" || layersPreset !== "visual_markup_cutout") {
      setMarkupActive(false);
    }
  }, [layersPreset, mode]);

  const handleAspectRatioChange = useCallback((next: string) => {
    setAspectRatio(next);
    setCustomDimensions(null);
  }, []);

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

  return {
    mode,
    setMode,
    prompt,
    setPrompt,
    negativePrompt,
    setNegativePrompt,
    model,
    handleModelChange,
    accessCtx,
    nb3Unlocked,
    openUncensoredUnlocked,
    refreshByokStatus,
    aspectRatio,
    setAspectRatio: handleAspectRatioChange,
    customDimensions,
    setCustomDimensions,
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
    numberOfImages,
    setNumberOfImages,
    maskActive,
    setMaskActive,
    markupActive,
    setMarkupActive,
    continueEditTurn,
    setContinueEditTurn,
    batchQuota,
    setBatchQuota,
    quotaLoaded,
    setQuotaLoaded,
  };
}
