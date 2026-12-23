"use client";

import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { toast } from "@/lib/store/toastStore";
import { useByokStore } from "@/lib/store/byokStore";
import {
  canSelectImageModel,
  coerceSelectableStudioModel,
  DEFAULT_NB2_BACKUP_MODEL,
  isActiveImageModelId,
  resolveDefaultStudioModel,
  resolveRetiredImageModelReplacement,
  type ActiveImageModelId,
  type ImageAccessContext,
} from "@/lib/features/image-gen/modelCapabilities";
import { ImageGenOptions } from "@/lib/features/image-gen/core/types";
import { parseImageApiResponse } from "@/lib/features/image-gen/studioHelpers";
import { logger } from "@/lib/utils/logger";
import type { TranslationKey } from "@/lib/utils/translations";

/** Conversation object returned from create */
interface ConversationResult {
  id: string;
  title?: string;
  model?: string;
}

/** Image message with meta data */
interface ImageMessage {
  id?: string;
  role: string;
  content: string;
  meta?: {
    type?: string;
    prompt?: string;
    imageUrl?: string;
    originalOptions?: {
      model?: string;
      [key: string]: unknown;
    };
  };
}

interface UseImageGenControllerProps {
  selectedConversationId: string | null;
  createConversation: (options?: {
    onBeforeActivate?: (conversationId: string) => boolean | void;
  }) => Promise<ConversationResult | null>;
  setSelectedConversationIdAndUrl: (id: string | null) => void;
  currentModel: string;
  isAuthed?: boolean;
  userRank?: ImageAccessContext["rank"];
  t: (key: TranslationKey) => string;
  onSuccess?: (conversationId: string) => void; // Callback to refresh messages after generation
  onBeforeConversationActivate?: (conversationId: string) => boolean | void;
}

