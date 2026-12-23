import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  executeStudioGeneration,
  type ExecuteStudioGenerationParams,
} from "./studioActionExecution";

const mockUploadReferenceImages = vi.fn();
const mockPostGenerateImageRequest = vi.fn();
const mockParseImageApiResponse = vi.fn();

vi.mock("@/lib/features/image-gen/studioHelpers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/features/image-gen/studioHelpers")>();
  return {
    ...actual,
    uploadReferenceImages: (...args: unknown[]) => mockUploadReferenceImages(...args),
    postGenerateImageRequest: (...args: unknown[]) => mockPostGenerateImageRequest(...args),
    parseImageApiResponse: (...args: unknown[]) => mockParseImageApiResponse(...args),
  };
});

function buildExecParams(
  overrides: Partial<ExecuteStudioGenerationParams> = {}
): ExecuteStudioGenerationParams {
  return {
    mode: "create",
    conversationId: "conv-1",
    finalPrompt: "test prompt",
    effectiveBatch: 1,
    referenceImages: [],
    options: {
      model: "gemini-nano-banana-3",
      aspectRatio: "1:1",
      resolution: "2K",
      style: "none",
      isEnhancerOn: false,
    },
    isUnmounted: () => false,
    onProgress: vi.fn(),
    t: (k: string) => k,
    ...overrides,
  };
}

