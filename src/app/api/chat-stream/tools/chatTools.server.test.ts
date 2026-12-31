import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockConsumeRateLimit = vi.fn();
const mockRunOu = vi.fn();
const mockRunVenice = vi.fn();
const mockRunNb3 = vi.fn();
const mockUploadAndSign = vi.fn();
const mockResolveByokKey = vi.fn();
const mockRemoveOwnedStoragePaths = vi.fn();

vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: () => ({}),
}));

vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: (...args: unknown[]) => mockConsumeRateLimit(...args),
}));

vi.mock("@/lib/core/storageCleanup", () => ({
  removeOwnedStoragePaths: (...args: unknown[]) => mockRemoveOwnedStoragePaths(...args),
}));

vi.mock("@/lib/features/byok/byokVault.server", () => ({
  resolveUserByokKey: (...args: unknown[]) => mockResolveByokKey(...args),
}));

vi.mock("@/lib/features/image-gen/openUncensoredImageService.server", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/lib/features/image-gen/openUncensoredImageService.server")
    >();
  return {
    ...actual,
    runOpenUncensoredImageGeneration: (...args: unknown[]) => mockRunOu(...args),
  };
});

vi.mock("@/lib/features/image-gen/veniceImageService.server", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/features/image-gen/veniceImageService.server")>();
  return {
    ...actual,
    runVeniceImageGeneration: (...args: unknown[]) => mockRunVenice(...args),
  };
});

vi.mock("@/lib/features/image-gen/nb3InteractionsService.server", () => ({
  runNb3ImageInteraction: (...args: unknown[]) => mockRunNb3(...args),
}));

vi.mock("@/lib/features/image-gen/studioStorageUpload.server", () => ({
  uploadAndSignAsset: (...args: unknown[]) => mockUploadAndSign(...args),
}));

vi.mock("@/lib/features/image-gen/imageDimensionProbe", () => ({
  probeImageDimensions: () => ({ width: 1024, height: 1536 }),
}));

import {
  buildGeneratedImagesMeta,
  buildImageToolProtocol,
  cleanupUnpersistedChatImages,
  executeGenerateImageTool,
  getAllowedChatImageModels,
  isImageToolSupportedChatModel,
  normalizeAspectRatioForModel,
  resolveDefaultChatImageModel,
  safeParseToolArgs,
  withToolKeepalive,
  type ChatToolContext,
} from "./chatTools.server";

function makeCtx(overrides: Partial<ChatToolContext> = {}): ChatToolContext {
  return {
    userId: "user-1@example.com",
    rank: "pro",
    hasByokKey: false,
    conversationId: "conv-1",
    chatModel: "deepseek-v4.1-flash-1214-uncensored-thinking",
    ephemeral: false,
    turnState: {
      imageCallCount: 0,
      generatedImages: [],
      uploadedStoragePaths: [],
      imagesPersisted: false,
    },
    ...overrides,
  };
}

