import { describe, it, expect, vi, beforeEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { persistStudioOutputs } from "./studioPersistence.server";

const mockSaveMessage = vi.fn();
const mockRemoveOwned = vi.fn();

vi.mock("@/lib/features/chat/messages", () => ({
  saveMessage: (...args: unknown[]) => mockSaveMessage(...args),
}));

vi.mock("@/lib/core/storageCleanup", () => ({
  removeOwnedStoragePaths: (...args: unknown[]) => mockRemoveOwned(...args),
}));

const PNG_TINY_B64 = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x04, 0x00, 0x00, 0x00, 0x04, 0x00,
]).toString("base64");

function makeMockSupabase(uploadImpl?: ReturnType<typeof vi.fn>) {
  const uploadMock = uploadImpl ?? vi.fn().mockResolvedValue({ error: null });
  const createSignedUrlMock = vi.fn().mockImplementation(async (path: string) => ({
    data: { signedUrl: `https://signed.example/${path}` },
    error: null,
  }));
  const dbDeleteInMock = vi.fn().mockResolvedValue({ error: null });
  const dbDeleteMock = vi.fn().mockReturnValue({ in: dbDeleteInMock });

  return {
    supabase: {
      storage: {
        from: vi.fn().mockReturnValue({
          upload: uploadMock,
          createSignedUrl: createSignedUrlMock,
          getPublicUrl: vi.fn().mockReturnValue({ data: { publicUrl: "https://pub/x" } }),
        }),
      },
      from: vi.fn().mockReturnValue({ delete: dbDeleteMock }),
    } as unknown as SupabaseClient,
    uploadMock,
    createSignedUrlMock,
    dbDeleteInMock,
  };
}

