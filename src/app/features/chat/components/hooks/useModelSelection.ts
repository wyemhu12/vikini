// /app/features/chat/components/hooks/useModelSelection.ts
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SELECTABLE_MODELS } from "@/lib/core/modelRegistry";
import { isModelAllowedById } from "@/lib/core/modelAccess";
import {
  LANDING_MODEL_SCHEMA_KEY,
  LANDING_MODEL_SCHEMA_VERSION,
  LEGACY_LANDING_MODEL_KEY,
  resolveEffectiveDefaultModel,
  resolveLandingModelOnLoad,
} from "@/lib/core/defaultModel";
import { logger } from "@/lib/utils/logger";
import { toast } from "@/lib/store/toastStore";
import type { TranslationKey } from "@/lib/utils/translations";
import type { UseAllowedModelsResult } from "./useAllowedModels";

export interface UseLandingModelOptions {
  userDefaultModel: string | null;
  allowedModelIds: ReadonlySet<string>;
  isPermissionsResolved: boolean;
}

/**
 * Resolves the active model for Landing / New Chat:
 * - One-time migration clears stale `vikini-landing-model` so users inherit GPT-OSS 120B / DB default.
 * - Supports in-session manual override on Landing and resets cleanly on New Chat.
 * - Maintains synchronous refs (`getCurrentLandingModel`) so `resetLandingModelToDefault(); createConversation()`
 *   never reads a stale React closure within the same tick.
 */
export function useLandingModel({
  userDefaultModel,
  allowedModelIds,
  isPermissionsResolved,
}: UseLandingModelOptions) {
  const [manualOverrideModel, setManualOverrideModel] = useState<string | null>(null);

  useEffect(() => {
    try {
      if (typeof localStorage !== "undefined") {
        if (localStorage.getItem(LANDING_MODEL_SCHEMA_KEY) !== LANDING_MODEL_SCHEMA_VERSION) {
          localStorage.removeItem(LEGACY_LANDING_MODEL_KEY);
          localStorage.setItem(LANDING_MODEL_SCHEMA_KEY, LANDING_MODEL_SCHEMA_VERSION);
        }
      }
    } catch {
      // Ignore storage errors in private browsing or restricted contexts
    }
  }, []);

  const effectiveDefaultModel = useMemo(
    () => resolveEffectiveDefaultModel(userDefaultModel, allowedModelIds, isPermissionsResolved),
    [userDefaultModel, allowedModelIds, isPermissionsResolved]
  );

  const landingModel = useMemo(
    () =>
      resolveLandingModelOnLoad({
        userDefaultModel,
        allowedModelIds,
        isPermissionsResolved,
        manualOverrideModel,
      }),
    [userDefaultModel, allowedModelIds, isPermissionsResolved, manualOverrideModel]
  );

  const effectiveDefaultModelRef = useRef<string>(effectiveDefaultModel);
  const landingModelRef = useRef<string>(landingModel);
  effectiveDefaultModelRef.current = effectiveDefaultModel;
  landingModelRef.current = landingModel;

  const saveLandingModel = useCallback((modelId: string) => {
    landingModelRef.current = modelId;
    setManualOverrideModel(modelId);
  }, []);

  const resetLandingModelToDefault = useCallback(() => {
    landingModelRef.current = effectiveDefaultModelRef.current;
    setManualOverrideModel(null);
  }, []);

  const getCurrentLandingModel = useCallback(() => landingModelRef.current, []);

  return {
    landingModel,
    effectiveDefaultModel,
    getCurrentLandingModel,
    saveLandingModel,
    resetLandingModelToDefault,
  };
}

interface UseModelSelectionOptions {
  allowedModelsState: UseAllowedModelsResult;
  selectedConversationId: string | null;
  currentConversationModel?: string | null;
  saveLandingModel: (modelId: string) => void;
  resetLandingModelToDefault: () => void;
  patchConversationModel: (id: string, model: string) => void;
  setConversationModel: (id: string, model: string) => Promise<void>;
  openUpgradeModal: (modelName: string) => void;
  t: (key: TranslationKey) => string;
}

/** Model permissions (rank-based), model switch handler, and user default-model handler. */
export function useModelSelection({
  allowedModelsState,
  selectedConversationId,
  currentConversationModel,
  saveLandingModel,
  resetLandingModelToDefault,
  patchConversationModel,
  setConversationModel,
  openUpgradeModal,
  t,
}: UseModelSelectionOptions) {
  const {
    allowedModelIds,
    features,
    loading: modelsLoading,
    saveDefaultModel,
  } = allowedModelsState;
  const modelChangeCounterRef = useRef(0);
  const modelChangeSeqRef = useRef<Map<string, number>>(new Map());

  const isModelAllowed = useCallback(
    (modelId: string) => {
      if (modelsLoading) return true;
      if (allowedModelIds.size === 0) return true;
      return isModelAllowedById(modelId, allowedModelIds);
    },
    [allowedModelIds, modelsLoading]
  );

  const handleModelChange = useCallback(
    async (newModelId: string) => {
      if (!isModelAllowed(newModelId)) {
        const model = SELECTABLE_MODELS.find((m) => m.id === newModelId);
        openUpgradeModal(model?.name || newModelId);
        return;
      }
      if (!selectedConversationId) {
        saveLandingModel(newModelId);
        return;
      }
      const targetConvId = selectedConversationId;
      const previousModel = currentConversationModel ?? null;
      const seq = ++modelChangeCounterRef.current;
      modelChangeSeqRef.current.set(targetConvId, seq);
      try {
        patchConversationModel(targetConvId, newModelId);
        await setConversationModel(targetConvId, newModelId);
      } catch (e: unknown) {
        if (
          modelChangeSeqRef.current.get(targetConvId) === seq &&
          previousModel &&
          previousModel !== newModelId
        ) {
          patchConversationModel(targetConvId, previousModel);
        }
        logger.error("Failed to change model:", e);
        toast.error(t("error"));
      } finally {
        if (modelChangeSeqRef.current.get(targetConvId) === seq) {
          modelChangeSeqRef.current.delete(targetConvId);
        }
      }
    },
    [
      currentConversationModel,
      isModelAllowed,
      selectedConversationId,
      saveLandingModel,
      patchConversationModel,
      setConversationModel,
      openUpgradeModal,
      t,
    ]
  );

  const handleSetDefaultModel = useCallback(
    async (nextModelId: string | null) => {
      if (nextModelId !== null && !isModelAllowed(nextModelId)) {
        const model = SELECTABLE_MODELS.find((m) => m.id === nextModelId);
        openUpgradeModal(model?.name || nextModelId);
        return;
      }

      const result = await saveDefaultModel(nextModelId);
      if (!result.ok) {
        toast.error(t("modelDefaultSaveError"));
        return;
      }

      if (nextModelId === null) {
        toast.success(t("modelDefaultResetSuccess"));
      } else {
        const model = SELECTABLE_MODELS.find((m) => m.id === nextModelId);
        const displayName = model?.name || nextModelId;
        toast.success(t("modelDefaultSavedSuccess").replace("{model}", displayName));
      }

      if (!selectedConversationId) {
        resetLandingModelToDefault();
      }
    },
    [
      isModelAllowed,
      openUpgradeModal,
      saveDefaultModel,
      selectedConversationId,
      resetLandingModelToDefault,
      t,
    ]
  );

  return { isModelAllowed, features, handleModelChange, handleSetDefaultModel };
}
