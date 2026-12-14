import { describe, it, expect, vi } from "vitest";
import type { GoogleGenAI } from "@google/genai";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  prepareInteractionMediaInputs,
  uploadBufferToGeminiFiles,
  waitForGeminiFileActive,
} from "./nb3MediaPreparation.server";
import { DEFAULT_NB2_BACKUP_MODEL, DEFAULT_NB3_MODEL } from "./modelCapabilities";

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const PDF_BYTES = Buffer.from("%PDF-1.7\nhello");
const MP4_BYTES = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);

function createBlob(bytes: Uint8Array) {
  return {
    size: bytes.byteLength,
    arrayBuffer: vi
      .fn()
      .mockResolvedValue(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)),
  };
}

describe("nb3MediaPreparation.server (TC-PARITY-08, TC-PARITY-13, TC-PARITY-14, NP-04, NP-05)", () => {
  it("never captures PDF as firstSourceAsset and normalizes video/quicktime to video/mov", async () => {
    const movBytes = new Uint8Array([
      0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x71, 0x74, 0x20, 0x20,
    ]);
    const download = vi
      .fn()
      .mockResolvedValueOnce({ data: createBlob(PDF_BYTES), error: null })
      .mockResolvedValueOnce({ data: createBlob(movBytes), error: null });
    const supabase = {
      storage: { from: vi.fn().mockReturnValue({ download }) },
    } as unknown as SupabaseClient;

    const upload = vi.fn().mockResolvedValue({
      name: "files/v1",
      uri: "https://files.test/v1",
      mimeType: "video/mov",
      state: "PROCESSING",
    });
    const get = vi
      .fn()
      .mockResolvedValueOnce({ state: "PROCESSING" })
      .mockResolvedValueOnce({ state: "ACTIVE" });
    const ai = { files: { upload, get } } as unknown as GoogleGenAI;

    const uploadedNames: string[] = [];
    const res = await prepareInteractionMediaInputs({
      supabase,
      ai,
      paths: ["u/c/ref-1.pdf", "u/c/ref-2.mov"],
      model: DEFAULT_NB3_MODEL,
      mode: "create",
      uploadedGeminiFileNames: uploadedNames,
      captureFirstSourceAsset: true,
    });

    expect(res.firstSourceAsset).toBeUndefined();
    expect(uploadedNames).toEqual(["files/v1"]);
    expect(res.blocks[0]).toMatchObject({ type: "document", mime_type: "application/pdf" });
    expect(res.blocks[1]).toMatchObject({
      type: "video",
      mime_type: "video/mov",
      uri: "https://files.test/v1",
    });
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("NP-04: rejects PDF on NB 2.1 and PDF/Video in upscale mode", async () => {
    const download = vi.fn().mockResolvedValue({ data: createBlob(PDF_BYTES), error: null });
    const supabase = {
      storage: { from: vi.fn().mockReturnValue({ download }) },
    } as unknown as SupabaseClient;
    const ai = { files: { upload: vi.fn(), get: vi.fn() } } as unknown as GoogleGenAI;

    await expect(
      prepareInteractionMediaInputs({
        supabase,
        ai,
        paths: ["u/c/ref-1.pdf"],
        model: DEFAULT_NB2_BACKUP_MODEL,
        mode: "create",
        uploadedGeminiFileNames: [],
      })
    ).rejects.toThrow("Nano Banana 3");

    await expect(
      prepareInteractionMediaInputs({
        supabase,
        ai,
        paths: ["u/c/ref-1.pdf"],
        model: DEFAULT_NB3_MODEL,
        mode: "upscale",
        uploadedGeminiFileNames: [],
      })
    ).rejects.toThrow("not allowed");
  });

  it("NP-05: polls ACTIVE for >15MB PDF, records fileName before poll, handles FAILED/TIMEOUT/ABORT", async () => {
    const uploadedNames: string[] = [];
    const ai = {
      files: {
        upload: vi.fn().mockResolvedValue({
          name: "files/pdf-big",
          uri: "https://files.test/pdf-big",
          mimeType: "application/pdf",
          state: "PROCESSING",
        }),
        get: vi.fn().mockResolvedValue({ state: "FAILED" }),
      },
    } as unknown as GoogleGenAI;

    await expect(
      uploadBufferToGeminiFiles(
        ai,
        { buffer: PDF_BYTES, mimeType: "application/pdf" },
        uploadedNames
      )
    ).rejects.toMatchObject({ statusCode: 422, code: "MEDIA_PROCESSING_FAILED" });
    expect(uploadedNames).toEqual(["files/pdf-big"]);

    const controller = new AbortController();
    controller.abort();
    await expect(
      waitForGeminiFileActive({ ai, fileName: "files/v2", signal: controller.signal })
    ).rejects.toMatchObject({ name: "AbortError" });

    const neverActiveAi = {
      files: { get: vi.fn().mockResolvedValue({ state: "PROCESSING" }) },
    } as unknown as GoogleGenAI;
    await expect(
      waitForGeminiFileActive({
        ai: neverActiveAi,
        fileName: "files/v3",
        maxWaitMs: 5,
        pollIntervalMs: 1,
      })
    ).rejects.toMatchObject({ statusCode: 504, code: "MEDIA_PROCESSING_TIMEOUT" });
  });

  it("TC-PARITY-08: captures firstSourceAsset for image and prepares video block cleanly", async () => {
    const download = vi
      .fn()
      .mockResolvedValueOnce({ data: createBlob(PNG_BYTES), error: null })
      .mockResolvedValueOnce({ data: createBlob(MP4_BYTES), error: null });
    const supabase = {
      storage: { from: vi.fn().mockReturnValue({ download }) },
    } as unknown as SupabaseClient;
    const ai = {
      files: {
        upload: vi.fn().mockResolvedValue({
          name: "files/mp4",
          uri: "https://files.test/mp4",
          mimeType: "video/mp4",
          state: "ACTIVE",
        }),
        get: vi.fn().mockResolvedValue({ state: "ACTIVE" }),
      },
    } as unknown as GoogleGenAI;

    const res = await prepareInteractionMediaInputs({
      supabase,
      ai,
      paths: ["u/c/ref-1.png", "u/c/ref-2.mp4"],
      model: DEFAULT_NB3_MODEL,
      mode: "create",
      uploadedGeminiFileNames: [],
      captureFirstSourceAsset: true,
    });

    expect(res.firstSourceAsset?.mimeType).toBe("image/png");
    expect(res.blocks[0]).toMatchObject({ type: "image", mime_type: "image/png" });
    expect(res.blocks[1]).toMatchObject({ type: "video", mime_type: "video/mp4" });
  });
});
