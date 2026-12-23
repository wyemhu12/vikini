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
      rank: "pro",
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

  it("TC-W3-06 / NP-W3-04 (A1-13): rolls back failed handleModelChange and guards stale failures with modelChangeSeqRef", async () => {
    let rejectFirst!: (err: unknown) => void;
    const patchConversationModel = vi.fn();
    const setConversationModel = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((_resolve, reject) => {
            rejectFirst = reject;
          })
      )
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("PATCH failed"));

    const allowedModelsState: UseAllowedModelsResult = {
      allowedModelIds: proAllowed,
      features: {},
      rank: "pro",
      defaultModel: null,
      saveDefaultModel: vi.fn(),
      isSavingDefaultModel: false,
      loading: false,
      isResolved: true,
    };

    const { result, rerender } = renderHook(
      ({ curModel }: { curModel: string }) =>
        useModelSelection({
          allowedModelsState,
          selectedConversationId: "conv-1",
          currentConversationModel: curModel,
          saveLandingModel: vi.fn(),
          resetLandingModelToDefault: vi.fn(),
          patchConversationModel,
          setConversationModel,
          openUpgradeModal: vi.fn(),
          t: (k) => k,
        }),
      { initialProps: { curModel: MODEL_IDS.GROQ_GPT_OSS_120B as string } }
    );

    // 1. Start M1 -> M2 (slow), then immediately M2 -> M3 (succeeds)
    let firstChange!: Promise<void>;
    act(() => {
      firstChange = result.current.handleModelChange(MODEL_IDS.CLAUDE_SONNET_55);
    });
    rerender({ curModel: MODEL_IDS.CLAUDE_SONNET_55 });
    await act(async () => {
      await result.current.handleModelChange(MODEL_IDS.GLM_53_UNCENSORED);
    });
    rerender({ curModel: MODEL_IDS.GLM_53_UNCENSORED });

    // Late rejection of M1 -> M2 must NOT overwrite M3!
    await act(async () => {
      rejectFirst(new Error("Slow network fail"));
      await firstChange;
    });
    expect(patchConversationModel).toHaveBeenCalledTimes(2);
    expect(patchConversationModel).toHaveBeenLastCalledWith("conv-1", MODEL_IDS.GLM_53_UNCENSORED);

    // 2. Single failed change rolls back cleanly to currentConversationModel
    await act(async () => {
      await result.current.handleModelChange(MODEL_IDS.CLAUDE_SONNET_55);
    });
    expect(patchConversationModel).toHaveBeenLastCalledWith("conv-1", MODEL_IDS.GLM_53_UNCENSORED);
    expect(mockToastError).toHaveBeenCalledWith("error");
  });

  it("TC-M2-01: cross-conversation concurrent model switch rolls back Conv A independently when Conv B succeeds", async () => {
    let rejectConvA!: (err: unknown) => void;
    const patchConversationModel = vi.fn();
    const setConversationModel = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((_resolve, reject) => {
            rejectConvA = reject;
          })
      )
      .mockResolvedValueOnce(undefined);

    const allowedModelsState: UseAllowedModelsResult = {
      allowedModelIds: proAllowed,
      features: {},
      rank: "pro",
      defaultModel: null,
      saveDefaultModel: vi.fn(),
      isSavingDefaultModel: false,
      loading: false,
      isResolved: true,
    };

    const { result, rerender } = renderHook(
      ({ convId, curModel }: { convId: string; curModel: string }) =>
        useModelSelection({
          allowedModelsState,
          selectedConversationId: convId,
          currentConversationModel: curModel,
          saveLandingModel: vi.fn(),
          resetLandingModelToDefault: vi.fn(),
          patchConversationModel,
          setConversationModel,
          openUpgradeModal: vi.fn(),
          t: (k) => k,
        }),
      {
        initialProps: {
          convId: "conv-A",
          curModel: MODEL_IDS.GROQ_GPT_OSS_120B as string,
        },
      }
    );

    // Conv A switches M1 -> M2 (pending)
    let convAPromise!: Promise<void>;
    act(() => {
      convAPromise = result.current.handleModelChange(MODEL_IDS.CLAUDE_SONNET_55);
    });

    // Switch immediately to Conv B and change M3 -> M4 (succeeds)
    rerender({ convId: "conv-B", curModel: MODEL_IDS.GLM_53_UNCENSORED });
    await act(async () => {
      await result.current.handleModelChange(MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED);
    });

    // Conv A now fails: must roll back Conv A to M1 without touching Conv B
    await act(async () => {
      rejectConvA(new Error("Conv A network error"));
      await convAPromise;
    });

    expect(patchConversationModel.mock.calls).toEqual([
      ["conv-A", MODEL_IDS.CLAUDE_SONNET_55],
      ["conv-B", MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED],
      ["conv-A", MODEL_IDS.GROQ_GPT_OSS_120B],
    ]);
    expect(mockToastError).toHaveBeenCalledTimes(1);
    expect(mockToastError).toHaveBeenCalledWith("error");
  });

  it("TC-M2-02 (NP): monotonic counter prevents ABA rollback collision after finally cleans map entry", async () => {
    let rejectFirst!: (err: unknown) => void;
    let resolveThird!: () => void;
    const patchConversationModel = vi.fn();
    const setConversationModel = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((_resolve, reject) => {
            rejectFirst = reject;
          })
      )
      .mockResolvedValueOnce(undefined)
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveThird = resolve;
          })
      );

    const allowedModelsState: UseAllowedModelsResult = {
      allowedModelIds: proAllowed,
      features: {},
      rank: "pro",
      defaultModel: null,
      saveDefaultModel: vi.fn(),
      isSavingDefaultModel: false,
      loading: false,
      isResolved: true,
    };

    const { result, rerender } = renderHook(
      ({ curModel }: { curModel: string }) =>
        useModelSelection({
          allowedModelsState,
          selectedConversationId: "conv-A",
          currentConversationModel: curModel,
          saveLandingModel: vi.fn(),
          resetLandingModelToDefault: vi.fn(),
          patchConversationModel,
          setConversationModel,
          openUpgradeModal: vi.fn(),
          t: (k) => k,
        }),
      { initialProps: { curModel: MODEL_IDS.GROQ_GPT_OSS_120B as string } }
    );

    // #1: M1 -> M2 (deferred reject, seq=1)
    let p1!: Promise<void>;
    act(() => {
      p1 = result.current.handleModelChange(MODEL_IDS.CLAUDE_SONNET_55);
    });
    rerender({ curModel: MODEL_IDS.CLAUDE_SONNET_55 });

    // #2: M2 -> M3 (resolves immediately, finally deletes conv-A seq=2)
    await act(async () => {
      await result.current.handleModelChange(MODEL_IDS.GLM_53_UNCENSORED);
    });
    rerender({ curModel: MODEL_IDS.GLM_53_UNCENSORED });

    // #3: M3 -> M4 (pending, seq=3 — must not reuse seq=1)
    let p3!: Promise<void>;
    act(() => {
      p3 = result.current.handleModelChange(MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED);
    });

    // Late rejection of #1 must NOT roll back #3
    await act(async () => {
      rejectFirst(new Error("Late failure #1"));
      await p1;
    });

    expect(patchConversationModel).toHaveBeenCalledTimes(3);
    expect(patchConversationModel).not.toHaveBeenCalledWith("conv-A", MODEL_IDS.GROQ_GPT_OSS_120B);

    await act(async () => {
      resolveThird();
      await p3;
    });
    expect(patchConversationModel).toHaveBeenCalledTimes(3);
  });
});
