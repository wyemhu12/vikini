import { describe, it, expect, vi, beforeEach } from "vitest";
import { GeminiNativeImageProvider } from "./GeminiNativeImageProvider";
import { INLINE_REF_IMAGE_THRESHOLD_BYTES } from "../nb3InteractionsService.server";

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

function mockValidInteractionResponse() {
  mockInteractionsCreate.mockResolvedValueOnce({
    id: "int-123",
    status: "completed",
    steps: [
      {
        type: "model_output",
        content: [{ type: "image", mime_type: "image/png", data: "aGVsbG8=" }],
      },
    ],
  });
}

describe("GeminiNativeImageProvider (Interactions API)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GEMINI_API_KEY = "server-env-key";
    mockFilesDelete.mockResolvedValue({});
  });

  it("sends inline images via Interactions API when total <= 15MB without calling Files API", async () => {
    mockValidInteractionResponse();
    const provider = new GeminiNativeImageProvider();
    const buf1 = Buffer.from("img-one");
    const buf2 = Buffer.from("img-two");

    const results = await provider.generate("Upscale style", {
      model: "gemini-3.1-flash-image",
      resolvedReferenceImages: [
        { buffer: buf1, mimeType: "image/png", sizeBytes: 5 * 1024 * 1024, filename: "ref-1.png" },
        { buffer: buf2, mimeType: "image/jpeg", sizeBytes: 5 * 1024 * 1024, filename: "ref-2.jpg" },
      ],
    });

    expect(results).toHaveLength(1);
    expect(results[0].interactionId).toBe("int-123");
    expect(mockFilesUpload).not.toHaveBeenCalled();
    expect(mockInteractionsCreate).toHaveBeenCalledTimes(1);

    const payload = mockInteractionsCreate.mock.calls[0][0] as { input: unknown[] };
    expect(payload.input).toEqual([
      { type: "image", mime_type: "image/png", data: buf1.toString("base64") },
      { type: "image", mime_type: "image/jpeg", data: buf2.toString("base64") },
      { type: "text", text: "Upscale style" },
    ]);
  });

  it("uses Gemini Files API on BYOK client when total > 15MB and deletes files in finally", async () => {
    mockValidInteractionResponse();
    mockFilesUpload
      .mockResolvedValueOnce({
        name: "files/temp-1",
        uri: "https://generativelanguage.googleapis.com/v1beta/files/temp-1",
        mimeType: "image/png",
      })
      .mockResolvedValueOnce({
        name: "files/temp-2",
        uri: "https://generativelanguage.googleapis.com/v1beta/files/temp-2",
        mimeType: "image/webp",
      });

    const provider = new GeminiNativeImageProvider();
    const overThresholdEach = Math.ceil(INLINE_REF_IMAGE_THRESHOLD_BYTES / 2) + 1024;

    const results = await provider.generate(
      "Blend styles",
      {
        model: "gemini-nano-banana-3",
        resolvedReferenceImages: [
          {
            buffer: Buffer.from("big-1"),
            mimeType: "image/png",
            sizeBytes: overThresholdEach,
            filename: "ref-1.png",
          },
          {
            buffer: Buffer.from("big-2"),
            mimeType: "image/webp",
            sizeBytes: overThresholdEach,
            filename: "ref-2.webp",
          },
        ],
      },
      "user-byok-key"
    );

    expect(results).toHaveLength(1);
    expect(mockGoogleGenAICtor).toHaveBeenCalledWith({
      apiKey: "user-byok-key",
      apiVersion: "v1beta",
      httpOptions: { apiVersion: "v1beta", timeout: 300_000 },
    });
    expect(mockFilesUpload).toHaveBeenCalledTimes(2);
    expect(mockFilesDelete).toHaveBeenCalledTimes(2);
  });

  it("still deletes uploaded Gemini files in finally when interactions.create throws", async () => {
    mockFilesUpload.mockResolvedValueOnce({
      name: "files/temp-fail",
      uri: "https://generativelanguage.googleapis.com/v1beta/files/temp-fail",
      mimeType: "image/png",
    });
    mockInteractionsCreate.mockRejectedValueOnce(new Error("Upstream 503"));

    const provider = new GeminiNativeImageProvider();
    await expect(
      provider.generate("Test", {
        model: "gemini-nano-banana-3",
        resolvedReferenceImages: [
          {
            buffer: Buffer.from("huge"),
            mimeType: "image/png",
            sizeBytes: INLINE_REF_IMAGE_THRESHOLD_BYTES + 1,
            filename: "ref-huge.png",
          },
        ],
      })
    ).rejects.toThrow("Upstream 503");

    expect(mockFilesDelete).toHaveBeenCalledTimes(1);
    expect(mockFilesDelete).toHaveBeenCalledWith({ name: "files/temp-fail" });
  });
});
