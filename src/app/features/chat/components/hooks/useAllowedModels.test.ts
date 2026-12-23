// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MODEL_IDS } from "@/lib/utils/constants";
import { DEFAULT_MODEL } from "@/lib/core/modelRegistry";

const { mockLoggerError, mockLoggerWarn } = vi.hoisted(() => ({
  mockLoggerError: vi.fn(),
  mockLoggerWarn: vi.fn(),
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    error: mockLoggerError,
    warn: mockLoggerWarn,
    info: vi.fn(),
    debug: vi.fn(),
  },
}));

import { useAllowedModels } from "./useAllowedModels";

describe("useAllowedModels (TC-DM-01, TC-DM-03)", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("fetches allowed_models and default_model from /api/user/allowed-models", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          allowed_models: [MODEL_IDS.GROQ_GPT_OSS_120B, MODEL_IDS.GLM_53_UNCENSORED],
          features: { web_search: true },
          rank: "pro",
          default_model: MODEL_IDS.GLM_53_UNCENSORED,
        },
      }),
    }) as unknown as typeof fetch;

    const { result } = renderHook(() => useAllowedModels(true));

    await waitFor(() => expect(result.current.isResolved).toBe(true));

    expect(result.current.defaultModel).toBe(MODEL_IDS.GLM_53_UNCENSORED);
    expect(result.current.rank).toBe("pro");
    expect(result.current.allowedModelIds.has(MODEL_IDS.GLM_53_UNCENSORED)).toBe(true);
    expect(result.current.features).toEqual({ web_search: true });
  });

  it("performs optimistic update and persists on PATCH /api/user/default-model success", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: {
            allowed_models: [MODEL_IDS.GROQ_GPT_OSS_120B, MODEL_IDS.QWEN4_35B_A3B_UNCENSORED],
            default_model: null,
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: { default_model: MODEL_IDS.QWEN4_35B_A3B_UNCENSORED },
        }),
      }) as unknown as typeof fetch;

    const { result } = renderHook(() => useAllowedModels(true));
    await waitFor(() => expect(result.current.isResolved).toBe(true));

    let res: { ok: boolean; defaultModel: string | null } | undefined;
    await act(async () => {
      res = await result.current.saveDefaultModel(MODEL_IDS.QWEN4_35B_A3B_UNCENSORED);
    });

    expect(res).toEqual({ ok: true, defaultModel: MODEL_IDS.QWEN4_35B_A3B_UNCENSORED });
    expect(result.current.defaultModel).toBe(MODEL_IDS.QWEN4_35B_A3B_UNCENSORED);
    expect(result.current.isSavingDefaultModel).toBe(false);
  });

  it("rolls back optimistic defaultModel and logs error when PATCH fails", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: {
            allowed_models: [MODEL_IDS.GROQ_GPT_OSS_120B, MODEL_IDS.GLM_53_UNCENSORED],
            default_model: MODEL_IDS.GLM_53_UNCENSORED,
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
      }) as unknown as typeof fetch;

    const { result } = renderHook(() => useAllowedModels(true));
    await waitFor(() => expect(result.current.isResolved).toBe(true));

    let res: { ok: boolean; defaultModel: string | null } | undefined;
    await act(async () => {
      res = await result.current.saveDefaultModel(MODEL_IDS.GROQ_GPT_OSS_120B);
    });

    expect(res).toEqual({ ok: false, defaultModel: MODEL_IDS.GLM_53_UNCENSORED });
    expect(result.current.defaultModel).toBe(MODEL_IDS.GLM_53_UNCENSORED);
    expect(mockLoggerError).toHaveBeenCalled();
  });

  it("fails closed to DEFAULT_MODEL when initial fetch fails", async () => {
    global.fetch = vi
      .fn()
      .mockRejectedValueOnce(new Error("Network error")) as unknown as typeof fetch;

    const { result } = renderHook(() => useAllowedModels(true));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.isResolved).toBe(false);
    expect(result.current.allowedModelIds.has(DEFAULT_MODEL)).toBe(true);
    expect(result.current.defaultModel).toBeNull();
  });
});
