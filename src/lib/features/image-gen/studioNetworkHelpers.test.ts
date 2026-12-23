import { describe, it, expect, vi, afterEach } from "vitest";
import { STUDIO_REF_IMAGE_MAX_BYTES } from "@/lib/features/files/uploadPresentation";
import {
  ReferenceImageUploadError,
  buildVariationPrompt,
  fetchStudioBatchQuota,
  parseImageApiResponse,
  postGenerateImageRequest,
  requestImageVariation,
  resolveBatchFailureReason,
  uploadReferenceImages,
} from "./studioNetworkHelpers";

describe("studioNetworkHelpers (TC-NET-01)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("parses JSON response cleanly and surfaces structured 400/504/non-JSON errors", async () => {
    const okRes = new Response(JSON.stringify({ success: true, data: { id: "1" } }), {
      status: 200,
    });
    await expect(parseImageApiResponse(okRes, "fallback")).resolves.toEqual({
      success: true,
      data: { id: "1" },
    });

    const badJsonRes = new Response(JSON.stringify({ error: { message: "Mask mismatch" } }), {
      status: 400,
    });
    await expect(parseImageApiResponse(badJsonRes, "fallback")).rejects.toThrow("Mask mismatch");

    const gatewayTimeoutRes = new Response("<html>Gateway Time-out</html>", { status: 504 });
    await expect(parseImageApiResponse(gatewayTimeoutRes, "fallback", "Timed out")).rejects.toThrow(
      "Timed out"
    );

    const invalidOkBody = new Response("not-json", { status: 200 });
    await expect(parseImageApiResponse(invalidOkBody, "Invalid payload")).rejects.toThrow(
      "Invalid payload"
    );
  });

  it("posts generate-image payload with headers and uploads signed reference images", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              uploads: [{ signedUrl: "https://storage.test/put-1", storagePath: "u/ref-1.png" }],
            },
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const postResult = await postGenerateImageRequest({ prompt: "cup" }, "fail");
    expect(postResult.success).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/generate-image",
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
      })
    );

    const file = new File(["img"], "ref.png", { type: "image/png" });
    const paths = await uploadReferenceImages([file], "conv-1", "Upload fail", "base_image");
    expect(paths).toEqual(["u/ref-1.png"]);
  });

  it("throws ReferenceImageUploadError on invalid signed upload payload or failed PUT", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { uploads: [] } }), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              uploads: [{ signedUrl: "https://storage.test/put-2", storagePath: "u/ref-2.png" }],
            },
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(new Response(null, { status: 413 }));
    vi.stubGlobal("fetch", fetchMock);

    const file = new File(["img"], "ref.png", { type: "image/png" });
    await expect(uploadReferenceImages([file], "conv-1", "Upload error")).rejects.toBeInstanceOf(
      ReferenceImageUploadError
    );
    await expect(uploadReferenceImages([file], "conv-1", "Upload error")).rejects.toThrow(
      "Upload error (HTTP 413)"
    );
    await expect(uploadReferenceImages([], "conv-1")).resolves.toEqual([]);
  });

  it("resolves batch failure reason only when successCount is zero", () => {
    const rejected: PromiseSettledResult<unknown>[] = [
      { status: "rejected", reason: new Error("Boom") },
    ];
    expect(resolveBatchFailureReason(rejected, 1)).toBeNull();
    expect(resolveBatchFailureReason(rejected, 0)?.message).toBe("Boom");
    expect(
      resolveBatchFailureReason([{ status: "rejected", reason: "String failure" }], 0)?.message
    ).toBe("String failure");
    expect(buildVariationPrompt("sunset")).toContain("sunset");
  });

  it("rejects oversized (>40MB) source blobs on requestImageVariation and fetches batch quota", async () => {
    const oversizedBlob = { size: STUDIO_REF_IMAGE_MAX_BYTES + 1, type: "image/png" } as Blob;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        headers: new Headers({ "content-type": "image/png" }),
        blob: async () => oversizedBlob,
      } as Response)
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { rank: "pro", maxBatchSize: 4, quotas: {} } }), {
          status: 200,
        })
      )
      .mockRejectedValueOnce(new Error("Network offline"));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      requestImageVariation({
        imageUrl: "https://example.com/a.png",
        originalPrompt: "lamp",
        conversationId: "conv-1",
        model: "gemini-nano-banana-3",
        aspectRatio: "1:1",
      })
    ).rejects.toBeInstanceOf(ReferenceImageUploadError);

    await expect(fetchStudioBatchQuota()).resolves.toEqual({
      rank: "pro",
      maxBatchSize: 4,
      quotas: {},
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/batch-gen-quota", { cache: "no-store" });

    const onError = vi.fn();
    await expect(fetchStudioBatchQuota(onError)).resolves.toBeNull();
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("TC-PARITY: resolves empty MIME .mov fallback and maps HTTP 415/413 PUT errors to structured error codes", async () => {
    const emptyMov = new File(["mov"], "scene.mov", { type: "" });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              uploads: [{ signedUrl: "https://storage.test/put-mov", storagePath: "u/ref-1.mov" }],
            },
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(new Response(null, { status: 415 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      uploadReferenceImages([emptyMov], "conv-1", "Upload error", "markup")
    ).rejects.toMatchObject({
      code: "UNSUPPORTED_MEDIA_TYPE",
    });

    const signCallBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(signCallBody.purpose).toBe("markup");
    expect(signCallBody.files[0].mimeType).toBe("video/quicktime");

    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              uploads: [{ signedUrl: "https://storage.test/put-big", storagePath: "u/ref-2.png" }],
            },
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(new Response(null, { status: 413 }));
    const bigPng = new File(["png"], "big.png", { type: "image/png" });
    await expect(uploadReferenceImages([bigPng], "conv-1", "Upload error")).rejects.toMatchObject({
      code: "PAYLOAD_TOO_LARGE",
    });
  });

  it("falls back to gemini-nano-banana-2.1 when requestImageVariation is called with an OpenUncensored model", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(new Blob(["img"], { type: "image/png" }), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              uploads: [{ signedUrl: "https://storage.test/put-v", storagePath: "u/ref-v.png" }],
            },
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await requestImageVariation({
      imageUrl: "https://example.com/a.png",
      originalPrompt: "portrait",
      conversationId: "conv-1",
      model: "qwen-image-3-uncensored",
      aspectRatio: "1:1",
    });

    const genBody = JSON.parse(String(fetchMock.mock.calls[3]?.[1]?.body));
    expect(genBody.options.model).toBe("gemini-nano-banana-2.1");
  });
});
