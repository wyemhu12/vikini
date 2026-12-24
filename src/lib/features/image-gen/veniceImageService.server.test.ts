import { afterEach, describe, expect, it, vi } from "vitest";
import {
  VENICE_IMAGE_GENERATE_URL,
  VENICE_IMAGE_MAX_PROMPT_CHARS,
  buildVeniceImagePrompt,
  classifyVeniceImageError,
  mapAspectRatioToVeniceDimensions,
  runVeniceImageGeneration,
} from "./veniceImageService.server";

// Valid minimal PNG magic bytes
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const VALID_PNG_B64 = PNG_BYTES.toString("base64");

// Valid minimal WebP magic bytes (RIFF....WEBP)
const WEBP_BYTES = Buffer.from("52494646100000005745425056503820", "hex");
const VALID_WEBP_B64 = WEBP_BYTES.toString("base64");

describe("veniceImageService.server", () => {
  const originalKey = process.env.VENICE_API_KEY;
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalKey === undefined) {
      delete process.env.VENICE_API_KEY;
    } else {
      process.env.VENICE_API_KEY = originalKey;
    }
    vi.restoreAllMocks();
  });

  it("maps aspect ratios to dimensions strictly <= 1280px", () => {
    expect(mapAspectRatioToVeniceDimensions("1:1")).toEqual({ width: 1024, height: 1024 });
    expect(mapAspectRatioToVeniceDimensions("auto")).toEqual({ width: 1024, height: 1024 });
    expect(mapAspectRatioToVeniceDimensions("16:9")).toEqual({ width: 1280, height: 720 });
    expect(mapAspectRatioToVeniceDimensions("9:16")).toEqual({ width: 720, height: 1280 });
    expect(mapAspectRatioToVeniceDimensions("3:2")).toEqual({ width: 1248, height: 832 });
    expect(mapAspectRatioToVeniceDimensions("2:3")).toEqual({ width: 832, height: 1248 });
    expect(mapAspectRatioToVeniceDimensions("toString" as never)).toEqual({
      width: 1024,
      height: 1024,
    });
  });

  it("builds and trims prompt within 1500 chars", () => {
    const combined = buildVeniceImagePrompt("  portrait  ", "  shot on 35mm  ");
    expect(combined).toBe("portrait\nshot on 35mm");
    const long = "word ".repeat(400);
    expect(buildVeniceImagePrompt(long).length).toBeLessThanOrEqual(VENICE_IMAGE_MAX_PROMPT_CHARS);
  });

  it("TC-VN-07: posts exact Venice flags, strips data URI prefix, and validates magic bytes", async () => {
    process.env.VENICE_API_KEY = "VENICE-img-test-key-99999";
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          images: [VALID_WEBP_B64, `data:image/png;base64,${VALID_PNG_B64}`],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    global.fetch = fetchMock;

    const result = await runVeniceImageGeneration({
      model: "lustify-v8",
      prompt: "Editorial portrait",
      aspectRatio: "16:9",
      batchSize: 2,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(VENICE_IMAGE_GENERATE_URL);
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe(
      "Bearer VENICE-img-test-key-99999"
    );
    expect(JSON.parse(String(init.body))).toEqual({
      model: "lustify-v8",
      prompt: "Editorial portrait",
      width: 1280,
      height: 720,
      variants: 2,
      format: "webp",
      safe_mode: false,
      hide_watermark: true,
      return_binary: false,
      embed_exif_metadata: false,
    });
    expect(result.width).toBe(1280);
    expect(result.height).toBe(720);
    expect(result.images).toEqual([
      { dataBase64: VALID_WEBP_B64, mimeType: "image/webp" },
      { dataBase64: VALID_PNG_B64, mimeType: "image/png" },
    ]);
  });

  it("rejects invalid magic bytes, empty images, and missing VENICE_API_KEY", async () => {
    delete process.env.VENICE_API_KEY;
    await expect(
      runVeniceImageGeneration({ model: "lustify-v8", prompt: "test", batchSize: 1 })
    ).rejects.toMatchObject({ statusCode: 500, code: "CONFIG_ERROR" });

    process.env.VENICE_API_KEY = "VENICE-img-test-key-99999";
    global.fetch = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ images: [Buffer.from("<svg></svg>").toString("base64")] }), {
        status: 200,
      })
    );
    await expect(
      runVeniceImageGeneration({ model: "lustify-v8", prompt: "test", batchSize: 1 })
    ).rejects.toMatchObject({ statusCode: 502, code: "INVALID_IMAGE_OUTPUT" });

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ images: [] }), { status: 200 }));
    await expect(
      runVeniceImageGeneration({ model: "lustify-v8", prompt: "test", batchSize: 1 })
    ).rejects.toMatchObject({ statusCode: 502, code: "NO_IMAGE_OUTPUT" });
  });

  it("classifies 402/429/503/timeout and redacts secrets", () => {
    expect(classifyVeniceImageError(new Error("out of credits"), 402)).toMatchObject({
      statusCode: 402,
      code: "VENICE_INSUFFICIENT_CREDITS",
    });
    expect(classifyVeniceImageError(new Error("rate limit"), 429)).toMatchObject({
      statusCode: 429,
      code: "VENICE_RATE_LIMIT",
    });
    expect(classifyVeniceImageError(new Error("unavailable"), 503)).toMatchObject({
      statusCode: 503,
      code: "VENICE_UNAVAILABLE",
    });
    const abortErr = new Error("The operation was aborted");
    abortErr.name = "AbortError";
    expect(classifyVeniceImageError(abortErr)).toMatchObject({
      statusCode: 504,
      code: "TIMEOUT",
    });

    const redacted = classifyVeniceImageError(
      new Error("VENICE_API_KEY=VENICE-super-secret-value-12345 failed"),
      500
    );
    expect(redacted.message).not.toContain("VENICE_API_KEY");
    expect(redacted.message).not.toContain("VENICE-super-secret-value-12345");
  });
});
