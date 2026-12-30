import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { MAX_SVG_READ_BYTES } from "@/lib/features/image-gen/svgSanitizer";

const mockRequireApprovedUser = vi.fn();
vi.mock("@/lib/features/auth/requireApprovedUser", () => ({
  requireApprovedUser: () => mockRequireApprovedUser(),
}));

const mockConsumeRateLimit = vi.fn();
vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: (...args: unknown[]) => mockConsumeRateLimit(...args),
}));

const mockSingle = vi.fn();
const mockDownload = vi.fn();
const mockCreateSignedUrl = vi.fn();
vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: vi.fn(() => ({
    from: vi.fn(() => ({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          single: mockSingle,
        }),
      }),
    })),
    storage: {
      from: vi.fn(() => ({
        download: mockDownload,
        createSignedUrl: mockCreateSignedUrl,
      })),
    },
  })),
}));

import { GET } from "./route";
import { AccessPendingError } from "@/lib/utils/errors";

const VALID_ID = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";
const USER_EMAIL = "owner@example.com";

function makeReq(id: string): NextRequest {
  return new NextRequest(new URL(`/api/image-studio/svg/${id}`, "http://localhost"));
}

describe("GET /api/image-studio/svg/[messageId] (TC-NB3-09, NP-04, NP-05)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireApprovedUser.mockResolvedValue({ userId: USER_EMAIL, rank: "pro" });
    mockConsumeRateLimit.mockResolvedValue({ allowed: true });
    mockCreateSignedUrl.mockResolvedValue({
      data: { signedUrl: "https://signed.example/vikini-layered.svg" },
    });
  });

  it("rejects non-UUID (400), rate limit (429), and cross-tenant ownership (403)", async () => {
    const res400 = await GET(makeReq("not-a-uuid"), {
      params: Promise.resolve({ messageId: "not-a-uuid" }),
    });
    expect(res400.status).toBe(400);

    mockConsumeRateLimit.mockResolvedValueOnce({ allowed: false });
    const res429 = await GET(makeReq(VALID_ID), {
      params: Promise.resolve({ messageId: VALID_ID }),
    });
    expect(res429.status).toBe(429);

    mockRequireApprovedUser.mockRejectedValueOnce(new AccessPendingError());
    const resPending = await GET(makeReq(VALID_ID), {
      params: Promise.resolve({ messageId: VALID_ID }),
    });
    expect(resPending.status).toBe(403);
    expect(mockDownload).not.toHaveBeenCalled();

    mockSingle.mockResolvedValueOnce({
      data: {
        id: VALID_ID,
        meta: { svgAsset: { storagePath: "victim@example.com/c/svg-1.svg" } },
        conversations: { user_id: "victim@example.com" },
      },
      error: null,
    });
    const res403 = await GET(makeReq(VALID_ID), {
      params: Promise.resolve({ messageId: VALID_ID }),
    });
    expect(res403.status).toBe(403);
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("blocks SVG storagePath missing user prefix before downloading (403)", async () => {
    mockSingle.mockResolvedValueOnce({
      data: {
        id: VALID_ID,
        meta: { svgAsset: { storagePath: "other@example.com/c/svg-1.svg" } },
        conversations: { user_id: USER_EMAIL },
      },
      error: null,
    });

    const res = await GET(makeReq(VALID_ID), { params: Promise.resolve({ messageId: VALID_ID }) });
    expect(res.status).toBe(403);
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it("blocks SVG exceeding 5 MB BEFORE calling blob.text()", async () => {
    mockSingle.mockResolvedValueOnce({
      data: {
        id: VALID_ID,
        meta: { svgAsset: { storagePath: `${USER_EMAIL}/c/svg-1.svg` } },
        conversations: { user_id: USER_EMAIL },
      },
      error: null,
    });
    const textSpy = vi.fn();
    mockDownload.mockResolvedValueOnce({
      data: { size: MAX_SVG_READ_BYTES + 1, text: textSpy },
      error: null,
    });

    const res = await GET(makeReq(VALID_ID), { params: Promise.resolve({ messageId: VALID_ID }) });
    expect(res.status).toBe(413);
    expect(textSpy).not.toHaveBeenCalled();
  });

  it("returns sanitized SVG, base64 dataUri, and layerTree for valid owner", async () => {
    const rawSvg =
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><g id="bg"><rect/></g></svg>';
    mockSingle.mockResolvedValueOnce({
      data: {
        id: VALID_ID,
        meta: { svgAsset: { storagePath: `${USER_EMAIL}/c/svg-1.svg` } },
        conversations: { user_id: USER_EMAIL },
      },
      error: null,
    });
    mockDownload.mockResolvedValueOnce({
      data: {
        size: rawSvg.length,
        text: async () => rawSvg,
      },
      error: null,
    });

    const res = await GET(makeReq(VALID_ID), { params: Promise.resolve({ messageId: VALID_ID }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.sanitizedSvg).not.toContain("<script>");
    expect(json.data.dataUri).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(json.data.layerTree).toHaveLength(1);
    expect(json.data.downloadUrl).toBe("https://signed.example/vikini-layered.svg");
  });

  it("returns empty downloadUrl instead of stale meta URL when re-signing fails", async () => {
    const rawSvg = '<svg xmlns="http://www.w3.org/2000/svg"><g id="bg"><rect/></g></svg>';
    mockSingle.mockResolvedValueOnce({
      data: {
        id: VALID_ID,
        meta: {
          svgAsset: {
            storagePath: `${USER_EMAIL}/c/svg-1.svg`,
            downloadUrl: "https://stale.supabase.co/storage/v1/object/sign/attachments/old.svg",
          },
        },
        conversations: { user_id: USER_EMAIL },
      },
      error: null,
    });
    mockDownload.mockResolvedValueOnce({
      data: { size: rawSvg.length, text: async () => rawSvg },
      error: null,
    });
    mockCreateSignedUrl.mockResolvedValueOnce({
      data: null,
      error: { message: "sign failed" },
    });

    const res = await GET(makeReq(VALID_ID), { params: Promise.resolve({ messageId: VALID_ID }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.downloadUrl).toBe("");
  });
});
