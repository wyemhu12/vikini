import { describe, it, expect } from "vitest";
import { DEFAULT_NB2_BACKUP_MODEL, DEFAULT_NB3_MODEL } from "./modelCapabilities";
import {
  getAcceptedStudioMimeTypes,
  getStudioMediaKind,
  inspectStudioMediaFiles,
  isStudioImageFile,
  partitionCompatibleStudioFiles,
  resolveStudioFileMime,
  toGeminiInteractionMediaMime,
} from "./studioMediaValidation";

describe("studioMediaValidation", () => {
  it("resolves .mov MIME fallback when browser leaves file.type empty", () => {
    expect(resolveStudioFileMime({ name: "clip.MOV", type: "" })).toBe("video/quicktime");
    expect(getStudioMediaKind({ name: "clip.mov", type: "" })).toBe("video");
    expect(isStudioImageFile({ name: "clip.mov", type: "" })).toBe(false);
    expect(isStudioImageFile({ name: "photo.png", type: "image/png" })).toBe(true);
    expect(toGeminiInteractionMediaMime("video/quicktime")).toBe("video/mov");
  });

  it("computes accepted MIME types and limits per model and mode", () => {
    const nb3Create = getAcceptedStudioMimeTypes(DEFAULT_NB3_MODEL, "create");
    expect(nb3Create).toContain("application/pdf");
    expect(nb3Create).toContain("video/mp4");

    const nb2Create = getAcceptedStudioMimeTypes(DEFAULT_NB2_BACKUP_MODEL, "create");
    expect(nb2Create).not.toContain("application/pdf");
    expect(nb2Create).toContain("video/mp4");

    const nb3Upscale = getAcceptedStudioMimeTypes(DEFAULT_NB3_MODEL, "upscale");
    expect(nb3Upscale).not.toContain("application/pdf");
    expect(nb3Upscale).not.toContain("video/mp4");
  });

  it("flags PDF/Video count limits and partitions incompatible files", () => {
    const files = [
      { name: "a.pdf", type: "application/pdf" },
      { name: "b.pdf", type: "application/pdf" },
      { name: "c.pdf", type: "application/pdf" },
      { name: "d.pdf", type: "application/pdf" },
      { name: "v1.mp4", type: "video/mp4" },
      { name: "p1.png", type: "image/png" },
    ];
    const summary = inspectStudioMediaFiles(files, DEFAULT_NB3_MODEL, "create");
    expect(summary.pdfOverLimit).toBe(true);
    expect(summary.videoOverLimit).toBe(false);

    const partitioned = partitionCompatibleStudioFiles(files, DEFAULT_NB3_MODEL, "upscale");
    expect(partitioned.droppedCount).toBe(5);
    expect(partitioned.compatible).toEqual([{ name: "p1.png", type: "image/png" }]);
  });

  it("returns empty accepted MIME types and drops all image attachments for OpenUncensored models", () => {
    expect(getAcceptedStudioMimeTypes("qwen-image-3-uncensored", "create")).toEqual([]);
    expect(getAcceptedStudioMimeTypes("chroma", "create")).toEqual([]);

    const files = [{ name: "ref.png", type: "image/png" }];
    const check = inspectStudioMediaFiles(files, "qwen-image-3-uncensored", "create");
    expect(check.unsupportedImage).toBe(true);

    const partitioned = partitionCompatibleStudioFiles(files, "chroma", "create");
    expect(partitioned.droppedCount).toBe(1);
    expect(partitioned.compatible).toEqual([]);
  });
});
