// /app/api/novelcrafter/chapters/[chapterId]/route.test.ts
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  requireApprovedUserMock: vi.fn(),
  consumeRateLimitMock: vi.fn(),
  patchStoryChapterMock: vi.fn(),
}));

vi.mock("@/lib/features/auth/requireApprovedUser", () => ({
  requireApprovedUser: hoisted.requireApprovedUserMock,
}));

vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: hoisted.consumeRateLimitMock,
}));

vi.mock("@/lib/features/novelcrafter/chapterPersistence.server", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/features/novelcrafter/chapterPersistence.server")>();
  return {
    ...actual,
    patchStoryChapter: hoisted.patchStoryChapterMock,
  };
});

import { StaleChapterConflictError } from "@/lib/features/novelcrafter/storyEncryption.server";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import { AppError, NotFoundError, UnauthorizedError, UserBlockedError } from "@/lib/utils/errors";
import { PATCH } from "./route";

const CONVO_ID = "123e4567-e89b-12d3-a456-426614174000";

function makePatchReq(body: unknown, chapterId = "ch-1") {
  return {
    req: new NextRequest(`http://localhost/api/novelcrafter/chapters/${chapterId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    context: { params: Promise.resolve({ chapterId }) },
  };
}

describe("PATCH /api/novelcrafter/chapters/[chapterId] (TC-P2-03 & NP-P2-03)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hoisted.requireApprovedUserMock.mockResolvedValue({
      userId: "writer@vikini.net",
      rank: "basic",
    });
    hoisted.consumeRateLimitMock.mockResolvedValue({
      allowed: true,
      retryAfterSeconds: 0,
    });
  });

  it("enforces auth, approval, dedicated rate limit, and size/schema validation before DB writes", async () => {
    // 401 unauthenticated
    hoisted.requireApprovedUserMock.mockRejectedValueOnce(new UnauthorizedError("No auth"));
    const u = makePatchReq({ conversationId: CONVO_ID, expectedVersion: 1, patch: { title: "A" } });
    const res401 = await PATCH(u.req, u.context);
    expect(res401.status).toBe(401);
    expect(res401.headers.get("Cache-Control")).toBe("no-store");

    // 403 blocked before rate limit
    hoisted.requireApprovedUserMock.mockRejectedValueOnce(new UserBlockedError());
    const b = makePatchReq({ conversationId: CONVO_ID, expectedVersion: 1, patch: { title: "A" } });
    const res403 = await PATCH(b.req, b.context);
    expect(res403.status).toBe(403);
    expect(hoisted.consumeRateLimitMock).not.toHaveBeenCalled();

    // 429 rate limit using dedicated chapter patch key
    hoisted.consumeRateLimitMock.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 30 });
    const r = makePatchReq({ conversationId: CONVO_ID, expectedVersion: 1, patch: { title: "A" } });
    const res429 = await PATCH(r.req, r.context);
    expect(res429.status).toBe(429);
    expect(hoisted.consumeRateLimitMock).toHaveBeenCalledWith(
      "novelcrafter-chapter-patch:writer@vikini.net"
    );

    // 600 KiB payload (e.g. long chapter with 15 snapshots) is allowed (no longer 413)
    const sampleCh = createDefaultStoryState("Chương 1").chapters[0];
    hoisted.patchStoryChapterMock.mockResolvedValueOnce({
      chapter: { ...sampleCh, version: 2 },
      storyVersion: 2,
      updatedAt: 1234,
    });
    const fifteenSnapReq = makePatchReq({
      conversationId: CONVO_ID,
      expectedVersion: 1,
      patch: {
        snapshots: Array.from({ length: 15 }, (_, i) => ({
          id: `s-${i}`,
          content: "A".repeat(40 * 1024),
          wordCount: 5000,
          createdAt: i + 1,
        })),
      },
    });
    expect((await PATCH(fifteenSnapReq.req, fifteenSnapReq.context)).status).toBe(200);

    // 413 payload > 2 MiB
    const huge = makePatchReq({
      conversationId: CONVO_ID,
      expectedVersion: 1,
      patch: { content: "X".repeat(2 * 1024 * 1024 + 1024) },
    });
    const res413 = await PATCH(huge.req, huge.context);
    expect(res413.status).toBe(413);

    // 400 empty chapterId / >100 chars / empty patch
    const badId = makePatchReq(
      { conversationId: CONVO_ID, expectedVersion: 1, patch: { title: "Ok" } },
      "   "
    );
    expect((await PATCH(badId.req, badId.context)).status).toBe(400);

    const emptyPatch = makePatchReq({
      conversationId: CONVO_ID,
      expectedVersion: 1,
      patch: {},
    });
    expect((await PATCH(emptyPatch.req, emptyPatch.context)).status).toBe(400);
  });

  it("returns 200 on success and 409 STALE_CHAPTER_STATE / DESTRUCTIVE_SAVE_REJECTED / 404 envelopes cleanly", async () => {
    const sampleChapter = createDefaultStoryState("Chương 1").chapters[0];
    hoisted.patchStoryChapterMock.mockResolvedValueOnce({
      chapter: { ...sampleChapter, version: 2, content: "Nội dung mới" },
      storyVersion: 6,
      updatedAt: 9999,
    });

    const okCall = makePatchReq({
      conversationId: CONVO_ID,
      expectedVersion: 1,
      patch: { content: "Nội dung mới" },
    });
    const res200 = await PATCH(okCall.req, okCall.context);
    expect(res200.status).toBe(200);
    const json200 = (await res200.json()) as {
      data: { chapter: { version: number }; storyVersion: number };
    };
    expect(json200.data.chapter.version).toBe(2);
    expect(json200.data.storyVersion).toBe(6);

    // 409 STALE_CHAPTER_STATE includes serverChapter + serverStoryVersion
    const serverCh = { ...sampleChapter, version: 3, content: "Bản từ tab khác" };
    hoisted.patchStoryChapterMock.mockRejectedValueOnce(new StaleChapterConflictError(serverCh, 7));
    const staleCall = makePatchReq({
      conversationId: CONVO_ID,
      expectedVersion: 1,
      patch: { content: "Cục bộ" },
    });
    const resStale = await PATCH(staleCall.req, staleCall.context);
    expect(resStale.status).toBe(409);
    const staleJson = (await resStale.json()) as {
      error: { code: string; serverChapter: { version: number }; serverStoryVersion: number };
    };
    expect(staleJson.error.code).toBe("STALE_CHAPTER_STATE");
    expect(staleJson.error.serverChapter.version).toBe(3);
    expect(staleJson.error.serverStoryVersion).toBe(7);

    // 409 DESTRUCTIVE_SAVE_REJECTED
    const destErr = new AppError("Drop >90%", 409, "DESTRUCTIVE_SAVE_REJECTED") as AppError & {
      previousChars: number;
      nextChars: number;
    };
    destErr.previousChars = 5000;
    destErr.nextChars = 10;
    hoisted.patchStoryChapterMock.mockRejectedValueOnce(destErr);
    const destCall = makePatchReq({
      conversationId: CONVO_ID,
      expectedVersion: 1,
      patch: { content: "tiny" },
    });
    const resDest = await PATCH(destCall.req, destCall.context);
    expect(resDest.status).toBe(409);
    const destJson = (await resDest.json()) as {
      error: { code: string; previousChars: number; nextChars: number };
    };
    expect(destJson.error.previousChars).toBe(5000);
    expect(destJson.error.nextChars).toBe(10);

    // 404 NotFound
    hoisted.patchStoryChapterMock.mockRejectedValueOnce(new NotFoundError("Story chapter"));
    const nfCall = makePatchReq({
      conversationId: CONVO_ID,
      expectedVersion: 1,
      patch: { title: "X" },
    });
    expect((await PATCH(nfCall.req, nfCall.context)).status).toBe(404);
  });
});
