import { describe, it, expect, vi, beforeEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ATTACHMENT_SIGNED_URL_TTL_SECONDS,
  SVG_DOWNLOAD_FILENAME,
  createBatchSignedAttachmentUrls,
  extractAttachmentStoragePathFromUrl,
  getSignedAssetMapKey,
  isAttachmentsStorageUrl,
  isOwnedAttachmentStoragePath,
  resignGalleryItems,
  resignMessageImageUrls,
  resolveOwnedAttachmentPath,
} from "./storageSigning.server";

const mockGetSupabaseAdmin = vi.fn();
vi.mock("./supabase.server", () => ({
  getSupabaseAdmin: () => mockGetSupabaseAdmin(),
}));

describe("storageSigning.server", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("ownership & URL extraction helpers", () => {
    it("detects attachments URLs and safely decodes percent-encoded ownership paths", () => {
      const pubUrl =
        "https://proj.supabase.co/storage/v1/object/public/attachments/u1%40test.com/c1/gen-1.png?token=old";
      expect(isAttachmentsStorageUrl(pubUrl)).toBe(true);
      expect(isAttachmentsStorageUrl("https://cdn.example.com/a.png")).toBe(false);
      expect(extractAttachmentStoragePathFromUrl(pubUrl)).toBe("u1@test.com/c1/gen-1.png");
      expect(resolveOwnedAttachmentPath("U1@test.com", undefined, pubUrl)).toBe(
        "u1@test.com/c1/gen-1.png"
      );
    });

    it("rejects traversal (%2e%2e, ..), backslashes, control chars, malformed URI, and cross-user paths", () => {
      expect(isOwnedAttachmentStoragePath("victim@test.com/c1/a.png", "u1@test.com")).toBe(false);
      expect(isOwnedAttachmentStoragePath("u1@test.com/../victim/a.png", "u1@test.com")).toBe(
        false
      );
      expect(isOwnedAttachmentStoragePath("u1@test.com\\c1\\a.png", "u1@test.com")).toBe(false);
      expect(isOwnedAttachmentStoragePath("u1@test.com/c1/a\x00.png", "u1@test.com")).toBe(false);
      expect(isOwnedAttachmentStoragePath("/u1@test.com/c1/a.png", "u1@test.com")).toBe(false);
      expect(
        extractAttachmentStoragePathFromUrl(
          "https://proj.supabase.co/storage/v1/object/public/attachments/u1%40test.com/%2e%2e/victim.png"
        )
      ).toBeUndefined();
      expect(
        extractAttachmentStoragePathFromUrl(
          "https://proj.supabase.co/storage/v1/object/public/attachments/%E0%A4%A"
        )
      ).toBeUndefined();
    });
  });

  describe("createBatchSignedAttachmentUrls", () => {
    it("batches inline paths in 1 RTT (TTL 3600) and always signs download assets separately with { download }", async () => {
      const createSignedUrls = vi.fn().mockResolvedValue({
        data: [
          { path: "u1@test.com/c1/a.png", signedUrl: "https://signed/a.png", error: null },
          {
            path: "u1@test.com/c1/vec.svg",
            signedUrl: "https://signed/inline-bad.svg",
            error: null,
          },
        ],
        error: null,
      });
      const createSignedUrl = vi.fn().mockResolvedValue({
        data: { signedUrl: "https://signed/dl-vec.svg" },
        error: null,
      });
      const supabase = {
        storage: {
          from: vi.fn(() => ({ createSignedUrls, createSignedUrl })),
        },
      } as unknown as SupabaseClient;

      const map = await createBatchSignedAttachmentUrls(supabase, "u1@test.com", [
        { storagePath: "u1@test.com/c1/a.png" },
        { storagePath: "u1@test.com/c1/a.png" }, // deduped
        { storagePath: "u1@test.com/c1/vec.svg", download: SVG_DOWNLOAD_FILENAME },
        { storagePath: "victim@test.com/c1/secret.png" }, // IDOR filtered out
      ]);

      expect(createSignedUrls).toHaveBeenCalledTimes(1);
      expect(createSignedUrls).toHaveBeenCalledWith(
        ["u1@test.com/c1/a.png"],
        ATTACHMENT_SIGNED_URL_TTL_SECONDS
      );
      expect(createSignedUrl).toHaveBeenCalledTimes(1);
      expect(createSignedUrl).toHaveBeenCalledWith(
        "u1@test.com/c1/vec.svg",
        ATTACHMENT_SIGNED_URL_TTL_SECONDS,
        { download: SVG_DOWNLOAD_FILENAME }
      );
      expect(map.get(getSignedAssetMapKey("u1@test.com/c1/a.png"))).toBe("https://signed/a.png");
      expect(map.get(getSignedAssetMapKey("u1@test.com/c1/vec.svg", SVG_DOWNLOAD_FILENAME))).toBe(
        "https://signed/dl-vec.svg"
      );
    });
  });

  describe("resignMessageImageUrls", () => {
    it("short-circuits with 0 Supabase calls when messages have no managed attachment assets", async () => {
      const msgs = [
        { id: "m1", meta: { type: "text" } },
        { id: "m2", meta: { imageUrl: "https://cdn.example.com/external.png" } },
      ];
      const out = await resignMessageImageUrls(msgs, "u1@test.com");
      expect(mockGetSupabaseAdmin).not.toHaveBeenCalled();
      expect(out).toBe(msgs);
    });

    it("re-signs all 6 meta branches including generatedImages[] and clears unauthorized/failed attachments URLs", async () => {
      const createSignedUrls = vi.fn().mockImplementation(async (paths: string[]) => ({
        data: paths.map((p) =>
          p.endsWith("fail.png")
            ? { path: p, signedUrl: null, error: { message: "boom" } }
            : { path: p, signedUrl: `https://signed.local/${p}`, error: null }
        ),
        error: null,
      }));
      const createSignedUrl = vi.fn().mockResolvedValue({
        data: { signedUrl: "https://signed.local/dl.svg" },
        error: null,
      });
      const supabase = {
        storage: { from: vi.fn(() => ({ createSignedUrls, createSignedUrl })) },
      } as unknown as SupabaseClient;

      const [resigned] = await resignMessageImageUrls(
        [
          {
            id: "m1",
            meta: {
              imageUrl: "https://proj.supabase.co/storage/v1/object/sign/attachments/old",
              attachment: {
                storagePath: "u1@test.com/c1/main.png",
                url: "https://stale/main.png",
              },
              sourceAsset: {
                storagePath: "u1@test.com/c1/src.png",
                url: "https://stale/src.png",
              },
              layers: [
                { storagePath: "u1@test.com/c1/l0.png", url: "https://stale/l0.png" },
                { storagePath: "victim@test.com/c1/evil.png", url: "https://stale/evil.png" },
              ],
              svgAsset: {
                storagePath: "u1@test.com/c1/vec.svg",
                downloadUrl: "https://stale/vec.svg",
              },
              generatedImages: [
                { storagePath: "u1@test.com/c1/gen-1.png", url: "https://stale/gen-1.png" },
                { storagePath: "u1@test.com/c1/fail.png", url: "https://stale/fail.png" },
              ],
            },
          },
        ],
        "u1@test.com",
        supabase
      );

      expect(resigned.meta.imageUrl).toBe("https://signed.local/u1@test.com/c1/main.png");
      expect((resigned.meta.attachment as { url: string }).url).toBe(
        "https://signed.local/u1@test.com/c1/main.png"
      );
      expect((resigned.meta.sourceAsset as { url: string }).url).toBe(
        "https://signed.local/u1@test.com/c1/src.png"
      );
      expect((resigned.meta.layers as Array<{ url: string }>)[0].url).toBe(
        "https://signed.local/u1@test.com/c1/l0.png"
      );
      expect((resigned.meta.layers as Array<{ url: string }>)[1].url).toBe("");
      expect((resigned.meta.svgAsset as { downloadUrl: string }).downloadUrl).toBe(
        "https://signed.local/dl.svg"
      );
      expect((resigned.meta.generatedImages as Array<{ url: string }>)[0].url).toBe(
        "https://signed.local/u1@test.com/c1/gen-1.png"
      );
      expect((resigned.meta.generatedImages as Array<{ url: string }>)[1].url).toBe("");
      expect(createSignedUrl).toHaveBeenCalledWith(
        "u1@test.com/c1/vec.svg",
        ATTACHMENT_SIGNED_URL_TTL_SECONDS,
        { download: SVG_DOWNLOAD_FILENAME }
      );
    });
  });

  describe("resignGalleryItems", () => {
    it("re-signs gallery primary, sourceAsset, layers, and svgAsset (download), wiping stale foreign URLs", async () => {
      const createSignedUrls = vi.fn().mockImplementation(async (paths: string[]) => ({
        data: paths.map((p) => ({ path: p, signedUrl: `https://signed.local/${p}`, error: null })),
        error: null,
      }));
      const createSignedUrl = vi.fn().mockResolvedValue({
        data: null,
        error: { message: "sign failed" },
      });
      const supabase = {
        storage: { from: vi.fn(() => ({ createSignedUrls, createSignedUrl })) },
      } as unknown as SupabaseClient;

      const [item] = await resignGalleryItems(
        [
          {
            id: "g1",
            url: "https://stale/main.png",
            storagePath: "u1@test.com/c1/main.png",
            sourceAsset: {
              url: "https://proj.supabase.co/storage/v1/object/public/attachments/victim@test.com/c1/src.png",
            },
            layers: [{ storagePath: "u1@test.com/c1/l0.png", url: "https://stale/l0.png" }],
            svgAsset: {
              storagePath: "u1@test.com/c1/vec.svg",
              downloadUrl: "https://stale/vec.svg",
            },
          },
        ],
        "u1@test.com",
        supabase
      );

      expect(item.url).toBe("https://signed.local/u1@test.com/c1/main.png");
      expect(item.sourceAsset?.url).toBe("");
      expect(item.layers?.[0]?.url).toBe("https://signed.local/u1@test.com/c1/l0.png");
      expect(item.svgAsset?.downloadUrl).toBe("");
    });
  });
});
