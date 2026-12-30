// src/lib/features/files/fileValidation.server.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { ValidationError } from "@/lib/utils/errors";
import { checkFileSize } from "@/lib/core/limits";
import { validateFile } from "./fileValidation.server";

vi.mock("@/lib/core/limits", () => ({
  checkFileSize: vi.fn(),
}));

const mockCheckFileSize = vi.mocked(checkFileSize);

describe("validateFile (server-only)", () => {
  beforeEach(() => {
    mockCheckFileSize.mockReset();
    mockCheckFileSize.mockResolvedValue({ allowed: true, maxSizeMB: 20, fileSizeMB: 0 });
  });

  it("throws ValidationError (400) when file is missing", async () => {
    await expect(
      validateFile(null as unknown as File, "missing.txt", "user@example.com")
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("throws ValidationError (400) for blocked extensions like .exe", async () => {
    const exeFile = new File(["MZ"], "malware.exe", { type: "application/octet-stream" });
    await expect(validateFile(exeFile, "malware.exe", "user@example.com")).rejects.toBeInstanceOf(
      ValidationError
    );
  });

  it("throws ValidationError (400) when checkFileSize denies upload", async () => {
    mockCheckFileSize.mockResolvedValueOnce({
      allowed: false,
      maxSizeMB: 10,
      fileSizeMB: 25.4,
    });
    const bigFile = new File(["hello"], "big.txt", { type: "text/plain" });
    await expect(validateFile(bigFile, "big.txt", "user@example.com")).rejects.toThrow(
      "File too large (25.4MB). Your limit is 10MB"
    );
    expect(mockCheckFileSize).toHaveBeenCalledWith("user@example.com", 5);
  });

  it("validates image magic bytes via slice(0, 16) and throws ValidationError on mismatch", async () => {
    const fakePng = new File(["not-a-real-png-header"], "spoof.png", { type: "image/png" });
    const sliceSpy = vi.spyOn(fakePng, "slice");

    await expect(validateFile(fakePng, "spoof.png", "user@example.com")).rejects.toBeInstanceOf(
      ValidationError
    );
    expect(sliceSpy).toHaveBeenCalledWith(0, 16);
  });

  it("TC-A3-06 / NP-05: infers image MIME from ext for valid GIF when browser MIME is empty and rejects spoofed GIF HTML payload", async () => {
    const gifHeader = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0]);
    const validGif = new File([gifHeader], "anim.gif", { type: "" });
    const res = await validateFile(validGif, "anim.gif", "user@example.com");
    expect(res).toEqual({
      filename: "anim.gif",
      ext: "gif",
      mime: "image/gif",
      kind: "image",
      sizeBytes: gifHeader.byteLength,
    });

    const spoofGif = new File(["<html>bad</html>"], "evil.gif", { type: "" });
    await expect(validateFile(spoofGif, "evil.gif", "user@example.com")).rejects.toBeInstanceOf(
      ValidationError
    );
  });
});