export function useImageGenController({
  selectedConversationId,
  createConversation,
  setSelectedConversationIdAndUrl,
  currentModel,
  isAuthed = false,
  userRank = "basic",
  t,
  onSuccess,
  onBeforeConversationActivate,
}: UseImageGenControllerProps) {
  const [lastGeneratedImage, setLastGeneratedImage] = useState<{
    url: string;
    prompt: string;
  } | null>(null);

  const [showEditImageModal, setShowEditImageModal] = useState(false);
  const [editingImagePrompt, setEditingImagePrompt] = useState("");
  const editingImageModelRef = useRef<ActiveImageModelId | undefined>(undefined);
  const hasUserSelectedModelRef = useRef(false);
  const [selectedImageModel, setSelectedImageModelState] =
    useState<ActiveImageModelId>(DEFAULT_NB2_BACKUP_MODEL);

  const hasByokKey = useByokStore((s) => s.configured);
  const fetchByokStatus = useByokStore((s) => s.fetchStatus);

  useEffect(() => {
    if (isAuthed) {
      void fetchByokStatus();
    }
  }, [isAuthed, fetchByokStatus]);

  const imageAccessCtx: ImageAccessContext = useMemo(
    () => ({
      rank: userRank,
      hasByokKey,
    }),
    [userRank, hasByokKey]
  );

  useEffect(() => {
    if (!hasUserSelectedModelRef.current) {
      setSelectedImageModelState(resolveDefaultStudioModel(imageAccessCtx));
      return;
    }
    setSelectedImageModelState((prev) =>
      canSelectImageModel(prev, imageAccessCtx) ? prev : resolveDefaultStudioModel(imageAccessCtx)
    );
  }, [imageAccessCtx]);

  const setSelectedImageModel = useCallback(
    (nextModel: ActiveImageModelId) => {
      if (!canSelectImageModel(nextModel, imageAccessCtx)) return;
      hasUserSelectedModelRef.current = true;
      setSelectedImageModelState(nextModel);
    },
    [imageAccessCtx]
  );
  const onSuccessRef = useRef(onSuccess);
  const isUnmountedRef = useRef(false);
  const navigationEpochRef = useRef(0);
  const pendingCreatedIdRef = useRef<string | null>(null);
  const onBeforeActivateRef = useRef(onBeforeConversationActivate);

  useEffect(() => {
    onSuccessRef.current = onSuccess;
  }, [onSuccess]);

  useEffect(() => {
    onBeforeActivateRef.current = onBeforeConversationActivate;
  }, [onBeforeConversationActivate]);

  useEffect(() => {
    isUnmountedRef.current = false;
    return () => {
      isUnmountedRef.current = true;
      navigationEpochRef.current += 1;
      pendingCreatedIdRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (selectedConversationId && selectedConversationId === pendingCreatedIdRef.current) {
      pendingCreatedIdRef.current = null;
      return;
    }
    navigationEpochRef.current += 1;
    pendingCreatedIdRef.current = null;
    setLastGeneratedImage(null);
  }, [selectedConversationId]);

  const handleImageGen = useCallback(
    async (prompt: string, options?: ImageGenOptions) => {
      if (!prompt.trim()) return;

      setLastGeneratedImage({ url: "", prompt });
      let genEpoch = navigationEpochRef.current;

      try {
        let convId = selectedConversationId;
        if (!convId) {
          const startEpoch = ++navigationEpochRef.current;
          genEpoch = startEpoch;
          pendingCreatedIdRef.current = null;
          let activatedEarly = false;
          let activationRejected = false;
          const newConv = await createConversation({
            onBeforeActivate: (newId: string) => {
              if (isUnmountedRef.current || navigationEpochRef.current !== startEpoch) {
                activationRejected = true;
                return false;
              }
              if (onBeforeActivateRef.current?.(newId) === false) {
                activationRejected = true;
                return false;
              }
              pendingCreatedIdRef.current = newId;
              activatedEarly = true;
              return true;
            },
          });
          if (
            activationRejected ||
            isUnmountedRef.current ||
            navigationEpochRef.current !== startEpoch
          ) {
            if (!isUnmountedRef.current) setLastGeneratedImage(null);
            return false;
          }
          convId = newConv?.id || null;
          if (convId) {
            if (!activatedEarly) {
              if (onBeforeActivateRef.current?.(convId) === false) {
                if (!isUnmountedRef.current) setLastGeneratedImage(null);
                return false;
              }
              pendingCreatedIdRef.current = convId;
            }
            setSelectedConversationIdAndUrl(convId);
          }
        }

        if (!convId) {
          throw new Error("Failed to create conversation");
        }

        const targetModel = coerceSelectableStudioModel(
          options?.model ?? selectedImageModel,
          imageAccessCtx
        );

        const response = await fetch("/api/generate-image", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt,
            conversationId: convId,
            options: {
              ...options,
              model: targetModel,
              enhancerModel: options?.enhancer ? currentModel : undefined,
            },
          }),
        });

        const data = await parseImageApiResponse(
          response,
          t("studioGenerateFailed"),
          t("studioErrorTimeout")
        );

        if (isUnmountedRef.current || navigationEpochRef.current !== genEpoch) {
          return false;
        }

        const responseData =
          data.data && typeof data.data === "object"
            ? (data.data as { imageUrl?: string })
            : undefined;

        // API returns { success: true, data: { message, imageUrl } }
        if (data.success && responseData) {
          const { imageUrl } = responseData;
          if (imageUrl) {
            setLastGeneratedImage({ url: imageUrl, prompt });
          }
          toast.success(t("studioGenerateSuccess"));
          // Refresh messages to show the generated image
          onSuccessRef.current?.(convId);
          return true;
        } else {
          const errMsg = typeof data.error === "string" ? data.error : data.error?.message;
          throw new Error(errMsg || t("studioGenerateFailed"));
        }
      } catch (e) {
        if (isUnmountedRef.current || navigationEpochRef.current !== genEpoch) {
          return false;
        }
        logger.error("Image generation error:", e);
        toast.error(e instanceof Error ? e.message : t("studioErrorGenerating"));
        setLastGeneratedImage(null);
        return false;
      }
    },
    [
      selectedConversationId,
      createConversation,
      setSelectedConversationIdAndUrl,
      currentModel,
      selectedImageModel,
      imageAccessCtx,
      t,
    ]
  );

  const handleImageRegenerate = useCallback(
    async (message: ImageMessage) => {
      if (!message?.meta?.prompt) return;
      const msgModel = message.meta.originalOptions?.model;
      const resolvedMsgModel = resolveRetiredImageModelReplacement(msgModel) ?? msgModel;
      const targetModel =
        isActiveImageModelId(resolvedMsgModel) &&
        canSelectImageModel(resolvedMsgModel, imageAccessCtx)
          ? resolvedMsgModel
          : selectedImageModel;
      await handleImageGen(message.meta.prompt, { model: targetModel });
    },
    [handleImageGen, imageAccessCtx, selectedImageModel]
  );

  const handleImageEdit = useCallback(
    (message: ImageMessage) => {
      if (!message?.meta?.prompt) return;
      const msgModel = message.meta.originalOptions?.model;
      const resolvedMsgModel = resolveRetiredImageModelReplacement(msgModel) ?? msgModel;
      editingImageModelRef.current =
        isActiveImageModelId(resolvedMsgModel) &&
        canSelectImageModel(resolvedMsgModel, imageAccessCtx)
          ? resolvedMsgModel
          : undefined;
      setEditingImagePrompt(message.meta.prompt);
      setShowEditImageModal(true);
    },
    [imageAccessCtx]
  );

  const confirmImageEdit = useCallback(
    async (newPrompt: string) => {
      const preservedModel = editingImageModelRef.current;
      editingImageModelRef.current = undefined;
      setShowEditImageModal(false);
      await handleImageGen(newPrompt, preservedModel ? { model: preservedModel } : undefined);
    },
    [handleImageGen]
  );

  return {
    lastGeneratedImage,
    setLastGeneratedImage,
    showEditImageModal,
    setShowEditImageModal,
    editingImagePrompt,
    setEditingImagePrompt,
    selectedImageModel,
    setSelectedImageModel,
    imageAccessCtx,
    handleImageGen,
    handleImageRegenerate,
    handleImageEdit,
    confirmImageEdit,
  };
}
