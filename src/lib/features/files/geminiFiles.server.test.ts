import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockUpload, mockGet, mockFrom, mockDownload, mockUpdate, mockEq, mockMaybeSingle } =
  vi.hoisted(() => ({
    mockUpload: vi.fn(),
    mockGet: vi.fn(),
    mockFrom: vi.fn(),
    mockDownload: vi.fn(),
    mockUpdate: vi.fn(),
    mockEq: vi.fn(),
    mockMaybeSingle: vi.fn(),
  }));

vi.mock("@/lib/core/genaiClient", () => ({
  getGenAIClient: () => ({
    files: {
      upload: mockUpload,
      get: mockGet,
    },
  }),
}));

vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: () => ({
    from: mockFrom,
    storage: {
      from: () => ({
        download: mockDownload,
      }),
    },
  }),
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    withContext: () => ({
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    }),
  },
}));

import { refreshGeminiUri, uploadToGemini, waitForGeminiFileActive } from "./geminiFiles.server";

describe("geminiFiles.server (TC-A5-15)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uploads native MIME file to Gemini and returns uri + name", async () => {
    mockUpload.mockResolvedValue({ name: "files/abc", uri: "https://gemini.local/files/abc" });

    const res = await uploadToGemini(Buffer.from("pdf-bytes"), "doc.pdf", "application/pdf");

    expect(res).not.toBeNull();
    expect(res?.name).toBe("files/abc");
    expect(res?.uri).toBe("https://gemini.local/files/abc");
  });

  it("skips non-native MIME types and returns null on upload failure", async () => {
    const nonNative = await uploadToGemini(Buffer.from("zip"), "a.zip", "application/zip");
    expect(nonNative).toBeNull();
    expect(mockUpload).not.toHaveBeenCalled();

    mockUpload.mockRejectedValue(new Error("upload down"));
    const failed = await uploadToGemini(Buffer.from("png"), "img.png", "image/png");
    expect(failed).toBeNull();
  });

  it("waitForGeminiFileActive resolves ACTIVE and handles FAILED/ERROR", async () => {
    mockGet.mockResolvedValueOnce({ state: "ACTIVE" });
    await expect(waitForGeminiFileActive("files/1", 1000)).resolves.toEqual({
      ready: true,
      state: "ACTIVE",
    });

    mockGet.mockResolvedValueOnce({ state: "FAILED" });
    await expect(waitForGeminiFileActive("files/2", 1000)).resolves.toEqual({
      ready: false,
      state: "FAILED",
    });
  });

  it("refreshGeminiUri scopes update by user_id and handles updateError safely", async () => {
    const expiredRow = {
      id: "file-1",
      user_id: "user@test.com",
      filename: "doc.pdf",
      mime_type: "application/pdf",
      storage_path: "user/conv/doc.pdf",
      bucket: "vikini-files",
      gemini_file_name: "files/old",
      gemini_file_uri: "https://old",
      gemini_expires_at: new Date(Date.now() - 10_000).toISOString(),
    };

    const selectChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: mockMaybeSingle,
    };
    const updateChain = {
      eq: mockEq,
    };
    mockEq.mockReturnValue(updateChain);

    mockFrom.mockImplementation(() => ({
      select: () => selectChain,
      update: mockUpdate.mockReturnValue(updateChain),
    }));

    mockMaybeSingle.mockResolvedValue({ data: expiredRow, error: null });
    mockDownload.mockResolvedValue({
      data: { arrayBuffer: async () => new TextEncoder().encode("pdf").buffer },
      error: null,
    });
    mockUpload.mockResolvedValue({ name: "files/new", uri: "https://new" });

    // Happy path: both eq("id", fileId) and eq("user_id", userId) must be called
    mockEq.mockReturnValueOnce({ eq: mockEq }).mockResolvedValueOnce({ error: null });

    const refreshed = await refreshGeminiUri("file-1", "user@test.com");
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(mockEq).toHaveBeenCalledWith("id", "file-1");
    expect(mockEq).toHaveBeenCalledWith("user_id", "user@test.com");
    expect(refreshed?.gemini_file_name).toBe("files/new");

    // Error path: updateError returns original row without claiming new URI
    mockEq.mockReset();
    mockEq
      .mockReturnValueOnce({ eq: mockEq })
      .mockResolvedValueOnce({ error: { message: "rls error" } });

    const fallback = await refreshGeminiUri("file-1", "user@test.com");
    expect(fallback?.gemini_file_name).toBe("files/old");
  });
});
