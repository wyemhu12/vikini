import { describe, it, expect, vi, beforeEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  INLINE_REF_IMAGE_THRESHOLD_BYTES,
  runNb3ImageInteraction,
} from "./nb3InteractionsService.server";

const mockInteractionsCreate = vi.fn();
const mockFilesUpload = vi.fn();
const mockFilesDelete = vi.fn();
const mockGoogleGenAICtor = vi.fn();

vi.mock("@/lib/env", () => ({}));

vi.mock("@google/genai", () => ({
  GoogleGenAI: class MockGoogleGenAI {
    interactions = { create: mockInteractionsCreate };
    files = { upload: mockFilesUpload, delete: mockFilesDelete };
    constructor(opts: unknown) {
      mockGoogleGenAICtor(opts);
    }
  },
}));

function makePngBuffer(width: number, height: number, totalSize?: number): Buffer {
  const buf = Buffer.alloc(Math.max(24, totalSize ?? 24));
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write("IHDR", 12, "ascii");
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

function makeJpegBuffer(width: number, height: number): Buffer {
  const sof0 = Buffer.alloc(11);
  sof0[0] = 0xff;
  sof0[1] = 0xd8;
  sof0[2] = 0xff;
  sof0[3] = 0xc0;
  sof0.writeUInt16BE(7, 4);
  sof0[6] = 8;
  sof0.writeUInt16BE(height, 7);
  sof0.writeUInt16BE(width, 9);
  return sof0;
}

function createMockSupabase(buffersByPath: Record<string, Buffer>) {
  return {
    storage: {
      from: vi.fn().mockReturnValue({
        download: vi.fn().mockImplementation(async (path: string) => {
          const buf = buffersByPath[path];
          if (!buf) return { data: null, error: { message: "Not found" } };
          return {
            data: {
              size: buf.byteLength,
              arrayBuffer: async () =>
                buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
            },
            error: null,
          };
        }),
      }),
    },
  } as unknown as SupabaseClient;
}

describe("nb3InteractionsService.server (TC-NB3-02, TC-NB3-06..08, TC-NB3-12, NP-03, NP-07)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GEMINI_API_KEY = "server-env-key";
    mockFilesDelete.mockResolvedValue({});
  });

  it("TC-NB3-02: initializes v1beta client with 300_000ms timeout and uses BYOK key exclusively when provided", async () => {
    mockInteractionsCreate.mockResolvedValueOnce({
      id: "int-1",
      status: "completed",
      steps: [
        {
          type: "model_output",
          content: [{ type: "image", mime_type: "image/png", data: "T0s=" }],
        },
      ],
    });

    await runNb3ImageInteraction({
      byokKey: "user-byok-secret",
      model: "gemini-nano-banana-3",
      mode: "create",
      prompt: "compass",
    });

    expect(mockGoogleGenAICtor).toHaveBeenCalledWith({
      apiKey: "user-byok-secret",
      apiVersion: "v1beta",
      httpOptions: { apiVersion: "v1beta", timeout: 300_000 },
    });
    expect(mockInteractionsCreate).toHaveBeenCalledWith(
      expect.objectContaining({ model: "gemini-nano-banana-3" }),
      expect.objectContaining({
        timeout_ms: expect.any(Number),
      })
    );
    const createOpts = mockInteractionsCreate.mock.calls[0]?.[1] as { timeout_ms?: number };
    expect(createOpts.timeout_ms).toBeLessThanOrEqual(285_000);
    expect(createOpts.timeout_ms).toBeGreaterThan(280_000);
  });

  it("TC-NB3-06 & NP-07: sequentially spills 14 reference images > 15MB to Gemini Files API and deletes them in finally on failure", async () => {
    const eachBytes = 2 * 1024 * 1024; // 14 * 2MB = 28MB (> 15MB, <= 150MB)
    const buffersByPath: Record<string, Buffer> = {};
    const paths: string[] = [];
    for (let i = 0; i < 14; i++) {
      const p = `u/c/ref-${i}.png`;
      paths.push(p);
      buffersByPath[p] = makePngBuffer(1024, 1024, eachBytes);
    }

    let uploadCounter = 0;
    mockFilesUpload.mockImplementation(async () => {
      uploadCounter += 1;
      return {
        name: `files/ref-${uploadCounter}`,
        uri: `https://generativelanguage.googleapis.com/v1beta/files/ref-${uploadCounter}`,
        mimeType: "image/png",
      };
    });
    mockInteractionsCreate.mockRejectedValueOnce(new Error("Upstream failure"));

    await expect(
      runNb3ImageInteraction({
        supabase: createMockSupabase(buffersByPath),
        model: "gemini-nano-banana-3",
        mode: "create",
        prompt: "merge 14 refs",
        inputImagePaths: paths,
      })
    ).rejects.toThrow("Upstream failure");

    expect(mockFilesUpload).toHaveBeenCalledTimes(14);
    expect(mockFilesDelete).toHaveBeenCalledTimes(14);
    expect(mockFilesDelete).toHaveBeenCalledWith({ name: "files/ref-1" });
    expect(mockFilesDelete).toHaveBeenCalledWith({ name: "files/ref-14" });
  });

  it("TC-NB3-08: blocks 8K upscale before calling Gemini when input image < 2048px", async () => {
    const smallPng = makePngBuffer(1024, 1024);
    const supabase = createMockSupabase({ "u/c/gen-1.png": smallPng });

    await expect(
      runNb3ImageInteraction({
        supabase,
        model: "gemini-nano-banana-3",
        mode: "upscale",
        resolution: "8K",
        inputImagePaths: ["u/c/gen-1.png"],
      })
    ).rejects.toMatchObject({ statusCode: 400, code: "UPSCALE_8K_SOURCE_TOO_SMALL" });

    expect(mockInteractionsCreate).not.toHaveBeenCalled();
    expect(INLINE_REF_IMAGE_THRESHOLD_BYTES).toBe(15 * 1024 * 1024);
  });

  it("TC-NB3-07 & NP-03: rejects non-PNG mask or dimension mismatch before calling Gemini", async () => {
    const base = makePngBuffer(1024, 768);
    const jpegMask = makeJpegBuffer(1024, 768);
    const wrongSizePngMask = makePngBuffer(512, 512);

    await expect(
      runNb3ImageInteraction({
        supabase: createMockSupabase({ "u/c/base.png": base, "u/c/mask.jpg": jpegMask }),
        model: "gemini-nano-banana-3",
        mode: "edit_mask",
        prompt: "edit",
        baseImageStoragePath: "u/c/base.png",
        maskImageStoragePath: "u/c/mask.jpg",
      })
    ).rejects.toThrow("PNG");

    await expect(
      runNb3ImageInteraction({
        supabase: createMockSupabase({
          "u/c/base.png": base,
          "u/c/mask.png": wrongSizePngMask,
        }),
        model: "gemini-nano-banana-3",
        mode: "edit_mask",
        prompt: "edit",
        baseImageStoragePath: "u/c/base.png",
        maskImageStoragePath: "u/c/mask.png",
      })
    ).rejects.toThrow("dimensions");

    expect(mockInteractionsCreate).not.toHaveBeenCalled();
  });

  it("TC-NB3-12: falls back to storagePath image when previous_interaction_id is expired/not-found", async () => {
    const sourcePng = makePngBuffer(1024, 1024);
    mockInteractionsCreate
      .mockRejectedValueOnce(new Error("404 previous_interaction_id expired"))
      .mockResolvedValueOnce({
        id: "int-new-2",
        status: "completed",
        steps: [
          {
            type: "model_output",
            content: [{ type: "image", mime_type: "image/png", data: "T0s=" }],
          },
        ],
      });

    const out = await runNb3ImageInteraction({
      supabase: createMockSupabase({ "u/c/gen-old.png": sourcePng }),
      model: "gemini-nano-banana-3",
      mode: "edit_mask",
      prompt: "make sky golden",
      previousInteractionId: "int-expired",
      fallbackSourceStoragePath: "u/c/gen-old.png",
    });

    expect(mockInteractionsCreate).toHaveBeenCalledTimes(2);
    expect(mockInteractionsCreate.mock.calls[0][0].previous_interaction_id).toBe("int-expired");
    expect(mockInteractionsCreate.mock.calls[1][0].previous_interaction_id).toBeUndefined();
    expect(out.parsed.interactionId).toBe("int-new-2");
  });

  it("TC-PARITY: supports Hard Mask + extra refs, visual_markup_cutout 2-image pair, and skips PDF sourceAssetInput on previousInteractionId", async () => {
    const basePng = makePngBuffer(800, 600);
    const maskPng = makePngBuffer(800, 600);
    const extraPng = makePngBuffer(400, 400);
    const pdfBuf = Buffer.from("%PDF-1.7\nhello");
    mockInteractionsCreate
      .mockResolvedValueOnce({
        id: "int-mask-refs",
        status: "completed",
        steps: [
          {
            type: "model_output",
            content: [{ type: "image", mime_type: "image/png", data: "T0s=" }],
          },
        ],
      })
      .mockResolvedValueOnce({
        id: "int-prev-pdf",
        status: "completed",
        steps: [
          {
            type: "model_output",
            content: [{ type: "image", mime_type: "image/png", data: "T0s=" }],
          },
        ],
      })
      .mockResolvedValueOnce({
        id: "int-markup",
        status: "completed",
        steps: [
          {
            type: "model_output",
            content: [{ type: "image", mime_type: "image/png", data: "Q1VU" }],
          },
        ],
      });

    await runNb3ImageInteraction({
      supabase: createMockSupabase({
        "u/c/base-1.png": basePng,
        "u/c/mask-1.png": maskPng,
        "u/c/ref-1.png": extraPng,
      }),
      model: "gemini-nano-banana-3",
      mode: "edit_mask",
      prompt: "insert hat",
      baseImageStoragePath: "u/c/base-1.png",
      maskImageStoragePath: "u/c/mask-1.png",
      inputImagePaths: ["u/c/ref-1.png"],
    });
    const maskInput = mockInteractionsCreate.mock.calls[0][0].input as Array<{ type: string }>;
    expect(maskInput).toHaveLength(4); // base, mask, ref, text

    const prevPdfOut = await runNb3ImageInteraction({
      supabase: createMockSupabase({ "u/c/ref-doc.pdf": pdfBuf }),
      model: "gemini-nano-banana-3",
      mode: "edit_mask",
      prompt: "match guide",
      previousInteractionId: "int-prev-1",
      inputImagePaths: ["u/c/ref-doc.pdf"],
      captureSourceAsset: true,
    });
    expect(prevPdfOut.sourceAssetInput).toBeUndefined();

    const markupOut = await runNb3ImageInteraction({
      supabase: createMockSupabase({
        "u/c/base-clean.png": basePng,
        "u/c/markup-ov.png": maskPng,
      }),
      model: "gemini-nano-banana-3",
      mode: "layers",
      layersPreset: "visual_markup_cutout",
      markupImageStoragePath: "u/c/markup-ov.png",
      fallbackSourceStoragePath: "u/c/base-clean.png",
      captureSourceAsset: true,
    });
    expect(markupOut.parsed.layers?.[0]?.label).toBe("Cutout 1");
    expect(markupOut.sourceAssetInput?.mimeType).toBe("image/png");
  });

  it("TC-PARITY: preserves additionalRefs + customDimensions on expired retry and honors AbortSignal", async () => {
    const sourcePng = makePngBuffer(1024, 1024);
    const refPng = makePngBuffer(512, 512);
    mockInteractionsCreate
      .mockRejectedValueOnce(new Error("404 interaction not found"))
      .mockResolvedValueOnce({
        id: "int-retry-refs",
        status: "completed",
        steps: [
          {
            type: "model_output",
            content: [{ type: "image", mime_type: "image/png", data: "T0s=" }],
          },
        ],
      });

    await runNb3ImageInteraction({
      supabase: createMockSupabase({
        "u/c/gen-old.png": sourcePng,
        "u/c/ref-extra.png": refPng,
      }),
      model: "gemini-nano-banana-3",
      mode: "create",
      prompt: "reframe banner",
      previousInteractionId: "int-old",
      fallbackSourceStoragePath: "u/c/gen-old.png",
      inputImagePaths: ["u/c/ref-extra.png"],
      customDimensions: { width: 1600, height: 400 },
    });

    const retryPayload = mockInteractionsCreate.mock.calls[1][0];
    expect(retryPayload.input).toHaveLength(3); // fallback source, ref-extra, text
    expect(retryPayload.response_format[1].aspect_ratio).toBeUndefined();
    expect(JSON.stringify(retryPayload.input)).toContain("1600x400");

    const ac = new AbortController();
    ac.abort();
    await expect(
      runNb3ImageInteraction({
        model: "gemini-nano-banana-3",
        mode: "create",
        prompt: "aborted call",
        signal: ac.signal,
      })
    ).rejects.toThrow("aborted");
  });
});
