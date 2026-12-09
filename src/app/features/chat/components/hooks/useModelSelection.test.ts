// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MODEL_IDS } from "@/lib/utils/constants";
import { DEFAULT_MODEL } from "@/lib/core/modelRegistry";
import {
  LANDING_MODEL_SCHEMA_KEY,
  LANDING_MODEL_SCHEMA_VERSION,
  LEGACY_LANDING_MODEL_KEY,
} from "@/lib/core/defaultModel";
import type { UseAllowedModelsResult } from "./useAllowedModels";

const { mockToastSuccess, mockToastError } = vi.hoisted(() => ({
  mockToastSuccess: vi.fn(),
  mockToastError: vi.fn(),
}));

vi.mock("@/lib/store/toastStore", () => ({
  toast: {
    success: mockToastSuccess,
    error: mockToastError,
    info: vi.fn(),
  },
}));

import { useLandingModel, useModelSelection } from "./useModelSelection";

describe("useLandingModel & useModelSelection (TC-DM-03, NP-15)", () => {
  const proAllowed = new Set<string>([
    MODEL_IDS.GROQ_GPT_OSS_120B,
    "gemini-3.5-flash-lite",
    MODEL_IDS.CLAUDE_SONNET_55,
    MODEL_IDS.GLM_53_UNCENSORED,
    MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED,
  ]);

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("migrates legacy vikini-landing-model once and defaults to GPT-OSS 120B when DB default is null", () => {
    localStorage.setItem(LEGACY_LANDING_MODEL_KEY, MODEL_IDS.GEMINI_4_HYDROGEN);

    const { result } = renderHook(() =>
      useLandingModel({
        userDefaultModel: null,
        allowedModelIds: proAllowed,
        isPermissionsResolved: true,
      })
    );

    expect(localStorage.getItem(LEGACY_LANDING_MODEL_KEY)).toBeNull();
    expect(localStorage.getItem(LANDING_MODEL_SCHEMA_KEY)).toBe(LANDING_MODEL_SCHEMA_VERSION);
    expect(result.current.landingModel).toBe(DEFAULT_MODEL);
    expect(result.current.effectiveDefaultModel).toBe(DEFAULT_MODEL);
  });

  it("NP-15: resetLandingModelToDefault updates getCurrentLandingModel synchronously within the same tick", () => {
    const { result } = renderHook(() =>
      useLandingModel({
        userDefaultModel: MODEL_IDS.GLM_53_UNCENSORED,
        allowedModelIds: proAllowed,
        isPermissionsResolved: true,
      })
    );

    expect(result.current.getCurrentLandingModel()).toBe(MODEL_IDS.GLM_53_UNCENSORED);

    let modelAfterImmediateReset = "";
    act(() => {
      result.current.saveLandingModel(MODEL_IDS.CLAUDE_SONNET_55);
      expect(result.current.getCurrentLandingModel()).toBe(MODEL_IDS.CLAUDE_SONNET_55);
      result.current.resetLandingModelToDefault();
      modelAfterImmediateReset = result.current.getCurrentLandingModel();
    });

    expect(modelAfterImmediateReset).toBe(MODEL_IDS.GLM_53_UNCENSORED);
    expect(result.current.landingModel).toBe(MODEL_IDS.GLM_53_UNCENSORED);
  });

  it("handles handleSetDefaultModel success, reset to null, and error toast without double-fetching", async () => {
    const saveDefaultModel = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, defaultModel: MODEL_IDS.GLM_53_UNCENSORED })
      .mockResolvedValueOnce({ ok: true, defaultModel: null })
      .mockResolvedValueOnce({ ok: false, defaultModel: null });

    const allowedModelsState: UseAllowedModelsResult = {
      allowedModelIds: proAllowed,
      features: {},
      defaultModel: null,
      saveDefaultModel,
      isSavingDefaultModel: false,
      loading: false,
      isResolved: true,
    };

    const resetLandingModelToDefault = vi.fn();
    const { result } = renderHook(() =>
      useModelSelection({
        allowedModelsState,
        selectedConversationId: null,
        saveLandingModel: vi.fn(),
        resetLandingModelToDefault,
        patchConversationModel: vi.fn(),
        setConversationModel: vi.fn().mockResolvedValue(undefined),
        openUpgradeModal: vi.fn(),
        t: (k) => k,
      })
    );

    // Alias-aware check via isModelAllowedById
    expect(result.current.isModelAllowed("deepseek/deepseek-v4.1-flash")).toBe(true);

    await act(async () => {
      await result.current.handleSetDefaultModel(MODEL_IDS.GLM_53_UNCENSORED);
    });
    expect(mockToastSuccess).toHaveBeenCalledWith("modelDefaultSavedSuccess");
    expect(resetLandingModelToDefault).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.handleSetDefaultModel(null);
    });
    expect(mockToastSuccess).toHaveBeenCalledWith("modelDefaultResetSuccess");

    await act(async () => {
      await result.current.handleSetDefaultModel(MODEL_IDS.GLM_53_UNCENSORED);
    });
    expect(mockToastError).toHaveBeenCalledWith("modelDefaultSaveError");
  });
});
