import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadConversationAsTxt, downloadConversationById } from "./download";

describe("download utilities (TC-A4-03)", () => {
  const mockCreateObjectURL = vi.fn((_blob: Blob) => "blob:mock-conv-url");
  const mockRevokeObjectURL = vi.fn();
  let capturedBlob: Blob | null = null;
  let lastAnchor: { href: string; download: string; click: ReturnType<typeof vi.fn> } | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    capturedBlob = null;
    mockCreateObjectURL.mockImplementation((blob: Blob) => {
      capturedBlob = blob;
      return "blob:mock-conv-url";
    });
    vi.stubGlobal("URL", {
      createObjectURL: mockCreateObjectURL,
      revokeObjectURL: mockRevokeObjectURL,
    });

    vi.spyOn(document, "createElement").mockImplementation(() => {
      const anchor = {
        href: "",
        download: "",
        click: vi.fn(),
      };
      lastAnchor = anchor;
      return anchor as unknown as HTMLElement;
    });
    vi.spyOn(document.body, "appendChild").mockImplementation((node) => node);
    vi.spyOn(document.body, "removeChild").mockImplementation((node) => node);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("throws when downloadConversationAsTxt is called with empty messages", () => {
    expect(() => downloadConversationAsTxt([])).toThrow("Nội dung trống, không thể tải xuống.");
  });

  it("exports formatted TXT content and sanitizes filename", async () => {
    downloadConversationAsTxt(
      [
        { role: "user", content: "Xin chào" },
        { role: "assistant", content: "Chào bạn!" },
      ],
      "Chat / test?"
    );

    expect(lastAnchor?.click).toHaveBeenCalledTimes(1);
    expect(lastAnchor?.download).toMatch(/^Chat {2}test_\d+\.txt$/);
    expect(mockRevokeObjectURL).toHaveBeenCalledWith("blob:mock-conv-url");
    expect(capturedBlob).not.toBeNull();
    const text = await capturedBlob!.text();
    expect(text).toContain("[USER]:\nXin chào");
    expect(text).toContain("[AI]:\nChào bạn!");
  });

  it("encodes conversationId and unwraps envelope json.data.messages in downloadConversationById", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          messages: [
            { role: "user", content: "Hello" },
            { role: "assistant", content: "World" },
          ],
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const ok = await downloadConversationById("conv/1?x=1", "Chat");

    expect(ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith("/api/conversations?id=conv%2F1%3Fx%3D1");
    expect(capturedBlob).not.toBeNull();
    const text = await capturedBlob!.text();
    expect(text).toContain("[USER]:\nHello");
    expect(text).toContain("[AI]:\nWorld");
  });

  it("throws clear error when envelope messages array is empty or fetch fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ success: true, data: { messages: [] } }),
      })
    );

    await expect(downloadConversationById("c1", "Chat")).rejects.toThrow(
      "Cuộc trò chuyện này chưa có tin nhắn nào."
    );

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        statusText: "Not Found",
      })
    );
    await expect(downloadConversationById("c1", "Chat")).rejects.toThrow("Lỗi kết nối: 404");
  });
});