describe("chatTools.server (TC-01..TC-08, AF-07)", () => {
  const origOuKey = process.env.OPENUNCENSORED_API_KEY;
  const origVeniceKey = process.env.VENICE_API_KEY;
  const origAntKey = process.env.ANTHROPIC_API_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.OPENUNCENSORED_API_KEY = "ou-test-key-1234567890";
    process.env.VENICE_API_KEY = "VENICE-test-key-1234567890";
    process.env.ANTHROPIC_API_KEY = "sk-ant-test-key-1234567890";
    mockConsumeRateLimit.mockResolvedValue({
      allowed: true,
      limit: 20,
      remaining: 19,
      resetInMs: 60000,
      retryAfterSeconds: 60,
      backend: "memory",
    });
    mockRunOu.mockResolvedValue({
      images: [{ dataBase64: "iVBORw0KGgo=", mimeType: "image/png" }],
      effectivePrompt: "cinematic portrait",
      size: "1024x1536",
    });
    mockRunVenice.mockResolvedValue({
      images: [{ dataBase64: "iVBORw0KGgo=", mimeType: "image/webp" }],
      effectivePrompt: "cinematic portrait",
      width: 832,
      height: 1248,
    });
    mockRunNb3.mockResolvedValue({
      parsed: {
        interactionId: "i1",
        images: [{ dataBase64: "iVBORw0KGgo=", mimeType: "image/png" }],
      },
    });
    mockUploadAndSign.mockImplementation(
      async (params: { uploadedPaths: string[]; prefix: string }) => {
        const storagePath = `user-1@example.com/conv-1/${params.prefix}-1.png`;
        params.uploadedPaths.push(storagePath);
        return { storagePath, signedUrl: "https://signed.example/gen-1.png" };
      }
    );
  });

  afterEach(() => {
    process.env.OPENUNCENSORED_API_KEY = origOuKey;
    if (origVeniceKey === undefined) {
      delete process.env.VENICE_API_KEY;
    } else {
      process.env.VENICE_API_KEY = origVeniceKey;
    }
    process.env.ANTHROPIC_API_KEY = origAntKey;
  });

  it("checks positive model predicate and allowed models accurately", () => {
    expect(isImageToolSupportedChatModel("")).toBe(false);
    expect(isImageToolSupportedChatModel("vikini-image-studio")).toBe(false);
    expect(isImageToolSupportedChatModel("strata-local")).toBe(false);
    expect(isImageToolSupportedChatModel("gemini-nano-banana-3")).toBe(false);
    expect(isImageToolSupportedChatModel("gemini-4-hydrogen")).toBe(true);
    expect(isImageToolSupportedChatModel("claude-sonnet-5-5")).toBe(true);
    expect(isImageToolSupportedChatModel("deepseek-v4.1-flash-1214-uncensored-thinking")).toBe(
      true
    );
    expect(isImageToolSupportedChatModel("venice-uncensored-1-2")).toBe(true);

    expect(
      getAllowedChatImageModels({ rank: "not_whitelisted", hasByokKey: true }, true, true)
    ).toEqual([]);
    expect(getAllowedChatImageModels({ rank: "basic", hasByokKey: false }, true, true)).toEqual([
      "gemini-nano-banana-2.1",
    ]);
    expect(getAllowedChatImageModels({ rank: "basic", hasByokKey: true }, true, true)).toEqual([
      "gemini-nano-banana-3",
      "gemini-nano-banana-2.1",
    ]);
    expect(getAllowedChatImageModels({ rank: "pro", hasByokKey: false }, true, false)).toEqual([
      "gemini-nano-banana-3",
      "gemini-nano-banana-2.1",
      "qwen-image-3-uncensored",
      "chroma",
    ]);
    expect(getAllowedChatImageModels({ rank: "pro", hasByokKey: false }, false, true)).toEqual([
      "gemini-nano-banana-3",
      "gemini-nano-banana-2.1",
      "lustify-v8",
    ]);
    expect(getAllowedChatImageModels({ rank: "pro", hasByokKey: false }, true, true)).toEqual([
      "gemini-nano-banana-3",
      "gemini-nano-banana-2.1",
      "qwen-image-3-uncensored",
      "chroma",
      "lustify-v8",
    ]);
    expect(getAllowedChatImageModels({ rank: "pro", hasByokKey: false }, false, false)).toEqual([
      "gemini-nano-banana-3",
      "gemini-nano-banana-2.1",
    ]);
    expect(normalizeAspectRatioForModel("4:3", "lustify-v8")).toBe("3:2");
    expect(
      resolveDefaultChatImageModel(
        "venice-uncensored-1-2",
        { rank: "pro", hasByokKey: false },
        true,
        true
      )
    ).toBe("lustify-v8");
    expect(
      resolveDefaultChatImageModel(
        "venice-uncensored-1-2",
        { rank: "pro", hasByokKey: false },
        true,
        false
      )
    ).toBe("chroma");
  });

  it("TC-01 & TC-VN-10: generates via qwen-image-3-uncensored (OpenUncensored) and lustify-v8 (Venice AI) for Pro user", async () => {
    const events: Array<{ event: string; data: unknown }> = [];
    const ctx = makeCtx();
    const res = await executeGenerateImageTool(
      { prompt: "cinematic portrait", model: "qwen-image-3-uncensored", aspect_ratio: "2:3" },
      ctx,
      (event, data) => events.push({ event, data })
    );

    const parsed = JSON.parse(res.result) as { ok: boolean; model: string; aspectRatio: string };
    expect(parsed.ok).toBe(true);
    expect(parsed.model).toBe("qwen-image-3-uncensored");
    expect(parsed.aspectRatio).toBe("2:3");
    expect(mockConsumeRateLimit).toHaveBeenCalledWith("image-gen:user-1@example.com");
    expect(mockRunOu).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "qwen-image-3-uncensored",
        aspectRatio: "2:3",
        batchSize: 1,
      })
    );
    expect(events.map((e) => (e.data as { type?: string }).type)).toEqual([
      "imageGenStatus",
      "generatedImage",
      "imageGenStatus",
    ]);
    expect(ctx.turnState.generatedImages).toHaveLength(1);
    const meta = buildGeneratedImagesMeta(ctx.turnState.generatedImages);
    expect(meta.type).toBeUndefined();
    expect(meta.imageUrl).toBe("https://signed.example/gen-1.png");
    expect(buildImageToolProtocol(["qwen-image-3-uncensored", "chroma"], ctx.chatModel)).toContain(
      "qwen-image-3-uncensored"
    );

    const veniceRes = await executeGenerateImageTool(
      { prompt: "cinematic portrait", model: "lustify-v8", aspect_ratio: "4:3" },
      makeCtx({ chatModel: "venice-uncensored-1-2" }),
      vi.fn()
    );
    const veniceParsed = JSON.parse(veniceRes.result) as {
      ok: boolean;
      model: string;
      aspectRatio: string;
    };
    expect(veniceParsed.ok).toBe(true);
    expect(veniceParsed.model).toBe("lustify-v8");
    expect(veniceParsed.aspectRatio).toBe("3:2");
    expect(mockRunVenice).toHaveBeenCalledWith(
      expect.objectContaining({ model: "lustify-v8", aspectRatio: "3:2", batchSize: 1 })
    );

    delete process.env.VENICE_API_KEY;
    const missingKeyRes = await executeGenerateImageTool(
      { prompt: "cinematic portrait", model: "lustify-v8" },
      makeCtx({ chatModel: "venice-uncensored-1-2" }),
      vi.fn()
    );
    expect(JSON.parse(missingKeyRes.result)).toMatchObject({
      ok: false,
      errorCode: "CONFIG_ERROR",
    });
  });

  it("TC-02: blocks Basic + Gemini BYOK from calling qwen-image-3-uncensored or lustify-v8 without silent downgrade", async () => {
    for (const model of ["qwen-image-3-uncensored", "lustify-v8"] as const) {
      const ctx = makeCtx({ rank: "basic", hasByokKey: true });
      const res = await executeGenerateImageTool({ prompt: "portrait", model }, ctx, vi.fn());
      const parsed = JSON.parse(res.result) as {
        ok: boolean;
        errorCode: string;
        allowedModels: string[];
      };
      expect(parsed.ok).toBe(false);
      expect(parsed.errorCode).toBe("REQUIRES_PRO_OR_ADMIN_RANK");
      expect(parsed.allowedModels).toEqual(["gemini-nano-banana-3", "gemini-nano-banana-2.1"]);
    }
    expect(mockRunOu).not.toHaveBeenCalled();
    expect(mockRunVenice).not.toHaveBeenCalled();
    expect(mockRunNb3).not.toHaveBeenCalled();
  });

  it("TC-03: blocks Basic without BYOK from calling gemini-nano-banana-3", async () => {
    const ctx = makeCtx({ rank: "basic", hasByokKey: false });
    const res = await executeGenerateImageTool(
      { prompt: "diagram", model: "gemini-nano-banana-3" },
      ctx,
      vi.fn()
    );
    const parsed = JSON.parse(res.result) as { ok: boolean; errorCode: string };
    expect(parsed.ok).toBe(false);
    expect(parsed.errorCode).toBe("REQUIRES_PRO_OR_BYOK");
    expect(mockRunNb3).not.toHaveBeenCalled();
  });

  it("TC-04: normalizes hallucinated model names to provider default", async () => {
    expect(
      resolveDefaultChatImageModel(
        "deepseek-v4.1-flash-1214-uncensored-thinking",
        { rank: "pro", hasByokKey: false },
        true
      )
    ).toBe("chroma");
    const ouCtx = makeCtx({ rank: "pro" });
    await executeGenerateImageTool({ prompt: "art", model: "midjourney-v9" }, ouCtx, vi.fn());
    expect(mockRunOu).toHaveBeenCalledWith(expect.objectContaining({ model: "chroma" }));

    const gemCtx = makeCtx({ rank: "pro", chatModel: "gemini-4-hydrogen" });
    await executeGenerateImageTool({ prompt: "logo", model: "midjourney-v9" }, gemCtx, vi.fn());
    expect(mockRunNb3).toHaveBeenCalledWith(
      expect.objectContaining({ model: "gemini-nano-banana-3" })
    );
  });

  it("TC-05, TC-06 & ephemeral guard enforce call cap, shared rate limit, and ephemeral block", async () => {
    const ephCtx = makeCtx({ ephemeral: true });
    const ephRes = JSON.parse(
      (await executeGenerateImageTool({ prompt: "cat" }, ephCtx, vi.fn())).result
    ) as { errorCode: string };
    expect(ephRes.errorCode).toBe("EPHEMERAL_MODE_UNSUPPORTED");

    const capCtx = makeCtx();
    capCtx.turnState.imageCallCount = 2;
    const capRes = JSON.parse(
      (await executeGenerateImageTool({ prompt: "cat" }, capCtx, vi.fn())).result
    ) as { errorCode: string };
    expect(capRes.errorCode).toBe("IMAGE_CALL_LIMIT_REACHED");

    mockConsumeRateLimit.mockResolvedValueOnce({
      allowed: false,
      limit: 20,
      remaining: 0,
      resetInMs: 42000,
      retryAfterSeconds: 42,
      backend: "memory",
    });
    const rlCtx = makeCtx();
    const rlRes = JSON.parse(
      (await executeGenerateImageTool({ prompt: "cat" }, rlCtx, vi.fn())).result
    ) as { errorCode: string; retryAfterSeconds: number };
    expect(rlRes.errorCode).toBe("RATE_LIMIT_EXCEEDED");
    expect(rlRes.retryAfterSeconds).toBe(42);
  });

  it("TC-07 & TC-08: trims OpenUncensored prompts to 1500 chars, maps 4:3 -> 3:2, and redacts leaked secrets", async () => {
    expect(normalizeAspectRatioForModel("4:3", "qwen-image-3-uncensored")).toBe("3:2");
    expect(normalizeAspectRatioForModel("3:4", "chroma")).toBe("2:3");
    expect(normalizeAspectRatioForModel("99:1", "qwen-image-3-uncensored")).toBe("1:1");
    for (const protoKey of ["toString", "constructor", "__proto__"]) {
      expect(normalizeAspectRatioForModel(protoKey, "qwen-image-3-uncensored")).toBe("1:1");
    }

    const longPrompt = `${"word ".repeat(440)}end`;
    const ctx = makeCtx();
    await executeGenerateImageTool(
      { prompt: longPrompt, model: "qwen-image-3-uncensored", aspect_ratio: "4:3" },
      ctx,
      vi.fn()
    );
    const passedPrompt = mockRunOu.mock.calls[0][0].prompt as string;
    expect(passedPrompt.length).toBeLessThanOrEqual(1500);
    expect(mockRunOu.mock.calls[0][0].aspectRatio).toBe("3:2");

    mockRunOu.mockRejectedValueOnce(
      new Error("Upstream failed with ou-secret98765432109876543210")
    );
    const events: Array<{ event: string; data: unknown }> = [];
    const errRes = await executeGenerateImageTool(
      { prompt: "test", model: "chroma" },
      makeCtx(),
      (event, data) => events.push({ event, data })
    );
    expect(errRes.result).not.toContain("ou-secret98765432109876543210");
    expect((events[events.length - 1].data as { status?: string }).status).toBe("done");
  });

  it("safeParseToolArgs handles malformed JSON safely and cleanupUnpersistedChatImages rolls back only when unpersisted", async () => {
    expect(safeParseToolArgs('{"prompt":"cat')).toMatchObject({ ok: false });
    expect(safeParseToolArgs("[1,2,3]")).toMatchObject({ ok: false });
    expect(safeParseToolArgs('{"prompt":"cat"}')).toEqual({ ok: true, args: { prompt: "cat" } });

    const persistedCtx = makeCtx();
    persistedCtx.turnState.uploadedStoragePaths.push("user-1@example.com/conv-1/gen-1.png");
    persistedCtx.turnState.imagesPersisted = true;
    await cleanupUnpersistedChatImages(persistedCtx);
    expect(mockRemoveOwnedStoragePaths).not.toHaveBeenCalled();

    const orphanCtx = makeCtx();
    orphanCtx.turnState.uploadedStoragePaths.push("user-1@example.com/conv-1/gen-2.png");
    await cleanupUnpersistedChatImages(orphanCtx);
    expect(mockRemoveOwnedStoragePaths).toHaveBeenCalledWith({}, "user-1@example.com", [
      "user-1@example.com/conv-1/gen-2.png",
    ]);
  });

  it("withToolKeepalive emits SSE keepalive comments and clears timer in finally (AF-07)", async () => {
    vi.useFakeTimers();
    try {
      const chunks: string[] = [];
      const decoder = new TextDecoder();
      const controller = {
        enqueue: (bytes: Uint8Array) => {
          chunks.push(decoder.decode(bytes));
        },
      } as unknown as ReadableStreamDefaultController<Uint8Array>;

      let resolveFn!: (v: string) => void;
      const pending = withToolKeepalive(
        controller,
        undefined,
        () =>
          new Promise<string>((r) => {
            resolveFn = r;
          })
      );

      await vi.advanceTimersByTimeAsync(25_000);
      expect(chunks).toEqual([": keepalive\n\n", ": keepalive\n\n"]);
      resolveFn("done");
      expect(await pending).toBe("done");

      await vi.advanceTimersByTimeAsync(30_000);
      expect(chunks).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("TC-GV-06 / NP-03: attaches WebP inlineImages and visual protocol only for vision-capable chat models", async () => {
    const validWebpBase64 = Buffer.from(
      "52494646240000005745425056503820180000003001009d012a0100010000000000",
      "hex"
    ).toString("base64");
    mockRunVenice.mockResolvedValue({
      images: [{ dataBase64: validWebpBase64, mimeType: "image/webp" }],
      effectivePrompt: "cinematic portrait",
      width: 832,
      height: 1248,
    });

    const visionModel = "deepseek-v4.1-flash-1214-uncensored-thinking";
    const visionRes = await executeGenerateImageTool(
      { prompt: "cinematic portrait", model: "lustify-v8" },
      makeCtx({ chatModel: visionModel }),
      vi.fn()
    );
    expect(visionRes.inlineImages).toEqual([
      {
        dataBase64: validWebpBase64,
        mimeType: "image/webp",
        model: "lustify-v8",
        prompt: "cinematic portrait",
        aspectRatio: "1:1",
      },
    ]);
    expect(JSON.parse(visionRes.result).note).toContain("attached for your visual inspection");
    expect(buildImageToolProtocol(["lustify-v8"], visionModel)).toContain("inspect it visually");

    // Text-only models must NOT get inlineImages or visual-inspection protocol text
    for (const textOnlyModel of [
      "kimi-k3.1-pro-uncensored",
      "mimo-v2.6-flash-uncensored-thinking",
      "glm-5.3-uncensored",
    ]) {
      const textRes = await executeGenerateImageTool(
        { prompt: "cinematic portrait", model: "lustify-v8" },
        makeCtx({ chatModel: textOnlyModel }),
        vi.fn()
      );
      expect(textRes.inlineImages, textOnlyModel).toBeUndefined();
      expect(buildImageToolProtocol(["lustify-v8"], textOnlyModel), textOnlyModel).not.toContain(
        "inspect it visually"
      );
    }

    // Invalid magic bytes omit inlineImages while still succeeding
    mockRunVenice.mockResolvedValueOnce({
      images: [{ dataBase64: Buffer.from("<svg/>").toString("base64"), mimeType: "image/webp" }],
      effectivePrompt: "bad bytes",
      width: 1024,
      height: 1024,
    });
    const invalidRes = await executeGenerateImageTool(
      { prompt: "bad bytes", model: "lustify-v8" },
      makeCtx({ chatModel: visionModel }),
      vi.fn()
    );
    expect(JSON.parse(invalidRes.result).ok).toBe(true);
    expect(invalidRes.inlineImages).toBeUndefined();
  });

  it("D7-F02: returns SERVICE_UNAVAILABLE tool error without incrementing imageCallCount when rate limiter fails closed", async () => {
    const { ServiceUnavailableError } = await import("@/lib/utils/errors");
    mockConsumeRateLimit.mockRejectedValueOnce(
      new ServiceUnavailableError("Rate limiting service temporarily unavailable")
    );
    const ctx = makeCtx();
    const res = await executeGenerateImageTool(
      { prompt: "sunset over ocean", model: "lustify-v8" },
      ctx,
      vi.fn()
    );
    const parsed = JSON.parse(res.result) as { ok: boolean; errorCode?: string };
    expect(parsed.ok).toBe(false);
    expect(parsed.errorCode).toBe("SERVICE_UNAVAILABLE");
    expect(ctx.turnState.imageCallCount).toBe(0);
    expect(mockRunVenice).not.toHaveBeenCalled();
  });
});
