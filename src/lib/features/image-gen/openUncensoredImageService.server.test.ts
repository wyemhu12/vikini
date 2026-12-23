import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError, ValidationError } from "@/lib/utils/errors";
import {
  buildOpenUncensoredImagePrompt,
  classifyOpenUncensoredImageError,
  mapAspectRatioToOpenUncensoredSize,
  runOpenUncensoredImageGeneration,
} from "./openUncensoredImageService.server";

const mockGenerate = vi.fn();
const mockGetClient = vi.fn();

vi.mock("@/lib/core/openUncensoredClient", () => ({
  getOpenUncensoredClient: () => mockGetClient(),
}));

const PNG_B64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]).toString(
  "base64"
);
const JPEG_B64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).toString("base64");
const WEBP_B64 = Buffer.from([
  0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]).toString("base64");
const HTML_B64 = Buffer.from("<html>not an image</html>").toString("base64");

describe("openUncensoredImageService.server (TC-OU-IMG-03)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetClient.mockReturnValue({ images: { generate: mockGenerate } });
  });

  it("maps aspect ratios to valid OpenUncensored sizes", () => {
    expect(mapAspectRatioToOpenUncensoredSize(undefined)).toBe("1024x1024");
    expect(mapAspectRatioToOpenUncensoredSize("auto")).toBe("auto");
    expect(mapAspectRatioToOpenUncensoredSize("1:1")).toBe("1024x1024");
    expect(mapAspectRatioToOpenUncensoredSize("16:9")).toBe("1792x1024");
    expect(mapAspectRatioToOpenUncensoredSize("9:16")).toBe("1024x1792");
    expect(mapAspectRatioToOpenUncensoredSize("3:2")).toBe("1536x1024");
    expect(mapAspectRatioToOpenUncensoredSize("2:3")).toBe("1024x1536");
  });

  it("trims merged prompt + styleInstruction to <= 1500 chars on a word boundary", () => {
    const longStyle = "detailed cinematic lighting ".repeat(60);
    const merged = buildOpenUncensoredImagePrompt("A portrait in rain", longStyle);
    expect(merged.length).toBeLessThanOrEqual(1500);
    expect(merged.endsWith(" ")).toBe(false);
    expect(merged.startsWith("A portrait in rain")).toBe(true);
  });

  it("calls client.images.generate with b64_json and verifies PNG/JPEG/WebP magic bytes", async () => {
    mockGenerate.mockResolvedValueOnce({
      data: [{ b64_json: PNG_B64 }, { b64_json: JPEG_B64 }, { b64_json: WEBP_B64 }],
    });

    const result = await runOpenUncensoredImageGeneration({
      model: "qwen-image-3-uncensored",
      prompt: "Studio portrait",
      aspectRatio: "16:9",
      batchSize: 3,
    });

    expect(mockGenerate).toHaveBeenCalledWith(
      {
        model: "qwen-image-3-uncensored",
        prompt: "Studio portrait",
        n: 3,
        size: "1792x1024",
        response_format: "b64_json",
      },
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
    expect(result.images).toEqual([
      { dataBase64: PNG_B64, mimeType: "image/png" },
      { dataBase64: JPEG_B64, mimeType: "image/jpeg" },
      { dataBase64: WEBP_B64, mimeType: "image/webp" },
    ]);
  });

  it("rejects spoofed non-image bytes with 502 INVALID_IMAGE_OUTPUT", async () => {
    mockGenerate.mockResolvedValueOnce({ data: [{ b64_json: HTML_B64 }] });
    await expect(
      runOpenUncensoredImageGeneration({
        model: "chroma",
        prompt: "Landscape",
        batchSize: 1,
      })
    ).rejects.toMatchObject({ statusCode: 502, code: "INVALID_IMAGE_OUTPUT" });
  });

  it("rejects empty or url-only responses with 502 NO_IMAGE_OUTPUT", async () => {
    mockGenerate.mockResolvedValueOnce({ data: [{ url: "https://evil.example/a.png" }] });
    await expect(
      runOpenUncensoredImageGeneration({
        model: "chroma",
        prompt: "Landscape",
        batchSize: 1,
      })
    ).rejects.toMatchObject({ statusCode: 502, code: "NO_IMAGE_OUTPUT" });
  });

  it("maps upstream errors cleanly and redacts ou-* secrets", () => {
    const missing = classifyOpenUncensoredImageError(
      new Error("Missing OPENUNCENSORED_API_KEY environment variable")
    );
    expect(missing).toBeInstanceOf(AppError);
    expect(missing.statusCode).toBe(500);
    expect(missing.code).toBe("CONFIG_ERROR");

    const err402 = classifyOpenUncensoredImageError(
      Object.assign(new Error("Insufficient credits"), { status: 402 })
    );
    expect(err402.statusCode).toBe(402);
    expect(err402.code).toBe("OPENUNCENSORED_INSUFFICIENT_CREDITS");

    const err429 = classifyOpenUncensoredImageError(
      Object.assign(new Error("Rate limit"), { status: 429 })
    );
    expect(err429.statusCode).toBe(429);
    expect(err429.code).toBe("OPENUNCENSORED_RATE_LIMIT");

    const err503 = classifyOpenUncensoredImageError(
      Object.assign(new Error("Service unavailable"), { status: 503 })
    );
    expect(err503.statusCode).toBe(503);
    expect(err503.code).toBe("OPENUNCENSORED_UNAVAILABLE");

    const err400 = classifyOpenUncensoredImageError(
      Object.assign(new Error("invalid_size"), { status: 400 })
    );
    expect(err400).toBeInstanceOf(ValidationError);

    const leaked = classifyOpenUncensoredImageError(
      new Error("Upstream rejected key ou-secret1234567890abcdef")
    );
    expect(leaked.message).not.toContain("ou-secret1234567890abcdef");
  });
});
