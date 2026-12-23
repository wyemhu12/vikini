// /app/features/image-gen/components/hooks/useImageStudioActions.test.ts
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StudioImageRecord as GeneratedImage } from "@/types/image-gen";
import { useImageStudioActions } from "./useImageStudioActions";
import type { UseImageStudioActionsParams } from "./imageStudioTypes";

const mockLoggerError = vi.fn();
const mockLoggerWarn = vi.fn();
const mockToastError = vi.fn();
const mockToastWarning = vi.fn();
const mockToastSuccess = vi.fn();
const mockPostGenerateImageRequest = vi.fn();
const mockRequestImageVariation = vi.fn();
const mockUploadReferenceImages = vi.fn();

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    error: (...args: unknown[]) => mockLoggerError(...args),
    warn: (...args: unknown[]) => mockLoggerWarn(...args),
    info: vi.fn(),
  },
}));

vi.mock("@/lib/store/toastStore", () => ({
  toast: {
    error: (...args: unknown[]) => mockToastError(...args),
    warning: (...args: unknown[]) => mockToastWarning(...args),
    success: (...args: unknown[]) => mockToastSuccess(...args),
    info: vi.fn(),
  },
}));

vi.mock("@/lib/features/image-gen/studioHelpers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/features/image-gen/studioHelpers")>();
  return {
    ...actual,
    postGenerateImageRequest: (...args: unknown[]) => mockPostGenerateImageRequest(...args),
    requestImageVariation: (...args: unknown[]) => mockRequestImageVariation(...args),
    uploadReferenceImages: (...args: unknown[]) => mockUploadReferenceImages(...args),
  };
});

function buildParams(
  overrides: Partial<UseImageStudioActionsParams> = {}
): UseImageStudioActionsParams {
  return {
    prompt: "A futuristic skyline at dusk",
    negativePrompt: "",
    model: "gemini-3.1-flash-image",
    aspectRatio: "1:1",
    resolution: "1K",
    style: "none",
    isEnhancerOn: false,
    numberOfImages: 1,
    referenceImages: [],
    generating: false,
    showDeleteConfirm: null,
    selectedConversationId: "conv-1",
    language: "vi",
    t: (key: string) => key,
    createConversation: vi.fn(async () => ({
      id: "conv-new",
      title: "Studio",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    })),
    loadConversation: vi.fn(async () => undefined),
    refreshConversations: vi.fn(async () => undefined),
    setSelectedConversationId: vi.fn(),
    setGenerating: vi.fn(),
    setGeneratingLabel: vi.fn(),
    setMobileTab: vi.fn(),
    setShowApiKeyWarning: vi.fn(),
    setShowError: vi.fn(),
    setShowDeleteConfirm: vi.fn(),
    setBatchQuota: vi.fn(),
    addToPromptHistory: vi.fn(),
    ...overrides,
  };
}

