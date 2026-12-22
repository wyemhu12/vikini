import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  requireApprovedUserMock: vi.fn(),
  consumeRateLimitMock: vi.fn(),
  getUserLimitsMock: vi.fn(),
  assertModelAllowedForUserMock: vi.fn(),
  getStoryStateMock: vi.fn(),
  saveStoryStateMock: vi.fn(),
}));

vi.mock("@/lib/features/auth/requireApprovedUser", () => ({
  requireApprovedUser: hoisted.requireApprovedUserMock,
}));

vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: hoisted.consumeRateLimitMock,
}));

vi.mock("@/lib/core/limits", () => ({
  getUserLimits: hoisted.getUserLimitsMock,
  assertModelAllowedForUser: hoisted.assertModelAllowedForUserMock,
}));

vi.mock("@/lib/features/novelcrafter/storyPersistence.server", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/features/novelcrafter/storyPersistence.server")>();
  return {
    ...actual,
    getStoryState: hoisted.getStoryStateMock,
    saveStoryState: hoisted.saveStoryStateMock,
  };
});

import {
  AccessPendingError,
  AppError,
  ForbiddenError,
  UnauthorizedError,
  UserBlockedError,
} from "@/lib/utils/errors";
import { StaleStoryConflictError } from "@/lib/features/novelcrafter/storyEncryption.server";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import { GET, PUT } from "./route";

const VALID_CONVO_ID = "123e4567-e89b-12d3-a456-426614174000";

const DEFAULT_USER_LIMITS = {
  userId: "writer@vikini.net",
  email: "writer@vikini.net",
  rank: "basic" as const,
  daily_message_limit: 100,
  max_file_size_mb: 10,
  features: { web_search: true, unlimited_gems: true },
  allowed_models: ["gemini-2.5-flash", "gemini-3.5-flash-lite"],
};

