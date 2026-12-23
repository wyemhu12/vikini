import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  requireApprovedUserMock: vi.fn(),
  consumeRateLimitMock: vi.fn(),
  listMock: vi.fn(),
  archiveMock: vi.fn(),
  restoreMock: vi.fn(),
  deleteMock: vi.fn(),
}));

vi.mock("@/lib/features/auth/requireApprovedUser", () => ({
  requireApprovedUser: hoisted.requireApprovedUserMock,
}));

vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: hoisted.consumeRateLimitMock,
}));

vi.mock("@/lib/features/novelcrafter/trashPersistence.server", () => ({
  listStoryTrashItems: hoisted.listMock,
  archiveItemToTrash: hoisted.archiveMock,
  restoreTrashItemToStory: hoisted.restoreMock,
  deleteTrashItems: hoisted.deleteMock,
}));

import { StaleStoryConflictError } from "@/lib/features/novelcrafter/storyPersistence.server";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import { NotFoundError, UnauthorizedError } from "@/lib/utils/errors";
import { DELETE, GET, maxDuration, POST } from "./route";

const CONVO_ID = "123e4567-e89b-12d3-a456-426614174000";
const TRASH_ID = "223e4567-e89b-12d3-a456-426614174000";

describe("/api/novelcrafter/trash (Phase 8B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hoisted.requireApprovedUserMock.mockResolvedValue({ userId: "writer@vikini.net" });
    hoisted.consumeRateLimitMock.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
    hoisted.listMock.mockResolvedValue([]);
    hoisted.archiveMock.mockResolvedValue({
      id: TRASH_ID,
      itemType: "chapter",
      originalItemId: "ch-1",
      itemSubtype: null,
      title: "Ch 1",
      preview: "",
      wordCount: 0,
      deletedAt: "2026-12-23T00:00:00Z",
      expiresAt: "2027-01-22T00:00:00Z",
      remainingDays: 30,
    });
    hoisted.deleteMock.mockResolvedValue({ deletedCount: 1 });
  });

  it("enforces maxDuration=30, auth, IDOR 404, and Cache-Control: no-store on GET", async () => {
    expect(maxDuration).toBe(30);

    const okRes = await GET(
      new NextRequest(`http://localhost/api/novelcrafter/trash?conversationId=${CONVO_ID}`)
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("Cache-Control")).toBe("no-store");

    hoisted.requireApprovedUserMock.mockRejectedValueOnce(new UnauthorizedError());
    expect(
      (
        await GET(
          new NextRequest(`http://localhost/api/novelcrafter/trash?conversationId=${CONVO_ID}`)
        )
      ).status
    ).toBe(401);

    hoisted.listMock.mockRejectedValueOnce(new NotFoundError("Story"));
    expect(
      (
        await GET(
          new NextRequest(`http://localhost/api/novelcrafter/trash?conversationId=${CONVO_ID}`)
        )
      ).status
    ).toBe(404);
  });

  it("POST enforces 2 MiB cap, accepts 600 KiB 15-snapshot chapter, and maps StaleStoryConflictError to 409", async () => {
    const baseChapter = createDefaultStoryState("Chương 1").chapters[0];
    const large15SnapChapter = {
      ...baseChapter,
      snapshots: Array.from({ length: 15 }, (_, i) => ({
        id: `s-${i}`,
        content: "A".repeat(40 * 1024),
        wordCount: 5000,
        createdAt: i + 1,
      })),
    };
    const okRes = await POST(
      new NextRequest("http://localhost/api/novelcrafter/trash", {
        method: "POST",
        body: JSON.stringify({
          action: "trash",
          conversationId: CONVO_ID,
          itemType: "chapter",
          item: large15SnapChapter,
        }),
      })
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("Cache-Control")).toBe("no-store");

    const tooLargeRes = await POST(
      new NextRequest("http://localhost/api/novelcrafter/trash", {
        method: "POST",
        body: JSON.stringify({
          action: "trash",
          conversationId: CONVO_ID,
          itemType: "chapter",
          item: { ...baseChapter, content: "X".repeat(2 * 1024 * 1024 + 1024) },
        }),
      })
    );
    expect(tooLargeRes.status).toBe(413);

    const serverState = createDefaultStoryState("Server");
    hoisted.restoreMock.mockRejectedValueOnce(new StaleStoryConflictError(serverState));
    const conflictRes = await POST(
      new NextRequest("http://localhost/api/novelcrafter/trash", {
        method: "POST",
        body: JSON.stringify({
          action: "restore",
          conversationId: CONVO_ID,
          trashItemId: TRASH_ID,
        }),
      })
    );
    expect(conflictRes.status).toBe(409);
    const json = await conflictRes.json();
    expect(json.error.code).toBe("STALE_STORY_STATE");
    expect(json.error.serverState.chapters[0].title).toBe("Server");
  });

  it("DELETE handles single delete and empty trash all=true", async () => {
    const singleRes = await DELETE(
      new NextRequest(
        `http://localhost/api/novelcrafter/trash?conversationId=${CONVO_ID}&id=${TRASH_ID}`,
        { method: "DELETE" }
      )
    );
    expect(singleRes.status).toBe(200);
    expect(hoisted.deleteMock).toHaveBeenCalledWith("writer@vikini.net", CONVO_ID, {
      id: TRASH_ID,
    });

    const allRes = await DELETE(
      new NextRequest(
        `http://localhost/api/novelcrafter/trash?conversationId=${CONVO_ID}&all=true`,
        { method: "DELETE" }
      )
    );
    expect(allRes.status).toBe(200);
    expect(hoisted.deleteMock).toHaveBeenCalledWith("writer@vikini.net", CONVO_ID, { all: true });
  });
});
