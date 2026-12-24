import { beforeEach, describe, expect, it, vi } from "vitest";
import { MODEL_IDS } from "@/lib/utils/constants";

const mockDownload = vi.fn();
const mockFrom = vi.fn(() => ({ download: mockDownload }));

vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: vi.fn(() => ({
    storage: { from: mockFrom },
  })),
}));

import {
  MAX_GENERATED_VISION_IMAGE_BYTES,
  buildOpenAIToolVisionMessage,
  injectHistoricalGeneratedImages,
  isHttp400Error,
  isOwnedGeneratedImageStoragePath,
} from "./generatedImageVision.server";

// Valid minimal magic-byte headers
const PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const WEBP_BUFFER = Buffer.from(
  "52494646240000005745425056503820180000003001009d012a0100010000000000",
  "hex"
);
const SVG_BUFFER = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>", "utf8");

function makeBlob(buf: Buffer, overrideSize?: number): Blob {
  const realBlob = new Blob([new Uint8Array(buf)]);
  if (overrideSize !== undefined) {
    Object.defineProperty(realBlob, "size", { value: overrideSize });
  }
  return realBlob;
}

describe("generatedImageVision.server", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("isOwnedGeneratedImageStoragePath (TC-GV-01 / NP-01)", () => {
    const userId = "user-123";

    it("accepts valid gen-* and edit-multi-* 3-segment paths including branched conversations", () => {
      expect(isOwnedGeneratedImageStoragePath(`${userId}/conv-1/gen-abc123.webp`, userId)).toBe(
        true
      );
      expect(
        isOwnedGeneratedImageStoragePath(`${userId}/conv-1/edit-multi-xyz_99.png`, userId)
      ).toBe(true);
      expect(
        isOwnedGeneratedImageStoragePath(`${userId}/parent-conv/gen-branch-2.JPG`, userId)
      ).toBe(true);
    });

    it("rejects foreign users, traversal, encoding tricks, bad segment counts, and temp prefixes", () => {
      const invalidPaths = [
        "",
        "other-user/conv-1/gen-1.png",
        `${userId}/../gen-1.png`,
        `${userId}/conv-1/%2e%2e/gen-1.png`,
        `${userId}\\conv-1\\gen-1.png`,
        `${userId}/conv-1/gen-1.png?token=abc`,
        `${userId}/conv-1/gen-1.png#frag`,
        `${userId}/conv-1/gen-1\n.png`,
        `${userId}/gen-1.png`,
        `${userId}/conv-1/sub/gen-1.png`,
        `${userId}/conv-1/ref-abc.png`,
        `${userId}/conv-1/base-abc.png`,
        `${userId}/conv-1/mask-abc.png`,
        `${userId}/conv-1/markup-abc.png`,
        `${userId}/conv-1/src-abc.png`,
        `${userId}/conv-1/svg-abc.png`,
        `${userId}/conv-1/layer-abc.png`,
        `${userId}/conv-1/gen-abc.svg`,
        `${userId}/conv-1/gen-abc.html`,
        `${userId}/conv-1/gen-abc.pdf`,
        `${userId}/conv-1/${"a".repeat(500)}.png`,
      ];
      for (const path of invalidPaths) {
        expect(isOwnedGeneratedImageStoragePath(path, userId), `path=${path}`).toBe(false);
      }
      expect(isOwnedGeneratedImageStoragePath(`${userId}/conv-1/gen-1.png`, "")).toBe(false);
    });
  });

  describe("isHttp400Error", () => {
    it("matches status, statusCode, code, and nested error.code/status 400", () => {
      expect(isHttp400Error({ status: 400 })).toBe(true);
      expect(isHttp400Error({ statusCode: 400 })).toBe(true);
      expect(isHttp400Error({ code: 400 })).toBe(true);
      expect(isHttp400Error({ error: { code: 400 } })).toBe(true);
      expect(isHttp400Error({ error: { status: 400 } })).toBe(true);
      expect(isHttp400Error({ status: 429 })).toBe(false);
      expect(isHttp400Error(new Error("boom"))).toBe(false);
      expect(isHttp400Error(null)).toBe(false);
    });
  });

  describe("buildOpenAIToolVisionMessage", () => {
    it("builds a synthetic user message with visual-context label and base64 image_url", () => {
      const msg = buildOpenAIToolVisionMessage([
        {
          dataBase64: WEBP_BUFFER.toString("base64"),
          mimeType: "image/webp",
          model: "lustify-v8",
          prompt: "sunset portrait",
        },
      ]);
      expect(msg.role).toBe("user");
      expect(Array.isArray(msg.content)).toBe(true);
      if (Array.isArray(msg.content)) {
        expect(msg.content[0]).toMatchObject({ type: "text" });
        expect(msg.content[1]).toEqual({
          type: "image_url",
          image_url: { url: `data:image/webp;base64,${WEBP_BUFFER.toString("base64")}` },
        });
      }
    });
  });

  describe("injectHistoricalGeneratedImages (TC-GV-02 / TC-GV-03 / NP-02)", () => {
    const userId = "user-123";

    it("downloads only the 3 newest generated images for DeepSeek V4.1 Flash Uncensored and prepends chronologically to next user turns", async () => {
      mockDownload.mockImplementation(async (path: string) => {
        if (path.endsWith(".webp")) {
          return { data: makeBlob(WEBP_BUFFER), error: null };
        }
        return { data: makeBlob(PNG_BUFFER), error: null };
      });

      const contents = [
        { role: "user", parts: [{ text: "u0" }] },
        { role: "model", parts: [{ text: "[Generated image(s): 1]" }] },
        { role: "user", parts: [{ text: "u1" }] },
        { role: "model", parts: [{ text: "[Generated image(s): 2-5]" }] },
        { role: "user", parts: [{ text: "u2 describe latest" }] },
      ];
      const contentsMeta = [
        { messageId: "m0" },
        {
          messageId: "m1",
          generatedImages: [
            { storagePath: `${userId}/c1/gen-1.png`, model: "chroma", prompt: "one" },
            { storagePath: `${userId}/c1/gen-2.png`, model: "chroma", prompt: "two" },
          ],
        },
        { messageId: "m2" },
        {
          messageId: "m3",
          generatedImages: [
            { storagePath: `${userId}/c1/gen-3.png`, model: "chroma", prompt: "three" },
            { storagePath: `${userId}/c1/gen-4.webp`, model: "lustify-v8", prompt: "four" },
            { storagePath: `${userId}/c1/edit-multi-5.png`, model: "chroma", prompt: "five" },
          ],
        },
        { messageId: "m4" },
      ];

      const res = await injectHistoricalGeneratedImages({
        userId,
        model: MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED,
        contents,
        contentsMeta,
        maxTotalImages: 30,
        currentImgCount: 0,
      });

      expect(res.injectedCount).toBe(3);
      expect(mockFrom).toHaveBeenCalledWith("attachments");
      expect(mockDownload).toHaveBeenCalledTimes(3);
      expect(mockDownload).toHaveBeenCalledWith(`${userId}/c1/edit-multi-5.png`);
      expect(mockDownload).toHaveBeenCalledWith(`${userId}/c1/gen-4.webp`);
      expect(mockDownload).toHaveBeenCalledWith(`${userId}/c1/gen-3.png`);

      // Older assistant turn images were outside the top-3 cap
      expect(contents[2].parts).toHaveLength(1);

      // u2 has [label3, img3, label4, img4, label5, img5, originalText]
      expect(contents[4].parts).toHaveLength(7);
      expect(contents[4].parts[0]).toMatchObject({
        text: expect.stringContaining("prompt: three"),
      });
      expect(contents[4].parts[1]).toEqual({
        inlineData: { data: PNG_BUFFER.toString("base64"), mimeType: "image/png" },
      });
      expect(contents[4].parts[2]).toMatchObject({
        text: expect.stringContaining("model: lustify-v8"),
      });
      expect(contents[4].parts[3]).toEqual({
        inlineData: { data: WEBP_BUFFER.toString("base64"), mimeType: "image/webp" },
      });
      expect(contents[4].parts[4]).toMatchObject({
        text: expect.stringContaining("prompt: five"),
      });
      expect(contents[4].parts[6]).toEqual({ text: "u2 describe latest" });
    });

    it("skips SVG/corrupt magic bytes, oversized blobs, and download errors gracefully", async () => {
      mockDownload
        .mockResolvedValueOnce({ data: makeBlob(SVG_BUFFER), error: null })
        .mockResolvedValueOnce({
          data: makeBlob(PNG_BUFFER, MAX_GENERATED_VISION_IMAGE_BYTES + 1),
          error: null,
        })
        .mockResolvedValueOnce({ data: null, error: { message: "not found" } });

      const contents = [
        { role: "model", parts: [{ text: "[Generated image(s)]" }] },
        { role: "user", parts: [{ text: "check" }] },
      ];
      const contentsMeta = [
        {
          generatedImages: [
            { storagePath: `${userId}/c1/gen-bad-error.png` },
            { storagePath: `${userId}/c1/gen-too-big.png` },
            { storagePath: `${userId}/c1/gen-spoofed-svg.webp`, mimeType: "image/webp" },
          ],
        },
        {},
      ];

      const res = await injectHistoricalGeneratedImages({
        userId,
        model: MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED,
        contents,
        contentsMeta,
        maxTotalImages: 30,
        currentImgCount: 0,
      });

      expect(res.injectedCount).toBe(0);
      expect(contents[1].parts).toHaveLength(1);
    });

    it("never downloads or injects images for text-only models (TC-GV-03 / NP-03)", async () => {
      const textOnlyModels = [
        "kimi-k3.1-pro-uncensored",
        "mimo-v2.6-flash-uncensored-thinking",
        "z-ai/glm-5.2",
        "glm-5.3-uncensored",
        "openai/gpt-oss-120b",
        "strata-local",
      ];
      for (const model of textOnlyModels) {
        const contents = [
          { role: "model", parts: [{ text: "[Generated image(s): test]" }] },
          { role: "user", parts: [{ text: "what is this?" }] },
        ];
        const res = await injectHistoricalGeneratedImages({
          userId,
          model,
          contents,
          contentsMeta: [{ generatedImages: [{ storagePath: `${userId}/c1/gen-1.png` }] }, {}],
          maxTotalImages: 30,
          currentImgCount: 0,
        });
        expect(res.injectedCount, model).toBe(0);
        expect(contents[1].parts, model).toHaveLength(1);
      }
      expect(mockDownload).not.toHaveBeenCalled();
    });
  });
});
