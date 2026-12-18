"use client";

import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import {
  classifyStudioError,
  requestImageVariation,
  type StudioErrorDisplay,
} from "@/lib/features/image-gen/studioHelpers";
import { logger } from "@/lib/utils/logger";
import { toast } from "@/lib/store/toastStore";
import type { TranslationKey } from "@/lib/utils/translations";
import type { GeneratedImage, UseImageStudioActionsParams } from "./imageStudioTypes";

interface UseStudioItemActionsParams {
  generating: boolean;
  showDeleteConfirm: string | null;
  selectedConversationId: string | null;
  model: UseImageStudioActionsParams["model"];
  aspectRatio: string;
  generatingRef: MutableRefObject<boolean>;
  isUnmountedRef: MutableRefObject<boolean>;
  loadConversation: (id: string) => Promise<void>;
  refreshConversations: () => Promise<void>;
  setGenerating: Dispatch<SetStateAction<boolean>>;
  setGeneratingLabel: Dispatch<SetStateAction<string | null>>;
  setMobileTab: Dispatch<SetStateAction<"studio" | "results">>;
  setShowError: Dispatch<SetStateAction<StudioErrorDisplay | null>>;
  setShowDeleteConfirm: Dispatch<SetStateAction<string | null>>;
  t: (key: TranslationKey) => string;
}

export function useStudioItemActions({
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
}: UseStudioItemActionsParams) {
  const handleDeleteConfirm = useCallback(async () => {
    if (!showDeleteConfirm) return;
    try {
      const res = await fetch(`/api/messages/${encodeURIComponent(showDeleteConfirm)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (selectedConversationId) void loadConversation(selectedConversationId);
    } catch (e: unknown) {
      logger.error("Delete error:", e);
      toast.error(t("studioDeleteFailed"));
    } finally {
      if (!isUnmountedRef.current) setShowDeleteConfirm(null);
    }
  }, [
    showDeleteConfirm,
    selectedConversationId,
    isUnmountedRef,
    loadConversation,
    setShowDeleteConfirm,
    t,
  ]);

  const handleVariation = useCallback(
    async (image: GeneratedImage) => {
      if (generating || generatingRef.current || !selectedConversationId) return;
      generatingRef.current = true;
      const targetId = selectedConversationId;
      setGenerating(true);
      setMobileTab("results");
      setGeneratingLabel(t("studioCreatingVariation"));
      try {
        const json = await requestImageVariation({
          imageUrl: image.url,
          originalPrompt: image.prompt,
          conversationId: targetId,
          model,
          aspectRatio: image.aspectRatio || aspectRatio,
        });
        if (json.success && !isUnmountedRef.current) {
          await loadConversation(targetId);
          void refreshConversations();
        }
      } catch (error: unknown) {
        logger.error("Variation Error:", error);
        if (!isUnmountedRef.current) {
          setShowError(classifyStudioError(error instanceof Error ? error.message : "", t));
        }
      } finally {
        generatingRef.current = false;
        if (!isUnmountedRef.current) {
          setGenerating(false);
          setGeneratingLabel(null);
        }
      }
    },
    [
      generating,
      generatingRef,
      isUnmountedRef,
      selectedConversationId,
      model,
      aspectRatio,
      loadConversation,
      refreshConversations,
      setGenerating,
      setGeneratingLabel,
      setMobileTab,
      setShowError,
      t,
    ]
  );

  const handleToggleFavorite = useCallback(
    async (image: GeneratedImage) => {
      if (!image.id) return;
      try {
        const res = await fetch(`/api/messages/${encodeURIComponent(image.id)}/favorite`, {
          method: "PATCH",
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        if (selectedConversationId) await loadConversation(selectedConversationId);
      } catch (e: unknown) {
        logger.error("Favorite toggle error:", e);
        toast.error(t("studioFavoriteFailed"));
      }
    },
    [selectedConversationId, loadConversation, t]
  );

  return { handleDeleteConfirm, handleVariation, handleToggleFavorite };
}