describe("/api/novelcrafter/state route integration tests (TC-07)", () => {
  beforeEach(() => {
    hoisted.requireApprovedUserMock.mockReset();
    hoisted.consumeRateLimitMock.mockReset();
    hoisted.getUserLimitsMock.mockReset();
    hoisted.assertModelAllowedForUserMock.mockReset();
    hoisted.getStoryStateMock.mockReset();
    hoisted.saveStoryStateMock.mockReset();

    hoisted.requireApprovedUserMock.mockResolvedValue({
      userId: "writer@vikini.net",
      rank: "basic",
    });
    hoisted.consumeRateLimitMock.mockResolvedValue({
      allowed: true,
      retryAfterSeconds: 0,
    });
    hoisted.getUserLimitsMock.mockResolvedValue(DEFAULT_USER_LIMITS);
    hoisted.assertModelAllowedForUserMock.mockResolvedValue(undefined);
  });

  describe("GET /api/novelcrafter/state", () => {
    it("returns 401 when unauthenticated", async () => {
      hoisted.requireApprovedUserMock.mockRejectedValueOnce(
        new UnauthorizedError("Authentication required")
      );
      const req = new NextRequest(
        `http://localhost/api/novelcrafter/state?conversationId=${VALID_CONVO_ID}`
      );
      const res = await GET(req);
      expect(res.status).toBe(401);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    });

    it("TC-P1-01 / NP-01: returns 403 USER_BLOCKED or ACCESS_PENDING before rate limit or persistence", async () => {
      hoisted.requireApprovedUserMock.mockRejectedValueOnce(new UserBlockedError());
      const reqBlocked = new NextRequest(
        `http://localhost/api/novelcrafter/state?conversationId=${VALID_CONVO_ID}`
      );
      const resBlocked = await GET(reqBlocked);
      expect(resBlocked.status).toBe(403);
      expect((await resBlocked.json()).error.code).toBe("USER_BLOCKED");
      expect(resBlocked.headers.get("Cache-Control")).toBe("no-store");

      hoisted.requireApprovedUserMock.mockRejectedValueOnce(new AccessPendingError());
      const reqPending = new NextRequest(
        `http://localhost/api/novelcrafter/state?conversationId=${VALID_CONVO_ID}`
      );
      const resPending = await GET(reqPending);
      expect(resPending.status).toBe(403);
      expect((await resPending.json()).error.code).toBe("ACCESS_PENDING");
      expect(hoisted.consumeRateLimitMock).not.toHaveBeenCalled();
      expect(hoisted.getStoryStateMock).not.toHaveBeenCalled();
    });

    it("returns 400 VALIDATION_ERROR when conversationId is not a valid UUID", async () => {
      const req = new NextRequest(
        "http://localhost/api/novelcrafter/state?conversationId=invalid-id"
      );
      const res = await GET(req);
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error.code).toBe("VALIDATION_ERROR");
    });

    it("returns 200 with decrypted story state for valid request", async () => {
      const mockState = createDefaultStoryState("Chapter 1");
      hoisted.getStoryStateMock.mockResolvedValueOnce(mockState);

      const req = new NextRequest(
        `http://localhost/api/novelcrafter/state?conversationId=${VALID_CONVO_ID}`
      );
      const res = await GET(req);
      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      const body = await res.json();
      expect(body.success).toBe(true);
      expect(body.data.state.chapters[0].title).toBe("Chapter 1");
    });

    it("TC-03A: returns 500 with STORY_STATE_CORRUPTED when getStoryState fails decryption", async () => {
      hoisted.getStoryStateMock.mockRejectedValueOnce(
        new AppError("Story state is unreadable", 500, "STORY_STATE_CORRUPTED")
      );

      const req = new NextRequest(
        `http://localhost/api/novelcrafter/state?conversationId=${VALID_CONVO_ID}`
      );
      const res = await GET(req);
      expect(res.status).toBe(500);
      const body = await res.json();
      expect(body.error.code).toBe("STORY_STATE_CORRUPTED");
    });
  });

  describe("PUT /api/novelcrafter/state", () => {
    it("TC-P1-01 / NP-01: rejects blocked/pending user with 3 MiB body before rate limit or payload check", async () => {
      hoisted.requireApprovedUserMock.mockRejectedValueOnce(new UserBlockedError());
      const req = new NextRequest("http://localhost/api/novelcrafter/state", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: "x".repeat(3 * 1024 * 1024),
      });
      const res = await PUT(req);
      expect(res.status).toBe(403);
      expect((await res.json()).error.code).toBe("USER_BLOCKED");
      expect(hoisted.consumeRateLimitMock).not.toHaveBeenCalled();
      expect(hoisted.saveStoryStateMock).not.toHaveBeenCalled();
    });

    it("rejects pseudo-model vikini-novelcrafter as selectedModel with 400 VALIDATION_ERROR", async () => {
      const badState = {
        ...createDefaultStoryState(),
        selectedModel: "vikini-novelcrafter",
      };
      const req = new NextRequest("http://localhost/api/novelcrafter/state", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: VALID_CONVO_ID,
          state: badState,
        }),
      });

      const res = await PUT(req);
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error.code).toBe("VALIDATION_ERROR");
    });

    it("TC-P1-02 / NP-02: validates routing.featureModels overrides, rejects whitespace/invalid models with 400, forbidden with 403, and calls getUserLimits once", async () => {
      const base = createDefaultStoryState();

      // Whitespace-only slot override -> 400 VALIDATION_ERROR
      const wsReq = new NextRequest("http://localhost/api/novelcrafter/state", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: VALID_CONVO_ID,
          state: { ...base, routing: { ...base.routing, featureModels: { write: "   " } } },
        }),
      });
      const wsRes = await PUT(wsReq);
      expect(wsRes.status).toBe(400);
      expect((await wsRes.json()).error.code).toBe("VALIDATION_ERROR");
      expect(hoisted.saveStoryStateMock).not.toHaveBeenCalled();

      // Pseudo-model in featureModels -> 400 VALIDATION_ERROR
      const pseudoReq = new NextRequest("http://localhost/api/novelcrafter/state", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: VALID_CONVO_ID,
          state: {
            ...base,
            routing: { ...base.routing, featureModels: { write: "vikini-novelcrafter" } },
          },
        }),
      });
      const pseudoRes = await PUT(pseudoReq);
      expect(pseudoRes.status).toBe(400);
      expect((await pseudoRes.json()).error.code).toBe("VALIDATION_ERROR");

      // Rank-restricted model in featureModels -> 403 FORBIDDEN
      hoisted.assertModelAllowedForUserMock
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new ForbiddenError("Model not allowed for rank basic"));
      const forbiddenReq = new NextRequest("http://localhost/api/novelcrafter/state", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: VALID_CONVO_ID,
          state: {
            ...base,
            routing: { ...base.routing, featureModels: { feedback: "claude-sonnet-4.5" } },
          },
        }),
      });
      const forbiddenRes = await PUT(forbiddenReq);
      expect(forbiddenRes.status).toBe(403);
      expect((await forbiddenRes.json()).error.code).toBe("FORBIDDEN");
      expect(hoisted.saveStoryStateMock).not.toHaveBeenCalled();

      // Valid overrides + "inherit" -> getUserLimits called once, "inherit" skipped
      hoisted.getUserLimitsMock.mockClear();
      hoisted.assertModelAllowedForUserMock.mockResolvedValue(undefined);
      hoisted.saveStoryStateMock.mockResolvedValueOnce({ ...base, version: 2 });
      const validReq = new NextRequest("http://localhost/api/novelcrafter/state", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: VALID_CONVO_ID,
          state: {
            ...base,
            routing: {
              ...base.routing,
              featureModels: { write: "inherit", feedback: "gemini-3.5-flash-lite" },
            },
          },
        }),
      });
      const validRes = await PUT(validReq);
      expect(validRes.status).toBe(200);
      expect(hoisted.getUserLimitsMock).toHaveBeenCalledTimes(1);
    });

    it("returns 403 FORBIDDEN when basic user selects a rank-restricted Pro model", async () => {
      hoisted.assertModelAllowedForUserMock.mockRejectedValueOnce(
        new ForbiddenError("Model not allowed for rank basic")
      );
      const stateWithPro = {
        ...createDefaultStoryState(),
        selectedModel: "gemini-4-argon",
      };
      const req = new NextRequest("http://localhost/api/novelcrafter/state", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: VALID_CONVO_ID,
          state: stateWithPro,
        }),
      });

      const res = await PUT(req);
      expect(res.status).toBe(403);
    });

    it("returns 409 DESTRUCTIVE_SAVE_REJECTED with previousChars/nextChars and no-store header, and 409 STALE_STORY_STATE", async () => {
      const validState = createDefaultStoryState("Chương 1");
      const destructiveErr = new AppError(
        "Refusing destructive overwrite",
        409,
        "DESTRUCTIVE_SAVE_REJECTED"
      ) as AppError & { previousChars?: number; nextChars?: number };
      destructiveErr.previousChars = 12_000;
      destructiveErr.nextChars = 100;
      hoisted.saveStoryStateMock.mockRejectedValueOnce(destructiveErr);

      const reqDestructive = new NextRequest("http://localhost/api/novelcrafter/state", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: VALID_CONVO_ID, state: validState }),
      });
      const resDestructive = await PUT(reqDestructive);
      expect(resDestructive.status).toBe(409);
      expect(resDestructive.headers.get("Cache-Control")).toBe("no-store");
      const bodyDestructive = await resDestructive.json();
      expect(bodyDestructive.error.code).toBe("DESTRUCTIVE_SAVE_REJECTED");
      expect(bodyDestructive.error.previousChars).toBe(12_000);
      expect(bodyDestructive.error.nextChars).toBe(100);

      const serverLatest = { ...validState, version: 4 };
      hoisted.saveStoryStateMock.mockRejectedValueOnce(new StaleStoryConflictError(serverLatest));
      const reqStale = new NextRequest("http://localhost/api/novelcrafter/state", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: VALID_CONVO_ID, state: validState }),
      });
      const resStale = await PUT(reqStale);
      expect(resStale.status).toBe(409);
      expect(resStale.headers.get("Cache-Control")).toBe("no-store");
      const staleBody = await resStale.json();
      expect(staleBody.error.code).toBe("STALE_STORY_STATE");
      expect(staleBody.error.serverState.version).toBe(4);
    });

    it("saves and returns updated state on valid PUT", async () => {
      const validState = createDefaultStoryState("Chương 1");
      hoisted.saveStoryStateMock.mockResolvedValueOnce({
        ...validState,
        version: 2,
      });

      const req = new NextRequest("http://localhost/api/novelcrafter/state", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: VALID_CONVO_ID,
          state: validState,
        }),
      });

      const res = await PUT(req);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.data.state.version).toBe(2);
      expect(hoisted.consumeRateLimitMock).toHaveBeenCalledWith(
        "novelcrafter-state-put:writer@vikini.net"
      );
    });

    it("TC-06 Case 6B: uses distinct rate-limit keys for GET vs PUT requests", async () => {
      const validState = createDefaultStoryState("Chương 1");
      hoisted.getStoryStateMock.mockResolvedValueOnce(validState);
      hoisted.saveStoryStateMock.mockResolvedValueOnce({ ...validState, version: 2 });

      const getReq = new NextRequest(
        `http://localhost/api/novelcrafter/state?conversationId=${VALID_CONVO_ID}`
      );
      await GET(getReq);

      const putReq = new NextRequest("http://localhost/api/novelcrafter/state", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: VALID_CONVO_ID,
          state: validState,
        }),
      });
      await PUT(putReq);

      expect(hoisted.consumeRateLimitMock).toHaveBeenNthCalledWith(
        1,
        "novelcrafter-state-get:writer@vikini.net"
      );
      expect(hoisted.consumeRateLimitMock).toHaveBeenNthCalledWith(
        2,
        "novelcrafter-state-put:writer@vikini.net"
      );
    });

    it("includes Zod field path in 400 VALIDATION_ERROR when historyCards[0].thinking exceeds 100,000 chars", async () => {
      const base = createDefaultStoryState("Chương 1");
      const badState = {
        ...base,
        historyCards: [
          {
            id: "card-1",
            feature: "rewrite" as const,
            content: "OK",
            thinking: "T".repeat(100_001),
            model: "gemini-2.5-flash",
            gemName: null,
            personaName: null,
            createdAt: 1700000000000,
          },
        ],
      };
      const req = new NextRequest("http://localhost/api/novelcrafter/state", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: VALID_CONVO_ID,
          state: badState,
        }),
      });

      const res = await PUT(req);
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error.code).toBe("VALIDATION_ERROR");
      expect(body.error.message).toContain("state.historyCards.0.thinking");
      expect(hoisted.saveStoryStateMock).not.toHaveBeenCalled();
    });
  });
});
