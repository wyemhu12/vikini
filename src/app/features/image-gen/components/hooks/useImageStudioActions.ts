"use client";

import { useCallback, useEffect, useRef } from "react";
import { VisualMarkupExportError } from "@/lib/features/image-gen/markupComposite";
import { getModeAllowsBatch } from "@/lib/features/image-gen/modelCapabilities";
import {
  ReferenceImageUploadError,
  buildFinalPrompt,
  canSubmitStudioMode,
  classifyStudioError,
  estimateGenerationSeconds,
  fetchStudioBatchQuota,
  readStoredApiKey,
  resolveApiKeyStorageKey,
} from "@/lib/features/image-gen/studioHelpers";
import { logger } from "@/lib/utils/logger";
import { toast } from "@/lib/store/toastStore";
import { formatDate } from "@/lib/utils/dateFormat";
import type { UseImageStudioActionsParams } from "./imageStudioTypes";
import { executeStudioGeneration } from "./studioActionExecution";
import { useStudioItemActions } from "./useStudioItemActions";

export type { UseImageStudioActionsParams };

export function useImageStudioActions(params: UseImageStudioActionsParams) {
  const {
    prompt,
    negativePrompt,
    model,
    mode = "create",
    aspectRatio,
    customDimensions,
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
    sourceImage,
    sourceStoragePathOverride,
    sourceHandoff,
    excludeActiveSource,
    continueEditTurn,
    hasMaskStroke,
    hasMarkupStroke,
    exportMaskFile,
    exportVisualMarkupFile,
    onEditMaskSuccess,
    onMarkupSuccess,
    onGenerationComplete,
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
  } = params;

  const genStartTimeRef = useRef<number>(0);
  const genTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const generatingRef = useRef(false);
  const isUnmountedRef = useRef(false);

  useEffect(() => {
    isUnmountedRef.current = false;
    return () => {
      isUnmountedRef.current = true;
      if (genTimerRef.current) {
        clearInterval(genTimerRef.current);
        genTimerRef.current = null;
      }
    };
  }, []);

  const fetchBatchQuota = useCallback(async () => {
    try {
      const quota = await fetchStudioBatchQuota((e) =>
        logger.warn("Failed to fetch batch quota:", e)
      );
      if (quota && !isUnmountedRef.current) {
        setBatchQuota(quota);
      }
    } finally {
      if (!isUnmountedRef.current) {
        setQuotaLoaded?.(true);
      }
    }
  }, [setBatchQuota, setQuotaLoaded]);

  const handleGenerate = useCallback(async () => {
    const effectiveSourceImage = excludeActiveSource ? null : sourceImage;
    const activeSourcePath = excludeActiveSource
      ? undefined
      : sourceHandoff?.storagePath ||
        sourceStoragePathOverride ||
        effectiveSourceImage?.storagePath;
    const totalInputs =
      (activeSourcePath || effectiveSourceImage?.url ? 1 : 0) + referenceImages.length;
    if (
      !canSubmitStudioMode({
        mode,
        prompt,
        inputImageCount: totalInputs,
        layersPreset,
        hasMarkupStroke,
      }) ||
      generatingRef.current
    ) {
      return;
    }

    const { storageKey, requiresUserKey } = resolveApiKeyStorageKey(model);
    const key = readStoredApiKey(storageKey);
    if (requiresUserKey && !key) {
      setShowApiKeyWarning(true);
      return;
    }

    generatingRef.current = true;
    let successCount = 0;
    let startedGeneration = false;
    const effectiveBatch = getModeAllowsBatch(mode) ? Math.max(1, numberOfImages) : 1;

    try {
      let targetId = selectedConversationId;
      if (!targetId) {
        const newProj = await createConversation({
          title: `${t("studioNewProject")} ${formatDate(new Date(), language === "vi" ? "vi-VN" : "en-GB")}`,
          model: "vikini-image-studio",
        });
        if (isUnmountedRef.current) return;
        if (newProj) {
          targetId = newProj.id;
          setSelectedConversationId(newProj.id);
        } else {
          setShowError({ message: t("studioCreateProjectFailed") });
          return;
        }
      }

      startedGeneration = true;
      setGenerating(true);
      setMobileTab("results");
      genStartTimeRef.current = Date.now();
      setGeneratingLabel(
        `${t("studioGenerating")} (~${estimateGenerationSeconds(model, effectiveBatch)}s)`
      );

      if (genTimerRef.current) clearInterval(genTimerRef.current);
      genTimerRef.current = setInterval(() => {
        if (isUnmountedRef.current) return;
        const elapsed = Math.round((Date.now() - genStartTimeRef.current) / 1000);
        setGeneratingLabel(`${t("studioGenerating")} (${elapsed}s)`);
      }, 1000);

      const finalPrompt = buildFinalPrompt(prompt, negativePrompt);
      const resolvedTargetId = targetId;

      const execResult = await executeStudioGeneration({
        mode,
        conversationId: resolvedTargetId,
        finalPrompt,
        apiKey: key,
        effectiveBatch,
        activeSourcePath,
        referenceImages,
        sourceImage: effectiveSourceImage,
        sourceHandoff: excludeActiveSource ? null : sourceHandoff,
        continueEditTurn,
        hasMaskStroke,
        exportMaskFile,
        exportVisualMarkupFile,
        onEditMaskSuccess,
        onMarkupSuccess,
        options: {
          model,
          aspectRatio,
          customDimensions,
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
        },
        isUnmounted: () => isUnmountedRef.current,
        onProgress: (current, total) =>
          setGeneratingLabel(
            t("studioGeneratingProgress")
              .replace("{current}", String(current))
              .replace("{total}", String(total))
          ),
        t,
      });
      successCount += execResult.successCount;

      if (successCount > 0 && !isUnmountedRef.current) {
        if (execResult.partialFailures && execResult.partialFailures > 0) {
          toast.warning(
            t("studioBatchPartialFailure")
              .replace("{created}", String(execResult.createdCount))
              .replace("{failed}", String(execResult.partialFailures))
          );
        } else if (execResult.upscaledCount > 1) {
          toast.success(
            t("studioBatchUpscaleDone").replace("{count}", String(execResult.upscaledCount))
          );
        }
        onGenerationComplete?.();
        await loadConversation(resolvedTargetId);
        void refreshConversations();
        if (prompt.trim()) addToPromptHistory(prompt);
      }
    } catch (error: unknown) {
      logger.error("Gen Error:", error);
      if (successCount === 0 && !isUnmountedRef.current) {
        if (error instanceof VisualMarkupExportError) {
          toast.error(t("studioMarkupExportFailed"));
        } else if (error instanceof ReferenceImageUploadError) {
          const uploadMsgKey =
            error.code === "UNSUPPORTED_MEDIA_TYPE"
              ? "studioRefUnsupportedType"
              : error.code === "PAYLOAD_TOO_LARGE"
                ? "studioRefFileTooLarge"
                : "studioRefUploadFailed";
          toast.error(t(uploadMsgKey));
        } else {
          setShowError(classifyStudioError(error instanceof Error ? error.message : "", t));
        }
      }
    } finally {
      if (genTimerRef.current) {
        clearInterval(genTimerRef.current);
        genTimerRef.current = null;
      }
      generatingRef.current = false;
      if (!isUnmountedRef.current) {
        setGenerating(false);
        setGeneratingLabel(null);
        if (startedGeneration && effectiveBatch > 1) void fetchBatchQuota();
      }
    }
  }, [
    prompt,
    negativePrompt,
    model,
    mode,
    aspectRatio,
    customDimensions,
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
    sourceImage,
    sourceStoragePathOverride,
    sourceHandoff,
    excludeActiveSource,
    continueEditTurn,
    hasMaskStroke,
    hasMarkupStroke,
    exportMaskFile,
    exportVisualMarkupFile,
    onEditMaskSuccess,
    onMarkupSuccess,
    onGenerationComplete,
    selectedConversationId,
    createConversation,
    loadConversation,
    refreshConversations,
    fetchBatchQuota,
    addToPromptHistory,
    setSelectedConversationId,
    setGenerating,
    setGeneratingLabel,
    setMobileTab,
    setShowApiKeyWarning,
    setShowError,
    t,
    language,
  ]);

  const itemActions = useStudioItemActions({
    generating,
    showDeleteConfirm,
    selectedConversationId,
    model,
    aspectRatio,
    generatingRef,
    isUnmountedRef,
    loadConversation,
    refreshConversations,
    setGenerating,
    setGeneratingLabel,
    setMobileTab,
    setShowError,
    setShowDeleteConfirm,
    t,
  });

  return { fetchBatchQuota, handleGenerate, ...itemActions };
}