describe("studioPersistence.server (TC-NB3-08, TC-NB3-09, TC-NB3-10, NP-06)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRemoveOwned.mockResolvedValue(undefined);
  });

  it("TC-NB3-08 & NP-06: persists N upscale messages and rolls back BOTH DB and Storage if saveMessage fails mid-batch", async () => {
    const { supabase, dbDeleteInMock } = makeMockSupabase();
    mockSaveMessage
      .mockResolvedValueOnce({ id: "msg-1", meta: { imageUrl: "u1" } })
      .mockResolvedValueOnce({ id: "msg-2", meta: { imageUrl: "u2" } })
      .mockRejectedValueOnce(new Error("DB timeout on #3"));

    await expect(
      persistStudioOutputs({
        supabase,
        userId: "user@example.com",
        conversationId: "conv-1",
        mode: "upscale",
        prompt: "",
        model: "gemini-nano-banana-3",
        resolution: "4K",
        parsed: {
          interactionId: "int-1",
          images: [
            { dataBase64: PNG_TINY_B64, mimeType: "image/png" },
            { dataBase64: PNG_TINY_B64, mimeType: "image/png" },
            { dataBase64: PNG_TINY_B64, mimeType: "image/png" },
          ],
        },
      })
    ).rejects.toThrow("DB timeout on #3");

    expect(dbDeleteInMock).toHaveBeenCalledWith("id", ["msg-1", "msg-2"]);
    expect(mockRemoveOwned).toHaveBeenCalledTimes(1);
    expect(mockRemoveOwned.mock.calls[0][2]).toHaveLength(3);
  });

  it("TC-NB3-09: uploads sanitized SVG with text/plain MIME + download disposition and supports SVG-only fallback", async () => {
    const { supabase, uploadMock, createSignedUrlMock } = makeMockSupabase();
    mockSaveMessage.mockImplementation(async (_u, _c, _r, _content, meta) => ({
      id: "msg-svg",
      meta,
    }));

    const out = await persistStudioOutputs({
      supabase,
      userId: "user@example.com",
      conversationId: "conv-1",
      mode: "svg_layering",
      prompt: "poster",
      model: "gemini-nano-banana-3",
      parsed: {
        interactionId: "int-svg",
        images: [], // No PNG preview returned
        svgText:
          '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><g id="l1"/></svg>',
      },
    });

    expect(uploadMock).toHaveBeenCalledWith(
      expect.stringMatching(/^user@example\.com\/conv-1\/svg-.*\.svg$/),
      expect.any(Buffer),
      { contentType: "text/plain", upsert: false }
    );
    expect(createSignedUrlMock).toHaveBeenCalledWith(expect.any(String), expect.any(Number), {
      download: "vikini-layered.svg",
    });
    expect(out.messages[0]?.meta?.hasSvgOnlyPreview).toBe(true);
    expect(out.messages[0]?.meta?.imageUrl).toBe("");
    expect(
      (out.messages[0]?.meta?.svgAsset as { layerCount: number } | undefined)?.layerCount
    ).toBe(1);
  });

  it("maps 413 storage upload limit error to AppError(413, OUTPUT_TOO_LARGE) and rolls back partial uploads", async () => {
    const uploadMock = vi
      .fn()
      .mockResolvedValueOnce({ error: null }) // primary gen ok
      .mockResolvedValueOnce({ error: null }) // layer 0 ok
      .mockResolvedValueOnce({
        error: { message: "The object exceeded the maximum allowed size" },
      }); // layer 1 413
    const { supabase } = makeMockSupabase(uploadMock);

    await expect(
      persistStudioOutputs({
        supabase,
        userId: "user@example.com",
        conversationId: "conv-1",
        mode: "layers",
        prompt: "",
        model: "gemini-nano-banana-3",
        parsed: {
          interactionId: "int-lay",
          images: [{ dataBase64: PNG_TINY_B64, mimeType: "image/png" }],
          layers: [
            {
              index: 0,
              label: "Background",
              isBackground: true,
              dataBase64: PNG_TINY_B64,
              mimeType: "image/png",
            },
            {
              index: 1,
              label: "Layer 1",
              isBackground: false,
              dataBase64: PNG_TINY_B64,
              mimeType: "image/png",
            },
          ],
        },
      })
    ).rejects.toMatchObject({ statusCode: 413, code: "OUTPUT_TOO_LARGE" });

    expect(mockRemoveOwned).toHaveBeenCalledTimes(1);
    expect(mockRemoveOwned.mock.calls[0][2]).toHaveLength(2);
  });

  it("TC-PARITY: persists customDimensions, sets hasAlpha=true for single cutout, and tags batch upscale 3 images", async () => {
    const { supabase } = makeMockSupabase();
    mockSaveMessage.mockImplementation(async (_u, _c, _r, _content, meta) => ({
      id: `msg-${mockSaveMessage.mock.calls.length}`,
      meta,
    }));

    const cutoutOut = await persistStudioOutputs({
      supabase,
      userId: "user@example.com",
      conversationId: "conv-1",
      mode: "layers",
      prompt: "isolate cup",
      model: "gemini-nano-banana-3",
      parsed: {
        interactionId: "int-cut-1",
        images: [{ dataBase64: PNG_TINY_B64, mimeType: "image/png" }],
        layers: [
          {
            index: 0,
            label: "Cutout 1",
            isBackground: false,
            dataBase64: PNG_TINY_B64,
            mimeType: "image/png",
          },
        ],
      },
    });
    expect(cutoutOut.messages[0]?.meta?.hasAlpha).toBe(true);

    const upscaleOut = await persistStudioOutputs({
      supabase,
      userId: "user@example.com",
      conversationId: "conv-1",
      mode: "upscale",
      prompt: "",
      model: "gemini-nano-banana-3",
      resolution: "4K",
      parsed: {
        interactionId: "int-up-batch",
        images: [
          { dataBase64: PNG_TINY_B64, mimeType: "image/png" },
          { dataBase64: PNG_TINY_B64, mimeType: "image/png" },
          { dataBase64: PNG_TINY_B64, mimeType: "image/png" },
        ],
      },
    });
    expect(upscaleOut.messages).toHaveLength(3);
    expect(upscaleOut.messages.map((m) => m.meta?.upscaleIndex)).toEqual([0, 1, 2]);
    expect(upscaleOut.messages[0]?.meta?.upscaleTotal).toBe(3);

    const dimsOut = await persistStudioOutputs({
      supabase,
      userId: "user@example.com",
      conversationId: "conv-1",
      mode: "create",
      prompt: "banner",
      model: "gemini-nano-banana-3",
      customDimensions: { width: 1200, height: 600 },
      parsed: {
        interactionId: "int-dims",
        images: [{ dataBase64: PNG_TINY_B64, mimeType: "image/png" }],
      },
    });
    expect(
      (dimsOut.messages[0]?.meta?.originalOptions as { customDimensions?: unknown })
        ?.customDimensions
    ).toEqual({ width: 1200, height: 600 });
  });

  it("persists WebP images with .webp extension and image/webp contentType in both standard and upscale paths", async () => {
    const webpB64 = Buffer.from([
      0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]).toString("base64");
    const { supabase, uploadMock } = makeMockSupabase();
    mockSaveMessage.mockImplementation(async (_u, _c, _r, _content, meta) => ({
      id: "msg-webp",
      meta,
    }));

    await persistStudioOutputs({
      supabase,
      userId: "user@example.com",
      conversationId: "conv-1",
      mode: "create",
      prompt: "portrait",
      model: "qwen-image-3-uncensored",
      parsed: {
        interactionId: "",
        images: [{ dataBase64: webpB64, mimeType: "image/webp" }],
      },
    });
    expect(uploadMock).toHaveBeenCalledWith(
      expect.stringMatching(/^user@example\.com\/conv-1\/gen-.*\.webp$/),
      expect.any(Buffer),
      { contentType: "image/webp", upsert: false }
    );

    uploadMock.mockClear();
    await persistStudioOutputs({
      supabase,
      userId: "user@example.com",
      conversationId: "conv-1",
      mode: "upscale",
      prompt: "",
      model: "gemini-nano-banana-3",
      parsed: {
        interactionId: "int-webp-up",
        images: [{ dataBase64: webpB64, mimeType: "image/webp" }],
      },
    });
    expect(uploadMock).toHaveBeenCalledWith(
      expect.stringMatching(/^user@example\.com\/conv-1\/gen-.*\.webp$/),
      expect.any(Buffer),
      { contentType: "image/webp", upsert: false }
    );
  });
});