describe("useImageStudioActions (TC-W2B-14 / NP-5)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ success: true, data: {} }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      )
    );
    mockLoggerError.mockReset();
    mockLoggerWarn.mockReset();
    mockToastError.mockReset();
    mockPostGenerateImageRequest.mockReset();
    mockRequestImageVariation.mockReset();
    mockUploadReferenceImages.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("blocks same-tick double-click handleGenerate and cleans up the single interval", async () => {
    let resolveGen!: (val: { success: boolean }) => void;
    mockPostGenerateImageRequest.mockImplementation(
      () =>
        new Promise((res) => {
          resolveGen = res;
        })
    );
    const setIntervalSpy = vi.spyOn(globalThis, "setInterval");
    const clearIntervalSpy = vi.spyOn(globalThis, "clearInterval");

    const params = buildParams();
    const { result } = renderHook(() => useImageStudioActions(params));

    let p1!: Promise<void>;
    let p2!: Promise<void>;
    act(() => {
      p1 = result.current.handleGenerate();
      p2 = result.current.handleGenerate();
    });

    await act(async () => {
      await Promise.resolve();
    });

    expect(mockPostGenerateImageRequest).toHaveBeenCalledTimes(1);
    expect(setIntervalSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveGen({ success: true });
      await Promise.all([p1, p2]);
    });

    expect(clearIntervalSpy).toHaveBeenCalledTimes(1);
    expect(params.setGenerating).toHaveBeenLastCalledWith(false);
    expect(params.setGeneratingLabel).toHaveBeenLastCalledWith(null);
  });

  it("releases generatingRef when createConversation returns null or throws (no deadlock)", async () => {
    const createConversation = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error("Network down"))
      .mockResolvedValueOnce({
        id: "conv-3",
        title: "Project 3",
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    mockPostGenerateImageRequest.mockResolvedValue({ success: true });

    const params = buildParams({
      selectedConversationId: null,
      createConversation,
    });
    const { result } = renderHook(() => useImageStudioActions(params));

    // Attempt 1: returns null -> releases lock
    await act(async () => {
      await result.current.handleGenerate();
    });
    expect(params.setShowError).toHaveBeenCalledWith({ message: "studioCreateProjectFailed" });
    expect(mockPostGenerateImageRequest).not.toHaveBeenCalled();

    // Attempt 2: rejects -> logs error & releases lock
    await act(async () => {
      await result.current.handleGenerate();
    });
    expect(mockLoggerError).toHaveBeenCalledWith("Gen Error:", expect.any(Error));
    expect(mockPostGenerateImageRequest).not.toHaveBeenCalled();

    // Attempt 3: succeeds cleanly (proving zero deadlock)
    await act(async () => {
      await result.current.handleGenerate();
    });
    expect(params.setSelectedConversationId).toHaveBeenCalledWith("conv-3");
    expect(mockPostGenerateImageRequest).toHaveBeenCalledTimes(1);
  });

  it("releases generatingRef on handleVariation failure and guards double-trigger", async () => {
    mockRequestImageVariation
      .mockRejectedValueOnce(new Error("Failed to fetch source image"))
      .mockResolvedValueOnce({ success: true });

    const params = buildParams();
    const { result } = renderHook(() => useImageStudioActions(params));
    const img: GeneratedImage = {
      id: "img-1",
      url: "https://cdn.example/1.png",
      prompt: "Sunset",
    };

    await act(async () => {
      await result.current.handleVariation(img);
    });
    expect(mockLoggerError).toHaveBeenCalledWith("Variation Error:", expect.any(Error));
    expect(params.setShowError).toHaveBeenCalledWith({ message: "Failed to fetch source image" });

    // Second call succeeds without deadlock
    await act(async () => {
      await result.current.handleVariation(img);
    });
    expect(mockRequestImageVariation).toHaveBeenCalledTimes(2);
    expect(params.loadConversation).toHaveBeenCalledWith("conv-1");
  });

  it("logs and shows bilingual toast.error when delete or favorite returns HTTP 500", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(new Response(null, { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);

    const params = buildParams({ showDeleteConfirm: "msg-1" });
    const { result } = renderHook(() => useImageStudioActions(params));

    await act(async () => {
      await result.current.handleDeleteConfirm();
    });
    expect(mockLoggerError).toHaveBeenCalledWith("Delete error:", expect.any(Error));
    expect(mockToastError).toHaveBeenCalledWith("studioDeleteFailed");
    expect(params.loadConversation).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.handleToggleFavorite({
        id: "msg-1",
        url: "https://cdn.example/1.png",
        prompt: "Sunset",
      });
    });
    expect(mockLoggerError).toHaveBeenCalledWith("Favorite toggle error:", expect.any(Error));
    expect(mockToastError).toHaveBeenCalledWith("studioFavoriteFailed");
  });

  it("does not update generating state after unmount while still clearing interval", async () => {
    let resolveGen!: (val: { success: boolean }) => void;
    mockPostGenerateImageRequest.mockImplementation(
      () =>
        new Promise((res) => {
          resolveGen = res;
        })
    );

    const params = buildParams();
    const { result, unmount } = renderHook(() => useImageStudioActions(params));

    let genPromise!: Promise<void>;
    act(() => {
      genPromise = result.current.handleGenerate();
    });

    await act(async () => {
      await Promise.resolve();
    });

    (params.setGenerating as ReturnType<typeof vi.fn>).mockClear();
    (params.setGeneratingLabel as ReturnType<typeof vi.fn>).mockClear();

    unmount();

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(params.setGeneratingLabel).not.toHaveBeenCalled();

    await act(async () => {
      resolveGen({ success: true });
      await genPromise;
    });

    expect(params.setGenerating).not.toHaveBeenCalled();
    expect(params.setGeneratingLabel).not.toHaveBeenCalled();
  });

  it("TC-REF-10 & WP-1: uploads reference images directly and sends referenceImagePaths (no base64) for single generation", async () => {
    const f1 = new File(["1"], "ref1.png", { type: "image/png" });
    const f2 = new File(["2"], "ref2.webp", { type: "image/webp" });
    mockUploadReferenceImages.mockResolvedValueOnce(["u/conv-1/ref-1.png", "u/conv-1/ref-2.webp"]);
    mockPostGenerateImageRequest.mockResolvedValueOnce({ success: true });

    const params = buildParams({ referenceImages: [f1, f2], numberOfImages: 1 });
    const { result } = renderHook(() => useImageStudioActions(params));

    await act(async () => {
      await result.current.handleGenerate();
    });

    expect(mockUploadReferenceImages).toHaveBeenCalledTimes(1);
    expect(mockUploadReferenceImages).toHaveBeenCalledWith(
      [f1, f2],
      "conv-1",
      "studioRefUploadFailed"
    );
    expect(mockPostGenerateImageRequest).toHaveBeenCalledTimes(1);
    const reqBody = mockPostGenerateImageRequest.mock.calls[0][0] as {
      options: Record<string, unknown>;
    };
    expect(reqBody.options.referenceImagePaths).toEqual([
      "u/conv-1/ref-1.png",
      "u/conv-1/ref-2.webp",
    ]);
    expect(reqBody.options.referenceImages).toBeUndefined();
    expect(params.setGenerating).toHaveBeenLastCalledWith(false);
  });

  it("TC-REF-10 & NP-4: shows toast.error once, skips generate, and unlocks generatingRef on upload failure", async () => {
    const { ReferenceImageUploadError } = await import("@/lib/features/image-gen/studioHelpers");
    const f1 = new File(["1"], "big.png", { type: "image/png" });
    mockUploadReferenceImages
      .mockRejectedValueOnce(new ReferenceImageUploadError("HTTP 413"))
      .mockResolvedValueOnce(["u/conv-1/ref-retry.png"]);
    mockPostGenerateImageRequest.mockResolvedValueOnce({ success: true });

    const params = buildParams({ referenceImages: [f1], numberOfImages: 1 });
    const { result } = renderHook(() => useImageStudioActions(params));

    await act(async () => {
      await result.current.handleGenerate();
    });

    expect(mockToastError).toHaveBeenCalledTimes(1);
    expect(mockToastError).toHaveBeenCalledWith("studioRefUploadFailed");
    expect(mockLoggerError).toHaveBeenCalledWith(
      "Gen Error:",
      expect.any(ReferenceImageUploadError)
    );
    expect(mockPostGenerateImageRequest).not.toHaveBeenCalled();
    expect(params.setGenerating).toHaveBeenLastCalledWith(false);

    // Retry succeeds -> proves zero deadlock
    await act(async () => {
      await result.current.handleGenerate();
    });
    expect(mockPostGenerateImageRequest).toHaveBeenCalledTimes(1);
  });

  it("TC-A3-01 / TC-REF-11 / WP-1: sends single batch request with single upload, warns on partial failures, and invokes onGenerationComplete", async () => {
    const { ReferenceImageUploadError } = await import("@/lib/features/image-gen/studioHelpers");
    const f1 = new File(["1"], "ref1.png", { type: "image/png" });
    const f2 = new File(["2"], "ref2.png", { type: "image/png" });
    const onGenerationComplete = vi.fn();

    // (a) Batch of 3 succeeds in ONE uploadReferenceImages call + ONE postGenerateImageRequest({ batchSize: 3 })
    mockUploadReferenceImages.mockResolvedValueOnce(["u/conv-1/ref-a1.png", "u/conv-1/ref-a2.png"]);
    mockPostGenerateImageRequest.mockResolvedValueOnce({
      success: true,
      data: { messages: [{ id: "m1" }, { id: "m2" }, { id: "m3" }] },
    });

    const paramsBatch = buildParams({
      referenceImages: [f1, f2],
      numberOfImages: 3,
      onGenerationComplete,
    });
    const { result: resBatch } = renderHook(() => useImageStudioActions(paramsBatch));

    await act(async () => {
      await resBatch.current.handleGenerate();
    });

    expect(mockUploadReferenceImages).toHaveBeenCalledTimes(1);
    expect(mockPostGenerateImageRequest).toHaveBeenCalledTimes(1);
    expect(mockPostGenerateImageRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        batchSize: 3,
        options: expect.objectContaining({
          referenceImagePaths: ["u/conv-1/ref-a1.png", "u/conv-1/ref-a2.png"],
        }),
      }),
      expect.anything()
    );
    expect(onGenerationComplete).toHaveBeenCalledTimes(1);

    // (b) Upload fails -> toast.error called ONCE and generation is never invoked
    mockToastError.mockClear();
    mockPostGenerateImageRequest.mockClear();
    mockUploadReferenceImages.mockReset();
    mockUploadReferenceImages.mockRejectedValueOnce(new ReferenceImageUploadError("HTTP 413"));

    await act(async () => {
      await resBatch.current.handleGenerate();
    });

    expect(mockToastError).toHaveBeenCalledTimes(1);
    expect(mockToastError).toHaveBeenCalledWith("studioRefUploadFailed");
    expect(mockPostGenerateImageRequest).not.toHaveBeenCalled();

    // (c) Partial batch failure reported by server (2/3 created, partialFailures: 1) -> toast.warning shown
    mockToastError.mockClear();
    mockToastWarning.mockClear();
    mockPostGenerateImageRequest.mockClear();
    mockUploadReferenceImages.mockReset();
    mockUploadReferenceImages.mockResolvedValueOnce(["u/conv-1/ref-ok.png"]);
    mockPostGenerateImageRequest.mockResolvedValueOnce({
      success: true,
      data: { messages: [{ id: "m1" }, { id: "m2" }], partialFailures: 1 },
    });

    const paramsPartial = buildParams({ referenceImages: [f1], numberOfImages: 3 });
    const { result: resPartial } = renderHook(() => useImageStudioActions(paramsPartial));

    await act(async () => {
      await resPartial.current.handleGenerate();
    });

    expect(mockPostGenerateImageRequest).toHaveBeenCalledTimes(1);
    expect(mockToastError).not.toHaveBeenCalled();
    expect(mockToastWarning).toHaveBeenCalledWith("studioBatchPartialFailure");
    expect(paramsPartial.setShowError).not.toHaveBeenCalled();
    expect(paramsPartial.loadConversation).toHaveBeenCalledWith("conv-1");
  });

  it("TC-NB3-UI-ACT: submits edit_mask with Hard Mask PNG upload via /api/edit-image-multi", async () => {
    const maskFile = new File(["png"], "mask.png", { type: "image/png" });
    const exportMaskFile = vi.fn().mockResolvedValue(maskFile);
    mockUploadReferenceImages.mockResolvedValueOnce(["u/conv-1/mask-1.png"]);
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(new Response(JSON.stringify({ success: true }), { status: 200 }))
    );

    const params = buildParams({
      mode: "edit_mask",
      model: "gemini-nano-banana-3",
      prompt: "Replace masked area with sakura blossoms",
      sourceImage: {
        id: "m1",
        url: "https://signed/base.png",
        prompt: "Base",
        storagePath: "u/conv-1/gen-1.png",
        interactionId: "int-prev",
      },
      hasMaskStroke: true,
      exportMaskFile,
    });
    const { result } = renderHook(() => useImageStudioActions(params));
    await act(async () => {
      await result.current.handleGenerate();
    });

    expect(exportMaskFile).toHaveBeenCalledOnce();
    expect(mockUploadReferenceImages).toHaveBeenCalledWith(
      [maskFile],
      "conv-1",
      "studioRefUploadFailed",
      "mask"
    );
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "/api/edit-image-multi",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("TC-BUG2-06: sets quotaLoaded=true on success/error and skips updates after unmount", async () => {
    const proQuota = { rank: "pro", maxBatchSize: 4, quotas: {} };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: proQuota }), { status: 200 })
      )
      .mockResolvedValueOnce(new Response("Server error", { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);

    const setBatchQuotaOk = vi.fn();
    const setQuotaLoadedOk = vi.fn();
    const { result: okHook } = renderHook(() =>
      useImageStudioActions(
        buildParams({ setBatchQuota: setBatchQuotaOk, setQuotaLoaded: setQuotaLoadedOk })
      )
    );
    await act(async () => {
      await okHook.current.fetchBatchQuota();
    });
    expect(setBatchQuotaOk).toHaveBeenCalledWith(proQuota);
    expect(setQuotaLoadedOk).toHaveBeenCalledWith(true);

    const setBatchQuotaErr = vi.fn();
    const setQuotaLoadedErr = vi.fn();
    const { result: errHook } = renderHook(() =>
      useImageStudioActions(
        buildParams({ setBatchQuota: setBatchQuotaErr, setQuotaLoaded: setQuotaLoadedErr })
      )
    );
    await act(async () => {
      await errHook.current.fetchBatchQuota();
    });
    expect(setBatchQuotaErr).not.toHaveBeenCalled();
    expect(setQuotaLoadedErr).toHaveBeenCalledWith(true);

    let resolvePending!: (value: Response) => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          resolvePending = resolve;
        })
    );
    const setBatchQuotaUnmounted = vi.fn();
    const setQuotaLoadedUnmounted = vi.fn();
    const { result: unmountHook, unmount } = renderHook(() =>
      useImageStudioActions(
        buildParams({
          setBatchQuota: setBatchQuotaUnmounted,
          setQuotaLoaded: setQuotaLoadedUnmounted,
        })
      )
    );
    const pendingPromise = unmountHook.current.fetchBatchQuota();
    unmount();
    resolvePending(
      new Response(JSON.stringify({ success: true, data: proQuota }), { status: 200 })
    );
    await act(async () => {
      await pendingPromise;
    });
    expect(setBatchQuotaUnmounted).not.toHaveBeenCalled();
    expect(setQuotaLoadedUnmounted).not.toHaveBeenCalled();
  });

  it("TC-PARITY: blocks generation when excludeActiveSource=true hides source, shows batch upscale toast, and maps export/upload errors", async () => {
    const srcImg: GeneratedImage = {
      id: "src-1",
      url: "https://example.com/src.png",
      storagePath: "u/c/src.png",
      prompt: "base",
    };

    const excludedParams = buildParams({
      mode: "upscale",
      prompt: "",
      sourceImage: srcImg,
      excludeActiveSource: true,
      referenceImages: [],
    });
    const { result: blockedHook } = renderHook(() => useImageStudioActions(excludedParams));
    await act(async () => {
      await blockedHook.current.handleGenerate();
    });
    expect(mockPostGenerateImageRequest).not.toHaveBeenCalled();

    // Batch upscale 3 images shows toast.success with count
    mockUploadReferenceImages.mockResolvedValueOnce(["u/c/r1.png", "u/c/r2.png", "u/c/r3.png"]);
    mockPostGenerateImageRequest.mockResolvedValueOnce({
      success: true,
      data: { messages: [{ id: "u1" }, { id: "u2" }, { id: "u3" }] },
    });
    const batchParams = buildParams({
      mode: "upscale",
      prompt: "",
      referenceImages: [
        new File(["a"], "1.png", { type: "image/png" }),
        new File(["b"], "2.png", { type: "image/png" }),
        new File(["c"], "3.png", { type: "image/png" }),
      ],
    });
    const { result: batchHook } = renderHook(() => useImageStudioActions(batchParams));
    await act(async () => {
      await batchHook.current.handleGenerate();
    });
    expect(mockToastSuccess).toHaveBeenCalledWith("studioBatchUpscaleDone");

    // VisualMarkupExportError triggers targeted error toast
    const markupErrParams = buildParams({
      mode: "layers",
      layersPreset: "visual_markup_cutout",
      prompt: "",
      sourceImage: srcImg,
      hasMarkupStroke: true,
      exportVisualMarkupFile: async () => {
        const { VisualMarkupExportError } =
          await import("@/lib/features/image-gen/markupComposite");
        throw new VisualMarkupExportError("Canvas blocked");
      },
    });
    const { result: errHook } = renderHook(() => useImageStudioActions(markupErrParams));
    await act(async () => {
      await errHook.current.handleGenerate();
    });
    expect(mockToastError).toHaveBeenCalledWith("studioMarkupExportFailed");
  });

  it("blocks handleGenerate when buildFinalPrompt(prompt, negativePrompt) exceeds 1500 chars on OpenUncensored model", async () => {
    const params = buildParams({
      mode: "create",
      model: "qwen-image-3-uncensored",
      prompt: "a".repeat(1490),
      negativePrompt: "extra blurry",
    });
    const { result } = renderHook(() => useImageStudioActions(params));
    await act(async () => {
      await result.current.handleGenerate();
    });
    expect(mockPostGenerateImageRequest).not.toHaveBeenCalled();
  });
});
