import { describe, it, expect, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rollbackUploadedAndSaved, uploadAndSignAsset } from "./studioStorageUpload.server";

describe("studioStorageUpload.server", () => {
  it("uploads asset, tracks path, signs URL, and falls back to publicUrl when sign fails", async () => {
    const uploadedPaths: string[] = [];
    const mockStorageFrom = {
      upload: vi.fn().mockResolvedValue({ error: null }),
      createSignedUrl: vi
        .fn()
        .mockResolvedValue({ data: { signedUrl: "https://signed/1.png" }, error: null }),
      getPublicUrl: vi.fn().mockReturnValue({ data: { publicUrl: "https://public/1.png" } }),
    };
    const supabase = {
      storage: { from: vi.fn().mockReturnValue(mockStorageFrom) },
    } as unknown as SupabaseClient;

    const ok = await uploadAndSignAsset({
      supabase,
      userId: "u1",
      conversationId: "c1",
      prefix: "gen",
      ext: "png",
      buffer: Buffer.from("img"),
      contentType: "image/png",
      uploadedPaths,
    });
    expect(ok.signedUrl).toBe("https://signed/1.png");
    expect(uploadedPaths).toHaveLength(1);

    mockStorageFrom.createSignedUrl.mockResolvedValueOnce({
      data: null,
      error: { message: "err" },
    });
    const fallback = await uploadAndSignAsset({
      supabase,
      userId: "u1",
      conversationId: "c1",
      prefix: "gen",
      ext: "png",
      buffer: Buffer.from("img"),
      contentType: "image/png",
      uploadedPaths,
    });
    expect(fallback.signedUrl).toBe("https://public/1.png");
  });

  it("maps 413 payload error cleanly and rolls back DB rows + storage", async () => {
    const deleteIn = vi.fn().mockResolvedValue({ error: null });
    const removeMock = vi.fn().mockResolvedValue({ error: null });
    const supabase = {
      from: vi.fn().mockReturnValue({ delete: vi.fn().mockReturnValue({ in: deleteIn }) }),
      storage: {
        from: vi.fn().mockReturnValue({
          upload: vi.fn().mockResolvedValue({ error: { message: "413 Payload Too Large" } }),
          remove: removeMock,
        }),
      },
    } as unknown as SupabaseClient;

    await expect(
      uploadAndSignAsset({
        supabase,
        userId: "u1",
        conversationId: "c1",
        prefix: "gen",
        ext: "png",
        buffer: Buffer.from("img"),
        contentType: "image/png",
        uploadedPaths: [],
      })
    ).rejects.toMatchObject({ statusCode: 413, code: "OUTPUT_TOO_LARGE" });

    await rollbackUploadedAndSaved(supabase, "u1", ["u1/c1/gen-1.png"], ["msg-1"]);
    expect(deleteIn).toHaveBeenCalledWith("id", ["msg-1"]);
    expect(removeMock).toHaveBeenCalledWith(["u1/c1/gen-1.png"]);
  });
});