describe("studioActionExecution (Feature 3, 4, 6A, 6B, 6C)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("Feature 3 & 6B: promotes only image ref to base_image, keeps PDF in reference, and preserves external handoff isolation", async () => {
    const pdf = new File(["pdf"], "spec.pdf", { type: "application/pdf" });
    const img = new File(["png"], "base.png", { type: "image/png" });
    const mask = new File(["mask"], "mask.png", { type: "image/png" });

    mockUploadReferenceImages
      .mockResolvedValueOnce(["u/conv-1/base-1.png"])
      .mockResolvedValueOnce(["u/conv-1/ref-2.pdf"])
      .mockResolvedValueOnce(["u/conv-1/mask-1.png"]);

    const fetchMock = vi.fn().mockResolvedValueOnce(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    mockParseImageApiResponse.mockResolvedValueOnce({ success: true });
    const onEditMaskSuccess = vi.fn();

    const result = await executeStudioGeneration(
      buildExecParams({
        mode: "edit_mask",
        referenceImages: [pdf, img],
        sourceImage: {
          id: "active-1",
          url: "https://ex/a.png",
          prompt: "a",
          storagePath: "u/a.png",
          interactionId: "int-active",
        },
        sourceHandoff: {
          storagePath: "u/handoff.png",
          url: "https://ex/h.png",
          interactionId: "int-handoff",
        },
        hasMaskStroke: true,
        exportMaskFile: async () => mask,
        onEditMaskSuccess,
      })
    );

    expect(result).toEqual({ successCount: 1, upscaledCount: 0, createdCount: 1 });
    expect(mockUploadReferenceImages).toHaveBeenNthCalledWith(
      1,
      [img],
      "conv-1",
      "studioRefUploadFailed",
      "base_image"
    );
    expect(mockUploadReferenceImages).toHaveBeenNthCalledWith(
      2,
      [pdf],
      "conv-1",
      "studioRefUploadFailed"
    );
    expect(mockUploadReferenceImages).toHaveBeenNthCalledWith(
      3,
      [mask],
      "conv-1",
      "studioRefUploadFailed",
      "mask"
    );

    const sentBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(sentBody.baseImageStoragePath).toBe("u/conv-1/base-1.png");
    expect(sentBody.maskStoragePath).toBe("u/conv-1/mask-1.png");
    expect(sentBody.options.referenceImagePaths).toEqual(["u/conv-1/ref-2.pdf"]);
    expect(sentBody.parentMessageId).toBeUndefined(); // external handoff doesn't attach activeImage.id
    expect(sentBody.previousInteractionId).toBeUndefined(); // hard mask drops previous_interaction_id
    expect(onEditMaskSuccess).toHaveBeenCalledOnce();
  });

  it("Feature 4: visual_markup_cutout uploads markup PNG, strips referenceImagePaths, and triggers onMarkupSuccess", async () => {
    const markupFile = new File(["mk"], "markup.png", { type: "image/png" });
    mockUploadReferenceImages.mockResolvedValueOnce(["u/conv-1/markup-1.png"]);
    mockPostGenerateImageRequest.mockResolvedValueOnce({
      success: true,
      data: { messages: [{ id: "m1" }] },
    });
    const onMarkupSuccess = vi.fn();
    const extraRef = new File(["extra"], "ignored.png", { type: "image/png" });

    const result = await executeStudioGeneration(
      buildExecParams({
        mode: "layers",
        activeSourcePath: "u/conv-1/src.png",
        sourceImage: { id: "img-1", url: "https://ex/src.png", prompt: "s" },
        referenceImages: [extraRef],
        exportVisualMarkupFile: async () => markupFile,
        onMarkupSuccess,
        options: {
          model: "gemini-nano-banana-3",
          aspectRatio: "1:1",
          resolution: "2K",
          layersPreset: "visual_markup_cutout",
          style: "none",
          isEnhancerOn: false,
        },
      })
    );

    expect(mockUploadReferenceImages).toHaveBeenCalledTimes(1);
    expect(mockUploadReferenceImages).toHaveBeenCalledWith(
      [markupFile],
      "conv-1",
      "studioRefUploadFailed",
      "markup"
    );
    const genBody = mockPostGenerateImageRequest.mock.calls[0]?.[0];
    expect(genBody.markupStoragePath).toBe("u/conv-1/markup-1.png");
    expect(genBody.options.referenceImagePaths).toBeUndefined();
    expect(onMarkupSuccess).toHaveBeenCalledOnce();
    expect(result).toEqual({ successCount: 1, upscaledCount: 0, createdCount: 1 });
  });

  it("Feature 6C: counts upscaledCount from data.messages.length in upscale batch", async () => {
    mockUploadReferenceImages.mockResolvedValueOnce(["u/1.png", "u/2.png", "u/3.png"]);
    mockPostGenerateImageRequest.mockResolvedValueOnce({
      success: true,
      data: { messages: [{ id: "u1" }, { id: "u2" }, { id: "u3" }] },
    });

    const result = await executeStudioGeneration(
      buildExecParams({
        mode: "upscale",
        referenceImages: [
          new File(["1"], "1.png", { type: "image/png" }),
          new File(["2"], "2.png", { type: "image/png" }),
          new File(["3"], "3.png", { type: "image/png" }),
        ],
      })
    );

    expect(result).toEqual({ successCount: 1, upscaledCount: 3, createdCount: 3 });
  });

  it("TC-A3-01: sends single upload + single batchSize=3 request and surfaces partialFailures", async () => {
    const ref1 = new File(["1"], "1.png", { type: "image/png" });
    const ref2 = new File(["2"], "2.png", { type: "image/png" });
    mockUploadReferenceImages.mockResolvedValueOnce(["u/conv-1/r1.png", "u/conv-1/r2.png"]);
    mockPostGenerateImageRequest.mockResolvedValueOnce({
      success: true,
      data: { messages: [{ id: "m1" }, { id: "m2" }], partialFailures: 1 },
    });

    const result = await executeStudioGeneration(
      buildExecParams({
        mode: "create",
        effectiveBatch: 3,
        referenceImages: [ref1, ref2],
      })
    );

    expect(mockUploadReferenceImages).toHaveBeenCalledTimes(1);
    expect(mockPostGenerateImageRequest).toHaveBeenCalledTimes(1);
    expect(mockPostGenerateImageRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        batchSize: 3,
        options: expect.objectContaining({
          referenceImagePaths: ["u/conv-1/r1.png", "u/conv-1/r2.png"],
        }),
      }),
      expect.anything()
    );
    expect(result).toEqual({
      successCount: 1,
      upscaledCount: 0,
      createdCount: 2,
      partialFailures: 1,
    });
  });

  it("does NOT call uploadReferenceImages when model is qwen-image-3-uncensored or chroma even if referenceImages is non-empty", async () => {
    const refFile = new File(["img"], "ref.png", { type: "image/png" });
    mockPostGenerateImageRequest.mockResolvedValueOnce({
      success: true,
      data: { messages: [{ id: "m-ou" }] },
    });

    await executeStudioGeneration(
      buildExecParams({
        mode: "create",
        referenceImages: [refFile],
        options: {
          model: "qwen-image-3-uncensored",
          aspectRatio: "1:1",
          resolution: "1K",
          style: "none",
          isEnhancerOn: false,
        },
      })
    );

    expect(mockUploadReferenceImages).not.toHaveBeenCalled();
  });
});
