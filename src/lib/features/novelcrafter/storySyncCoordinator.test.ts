// /lib/features/novelcrafter/storySyncCoordinator.test.ts
import { describe, expect, it, vi } from "vitest";
import {
  isStaleStoryStateErrorResponse,
  NovelcrafterSyncCoordinator,
  resolveSaveFailurePresentation,
  shouldApplyRemoteStoryLoad,
} from "./storySyncCoordinator";
import { createDefaultStoryState, STALE_STORY_STATE_MESSAGE } from "./types";

describe("NovelcrafterSyncCoordinator & Save Helpers (TC-01 & TC-06)", () => {
  it("TC-01 Case 1A: isolates per-story single-flight queues so switching stories never leaks version", async () => {
    const coordinator = new NovelcrafterSyncCoordinator();
    coordinator.seedServerMeta("story-A", { version: 2, updatedAt: 1000 });
    coordinator.seedServerMeta("story-B", { version: 5, updatedAt: 5000 });

    const stateA = { ...createDefaultStoryState(), version: 2, updatedAt: 1100 };
    const stateB = { ...createDefaultStoryState(), version: 5, updatedAt: 5100 };

    let resolvePutA!: () => void;
    const putAPromise = new Promise<void>((res) => {
      resolvePutA = res;
    });

    const sendPutA = vi.fn(async (_id: string, prepared) => {
      await putAPromise;
      return {
        status: "saved" as const,
        savedState: { ...prepared, version: prepared.version + 1, updatedAt: 1200 },
      };
    });

    const sendPutB = vi.fn(async (_id: string, prepared) => ({
      status: "saved" as const,
      savedState: { ...prepared, version: prepared.version + 1, updatedAt: 5200 },
    }));

    const flightA = coordinator.enqueueSave("story-A", stateA, sendPutA);
    const outcomeB = await coordinator.enqueueSave("story-B", stateB, sendPutB);

    expect(sendPutB).toHaveBeenCalledTimes(1);
    expect(sendPutB.mock.calls[0]?.[1].version).toBe(5);
    expect(outcomeB).toEqual({
      status: "saved",
      version: 6,
      updatedAt: 5200,
      ackedSnapshotUpdatedAt: 5100,
      chapterVersions: { "ch-1": 1 },
    });

    resolvePutA();
    const outcomeA = await flightA;
    expect(outcomeA.status).toBe("saved");
    expect(coordinator.getServerMeta("story-A")?.version).toBe(3);
    expect(coordinator.getServerMeta("story-B")?.version).toBe(6);
  });

  it("TC-01 Case 1B: deduplicates concurrent ensureStory calls onto a single shared promise", async () => {
    const coordinator = new NovelcrafterSyncCoordinator();
    let resolveCreate!: (id: string) => void;
    const createFn = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveCreate = resolve;
        })
    );

    const pending = Promise.all([
      coordinator.ensureStory(["existing-1"], createFn),
      coordinator.ensureStory(["existing-1"], createFn),
    ]);

    expect(coordinator.isCreatingStory()).toBe(true);
    expect(createFn).toHaveBeenCalledTimes(1);

    resolveCreate("new-story-uuid");
    const [id1, id2] = await pending;

    expect(createFn).toHaveBeenCalledTimes(1);
    expect(id1).toBe("new-story-uuid");
    expect(id2).toBe("new-story-uuid");
    expect(coordinator.isCreatingStory()).toBe(false);
  });

  it("TC-01 Case 1C: converts 429 rate_limited into retryAfterMs", async () => {
    const coordinator = new NovelcrafterSyncCoordinator();
    const state = createDefaultStoryState();

    const outcome = await coordinator.enqueueSave("story-1", state, async () => ({
      status: "rate_limited",
      retryAfterSeconds: 4,
    }));

    expect(outcome).toEqual({
      status: "rate_limited",
      retryAfterMs: 4000,
      unflushedScope: { kind: "full" },
    });
  });

  it("TC-01 Case 1D (M10): stamps BOTH version AND updatedAt on queued PUT when server clock is ahead", async () => {
    const coordinator = new NovelcrafterSyncCoordinator();
    coordinator.seedServerMeta("story-1", { version: 1, updatedAt: 1000 });

    const s1 = { ...createDefaultStoryState(), version: 1, updatedAt: 1100 };
    const s2 = { ...createDefaultStoryState(), version: 1, updatedAt: 1200 };

    let releaseFirstPut!: () => void;
    const firstPutGate = new Promise<void>((res) => {
      releaseFirstPut = res;
    });

    const receivedStates: Array<{ version: number; updatedAt: number }> = [];
    const sendPut = vi.fn(async (_id: string, prepared) => {
      receivedStates.push({ version: prepared.version, updatedAt: prepared.updatedAt });
      if (receivedStates.length === 1) {
        await firstPutGate;
        // Server clock is ahead at 1300 (> s2.updatedAt = 1200)
        return {
          status: "saved" as const,
          savedState: { ...prepared, version: 2, updatedAt: 1300 },
        };
      }
      return {
        status: "saved" as const,
        savedState: { ...prepared, version: 3, updatedAt: 1400 },
      };
    });

    const p1 = coordinator.enqueueSave("story-1", s1, sendPut);
    const p2 = coordinator.enqueueSave("story-1", s2, sendPut);
    releaseFirstPut();

    const [res1, res2] = await Promise.all([p1, p2]);
    expect(res1.status).toBe("saved");
    expect(res2.status).toBe("saved");
    expect(receivedStates).toEqual([
      { version: 1, updatedAt: 1100 },
      { version: 2, updatedAt: 1301 },
    ]);
  });

  it("TC-01 Case 1E & 1H (M12, M17, M20, m23): guards epochs across conflict recovery and releases recovery lock before recovery PUT", async () => {
    const coordinator = new NovelcrafterSyncCoordinator();
    coordinator.seedServerMeta("story-X", { version: 1, updatedAt: 1000 });

    const sOld = { ...createDefaultStoryState(), version: 1, updatedAt: 1100 };
    const conflictOutcome = await coordinator.enqueueSave(
      "story-X",
      sOld,
      async () => ({ status: "conflict" }),
      { epoch: 0 }
    );

    expect(conflictOutcome).toEqual({
      status: "conflict",
      unsavedState: sOld,
      newEpoch: 1,
      canAutoRecover: true,
      conflictScope: "story",
    });

    // Old pre-conflict timer with epoch 0 is immediately superseded
    const staleTimerOutcome = await coordinator.enqueueSave(
      "story-X",
      sOld,
      async () => ({ status: "saved", savedState: sOld }),
      { epoch: 0 }
    );
    expect(staleTimerOutcome).toEqual({ status: "superseded" });

    // Start conflict recovery lock (simulating GET in-flight)
    let finishGet!: () => void;
    const getGate = new Promise<void>((res) => {
      finishGet = res;
    });

    let postGetEpoch = 0;
    const recoveryPromise = coordinator.runConflictRecovery("story-X", async () => {
      await getGate;
      // Bump epoch a 2nd time right after GET finishes (M20)
      postGetEpoch = coordinator.bumpEpoch("story-X");
      coordinator.seedServerMeta("story-X", { version: 2, updatedAt: 2000 });
      return postGetEpoch;
    });

    expect(coordinator.isRecovering("story-X")).toBe(true);

    // While GET is in flight, any immediate enqueueSave is superseded (no 2nd recovery opened)
    const duringGetSave = await coordinator.enqueueSave(
      "story-X",
      { ...sOld, updatedAt: 1500 },
      async () => ({ status: "saved", savedState: sOld }),
      { epoch: 1 }
    );
    expect(duringGetSave).toEqual({ status: "superseded" });

    finishGet();
    const resolvedEpoch = await recoveryPromise;
    expect(resolvedEpoch).toBe(2);
    expect(coordinator.isRecovering("story-X")).toBe(false);

    // Snapshot typed during GET with epoch 1 is also superseded after the 2nd bump
    const typedDuringGetOutcome = await coordinator.enqueueSave(
      "story-X",
      { ...sOld, updatedAt: 1600 },
      async () => ({ status: "saved", savedState: sOld }),
      { epoch: 1 }
    );
    expect(typedDuringGetOutcome).toEqual({ status: "superseded" });

    // Recovery PUT runs outside the lock with epoch 2 (m23a: zero deadlock)
    const mergedState = { ...sOld, version: 2, updatedAt: 2001 };
    const recoveryPutOutcome = await coordinator.enqueueSave(
      "story-X",
      mergedState,
      async (_id, prepared) => ({
        status: "saved",
        savedState: { ...prepared, version: 3, updatedAt: 2100 },
      }),
      { epoch: 2 }
    );
    expect(recoveryPutOutcome.status).toBe("saved");

    // Verify MAX_CONSECUTIVE_CONFLICT_RECOVERIES = 2 cap
    const c1 = await coordinator.enqueueSave("story-X", mergedState, async () => ({
      status: "conflict",
    }));
    const c2 = await coordinator.enqueueSave("story-X", mergedState, async () => ({
      status: "conflict",
    }));
    const c3 = await coordinator.enqueueSave("story-X", mergedState, async () => ({
      status: "conflict",
    }));

    expect(c1.status === "conflict" && c1.canAutoRecover).toBe(true);
    expect(c2.status === "conflict" && c2.canAutoRecover).toBe(true);
    expect(c3.status === "conflict" && c3.canAutoRecover).toBe(false);

    // Manual retry resets consecutive recoveries counter (m27)
    coordinator.resetConsecutiveRecoveries("story-X");
    const cAfterReset = await coordinator.enqueueSave("story-X", mergedState, async () => ({
      status: "conflict",
    }));
    expect(cAfterReset.status === "conflict" && cAfterReset.canAutoRecover).toBe(true);
  });

  it("TC-01 Case 1F & 1I (M19a, M19b): consumes skipInitialGet atomically once and distinguishes candidate new story IDs", async () => {
    const coordinator = new NovelcrafterSyncCoordinator();
    coordinator.markSkipInitialGet("S1");

    // 1st visit to S1 consumes the flag and skips GET
    const firstVisit = shouldApplyRemoteStoryLoad({
      storyId: "S1",
      coordinator,
      currentOwnerStoryId: "S1",
    });
    expect(firstVisit).toEqual({ shouldFetch: false, shouldPromoteUnsaved: false });

    // 2nd visit to S1 after switching to S2 fetches normally (Timeline L)
    const secondVisit = shouldApplyRemoteStoryLoad({
      storyId: "S1",
      coordinator,
      currentOwnerStoryId: "S2",
    });
    expect(secondVisit).toEqual({ shouldFetch: true, shouldPromoteUnsaved: false });

    // Candidate new story ID check while ensureStory is in flight (Timeline N)
    let finishCreate!: () => void;
    const createGate = new Promise<void>((res) => {
      finishCreate = res;
    });

    const createPromise = coordinator.ensureStory(["OLD"], async () => {
      await createGate;
      return "NEW";
    });

    expect(coordinator.isCandidateNewStoryId("OLD")).toBe(false);
    expect(coordinator.isCandidateNewStoryId("NEW")).toBe(true);

    finishCreate();
    await createPromise;
    expect(coordinator.isCandidateNewStoryId("NEW")).toBe(false);
  });

  it("TC-06 Case 6A & 6C (m2, m22): distinguishes Stale 400 from Zod 400 and suppresses toast on background auto-save errors", () => {
    expect(
      isStaleStoryStateErrorResponse(400, {
        error: { message: STALE_STORY_STATE_MESSAGE, code: "VALIDATION_ERROR" },
      })
    ).toBe(true);
    expect(
      isStaleStoryStateErrorResponse(400, {
        error: { message: "Invalid conversationId", code: "VALIDATION_ERROR" },
      })
    ).toBe(false);
    expect(
      isStaleStoryStateErrorResponse(500, { error: { message: STALE_STORY_STATE_MESSAGE } })
    ).toBe(false);

    const autoError = resolveSaveFailurePresentation(
      { status: "error", message: "Network error" },
      false
    );
    expect(autoError.shouldShowErrorToast).toBe(false);
    expect(autoError.nextSaveStatus).toBe("error");

    const manualError = resolveSaveFailurePresentation(
      { status: "error", message: "Network error" },
      true
    );
    expect(manualError.shouldShowErrorToast).toBe(true);

    const payloadError = resolveSaveFailurePresentation({ status: "payload_too_large" }, false);
    expect(payloadError.shouldTrimPayloadAndRetry).toBe(true);
  });

  it("TC-W2B-12 (NP-3): clears orphaned queuedByStory on sendPut rejection so v2 never replays after v3", async () => {
    const coordinator = new NovelcrafterSyncCoordinator();
    coordinator.seedServerMeta("s1", { version: 1, updatedAt: 1000 });

    const v1 = { ...createDefaultStoryState(), title: "v1", version: 1, updatedAt: 1100 };
    const v2 = { ...createDefaultStoryState(), title: "v2", version: 1, updatedAt: 1200 };
    const v3 = { ...createDefaultStoryState(), title: "v3", version: 1, updatedAt: 1300 };

    let rejectV1!: (err: Error) => void;
    const v1Gate = new Promise<never>((_res, rej) => {
      rejectV1 = rej;
    });

    const failingSendPut = vi.fn(async () => v1Gate);

    const p1 = coordinator.enqueueSave("s1", v1, failingSendPut);
    const p2 = coordinator.enqueueSave("s1", v2, failingSendPut);

    rejectV1(new Error("network"));

    await expect(p1).rejects.toThrow("network");
    await expect(p2).rejects.toThrow("network");

    const sentTitles: string[] = [];
    const recoverySendPut = vi.fn(async (_id: string, prepared) => {
      sentTitles.push(prepared.title);
      return {
        status: "saved" as const,
        savedState: { ...prepared, version: prepared.version + 1, updatedAt: 1400 },
      };
    });

    const outcomeV3 = await coordinator.enqueueSave("s1", v3, recoverySendPut);
    expect(outcomeV3.status).toBe("saved");
    expect(recoverySendPut).toHaveBeenCalledTimes(1);
    expect(sentTitles).toEqual(["v3"]);
  });

  it("TC-P2-09 (1-2): upgrades queued dirty scope from chapter PATCH to full PUT when Story Bible edit queues while in flight", async () => {
    const coordinator = new NovelcrafterSyncCoordinator();
    coordinator.seedServerMeta("s1", { version: 5, updatedAt: 1000 }, [{ id: "ch-1", version: 1 }]);

    const ch1Draft = {
      ...createDefaultStoryState(),
      version: 5,
      chapters: [
        { ...createDefaultStoryState().chapters[0], id: "ch-1", content: "Ch1", version: 1 },
      ],
      updatedAt: 1100,
    };
    const bibleDraft = {
      ...ch1Draft,
      storyBible: { ...ch1Draft.storyBible, synopsis: "Updated synopsis" },
      updatedAt: 1200,
    };

    let releasePatch!: () => void;
    const patchGate = new Promise<void>((res) => {
      releasePatch = res;
    });

    const dispatchedScopes: Array<{ kind: string; chapterId?: string }> = [];
    const dispatchSave = vi.fn(async (_id: string, prepared, scope) => {
      dispatchedScopes.push(scope);
      if (scope.kind === "chapter") {
        await patchGate;
        return {
          status: "chapter_saved" as const,
          chapter: { ...prepared.chapters[0], version: 2, updatedAt: 1150 },
          storyVersion: 6,
          updatedAt: 1150,
        };
      }
      return {
        status: "saved" as const,
        savedState: { ...prepared, version: prepared.version + 1, updatedAt: 1250 },
      };
    });

    const p1 = coordinator.enqueueSave("s1", ch1Draft, dispatchSave, {
      scope: { kind: "chapter", chapterId: "ch-1" },
    });
    const p2 = coordinator.enqueueSave("s1", bibleDraft, dispatchSave, {
      scope: { kind: "full" },
    });

    releasePatch();
    const [o1, o2] = await Promise.all([p1, p2]);
    expect(dispatchedScopes).toEqual([{ kind: "chapter", chapterId: "ch-1" }, { kind: "full" }]);
    expect(o1.status).toBe("saved");
    expect(o2.status).toBe("saved");
  });

  it("TC-P2-09 (3): same-tab PATCH followed by PUT stamps both storyVersion and updated chapter.version with zero false 409", async () => {
    const coordinator = new NovelcrafterSyncCoordinator();
    const base = createDefaultStoryState();
    coordinator.seedServerMeta("s1", { version: 5, updatedAt: 1000 }, [{ id: "ch-1", version: 1 }]);

    const dispatchSave = vi.fn(async (_id: string, prepared, scope) => {
      if (scope.kind === "chapter") {
        return {
          status: "chapter_saved" as const,
          chapter: { ...prepared.chapters[0], version: 2, updatedAt: 1200 },
          storyVersion: 6,
          updatedAt: 1200,
        };
      }
      expect(prepared.version).toBe(6);
      expect(prepared.chapters[0].version).toBe(2);
      return {
        status: "saved" as const,
        savedState: { ...prepared, version: 7, updatedAt: 1300 },
      };
    });

    const patchOutcome = await coordinator.enqueueSave(
      "s1",
      { ...base, version: 5 },
      dispatchSave,
      {
        scope: { kind: "chapter", chapterId: "ch-1" },
      }
    );
    expect(patchOutcome).toMatchObject({
      status: "saved",
      version: 6,
      chapterVersions: { "ch-1": 2 },
    });

    // Even if caller passes stale version 5 / ch version 1, stampStateForPut fixes both
    const staleCallerState = {
      ...base,
      version: 5,
      chapters: [{ ...base.chapters[0], id: "ch-1", version: 1 }],
    };
    const putOutcome = await coordinator.enqueueSave("s1", staleCallerState, dispatchSave, {
      scope: { kind: "full" },
    });
    expect(putOutcome.status).toBe("saved");
    if (putOutcome.status === "saved") {
      expect(putOutcome.version).toBe(7);
    }
  });

  it("TC-P2-09 (4): 2-tab PATCH keeps confirmedStoryVersion when server jumps > prevConfirmed+1 and triggers 409 on subsequent PUT", async () => {
    const coordinator = new NovelcrafterSyncCoordinator();
    const base = createDefaultStoryState();
    const twoChapters = {
      ...base,
      version: 5,
      chapters: [
        { ...base.chapters[0], id: "ch-1", version: 1 },
        { ...base.chapters[0], id: "ch-2", title: "Ch 2", version: 1 },
      ],
    };
    coordinator.seedServerMeta("s1", { version: 5, updatedAt: 1000 }, twoChapters.chapters);

    // Tab A did a full PUT (5 -> 6), then Tab B PATCHed ch-2 receiving storyVersion 7 (!== 5 + 1)
    const patchOutcome = await coordinator.enqueueSave(
      "s1",
      twoChapters,
      vi.fn(async () => ({
        status: "chapter_saved" as const,
        chapter: { ...twoChapters.chapters[1], version: 2, updatedAt: 1500 },
        storyVersion: 7,
        updatedAt: 1500,
      })),
      { scope: { kind: "chapter", chapterId: "ch-2" } }
    );

    expect(patchOutcome).toMatchObject({
      status: "saved",
      version: 5, // must NOT leak unconfirmed 7
      chapterVersions: { "ch-2": 2 },
    });
    expect(coordinator.getConfirmedVersion("s1")).toBe(5);

    const putDispatch = vi.fn(async (_id: string, prepared) => {
      expect(prepared.version).toBe(5);
      expect(prepared.chapters[1].version).toBe(2);
      return {
        status: "conflict" as const,
        serverState: { ...twoChapters, version: 7, updatedAt: 1600 },
      };
    });

    const putOutcome = await coordinator.enqueueSave("s1", twoChapters, putDispatch, {
      scope: { kind: "full" },
    });
    expect(putOutcome).toMatchObject({
      status: "conflict",
      conflictScope: "story",
      serverState: { version: 7 },
    });
  });

  it("TC-W2-12: preserves queued full scope in unflushedScope when chapter PATCH hits rate_limited, destructive_rejected, or error", async () => {
    const base = createDefaultStoryState();
    const chId = base.chapters[0].id;

    for (const transportResult of [
      { status: "rate_limited" as const, retryAfterSeconds: 2 },
      { status: "destructive_rejected" as const, previousChars: 1000, nextChars: 50 },
      { status: "error" as const, message: "Network fail" },
    ]) {
      const coordinator = new NovelcrafterSyncCoordinator();
      coordinator.seedServerMeta("s1", { version: 1, updatedAt: 1000 }, base.chapters);
      let releaseFirst!: () => void;
      const firstGate = new Promise<void>((res) => {
        releaseFirst = res;
      });

      const firstPromise = coordinator.enqueueSave(
        "s1",
        base,
        async () => {
          await firstGate;
          return transportResult;
        },
        { scope: { kind: "chapter", chapterId: chId } }
      );

      // Queue a full Story Bible save while chapter PATCH is in flight
      const queuedState = {
        ...base,
        updatedAt: base.updatedAt + 100,
        storyBible: { ...base.storyBible, braindump: "Updated bible" },
      };
      void coordinator.enqueueSave(
        "s1",
        queuedState,
        async () => ({
          status: "saved" as const,
          savedState: queuedState,
        }),
        { scope: { kind: "full" } }
      );

      releaseFirst();
      const outcome = await firstPromise;
      expect(outcome).toMatchObject({
        status: transportResult.status,
        unflushedScope: { kind: "full" },
      });
    }
  });

  it("TC-P2-09 (5): falls back from 404 PATCH to full PUT and preserves conflictScope + serverChapter payload", async () => {
    const coordinator = new NovelcrafterSyncCoordinator();
    const base = createDefaultStoryState();
    coordinator.seedServerMeta("s1", { version: 2, updatedAt: 1000 });

    const calls: string[] = [];
    const fallbackToConflict = vi.fn(async (_id: string, prepared, scope) => {
      calls.push(scope.kind);
      if (scope.kind === "chapter") {
        return { status: "not_found" as const };
      }
      return {
        status: "conflict" as const,
        serverState: { ...prepared, version: 3, updatedAt: 2000 },
      };
    });

    const fallbackOutcome = await coordinator.enqueueSave("s1", base, fallbackToConflict, {
      scope: { kind: "chapter", chapterId: "ch-new" },
    });
    expect(calls).toEqual(["chapter", "full"]);
    expect(fallbackOutcome).toMatchObject({
      status: "conflict",
      conflictScope: "story",
      serverState: { version: 3 },
    });

    // Separate chapter conflict passthrough check
    coordinator.bumpEpoch("s1");
    const serverChapter = { ...base.chapters[0], content: "Server text", version: 4 };
    const chConflictOutcome = await coordinator.enqueueSave(
      "s1",
      base,
      vi.fn(async () => ({
        status: "conflict" as const,
        serverChapter,
        serverStoryVersion: 9,
      })),
      { scope: { kind: "chapter", chapterId: "ch-1" } }
    );
    expect(chConflictOutcome).toMatchObject({
      status: "conflict",
      conflictScope: "chapter",
      conflictChapterId: "ch-1",
      serverChapter,
      serverStoryVersion: 9,
    });
  });

  it("Phase 4 Wave 5: preserves allowDestructive across queued saves and forwards it in dispatchOpts", async () => {
    const coordinator = new NovelcrafterSyncCoordinator();
    const base = createDefaultStoryState("Chapter 1");
    let resolveFirst!: (res: { status: "saved"; savedState: typeof base }) => void;
    const seenDispatchFlags: Array<boolean | undefined> = [];
    let callCount = 0;

    const p1 = coordinator.enqueueSave(
      "s1",
      base,
      async (_id, _state, _scope, dispatchOpts) => {
        callCount += 1;
        seenDispatchFlags.push(dispatchOpts?.allowDestructive);
        if (callCount === 1) {
          return await new Promise((res) => {
            resolveFirst = res;
          });
        }
        return { status: "saved", savedState: { ...base, version: 3, updatedAt: 2000 } };
      },
      { scope: { kind: "full" } }
    );

    const p2 = coordinator.enqueueSave(
      "s1",
      { ...base, updatedAt: base.updatedAt + 10 },
      async () => ({ status: "saved", savedState: { ...base, version: 3, updatedAt: 2000 } }),
      { scope: { kind: "full" }, allowDestructive: true }
    );

    // Coalescing a subsequent non-destructive enqueue must NOT clear pending allowDestructive
    const p3 = coordinator.enqueueSave(
      "s1",
      { ...base, updatedAt: base.updatedAt + 20 },
      async () => ({
        status: "saved",
        savedState: { ...base, version: 4, updatedAt: 2100 },
      }),
      { scope: { kind: "full" }, allowDestructive: false }
    );

    resolveFirst({ status: "saved", savedState: { ...base, version: 2, updatedAt: 1500 } });
    await Promise.all([p1, p2, p3]);
    expect(seenDispatchFlags).toEqual([false, true]);
  });

  it("TC-A2-08: upgrades chapter-scoped save to full PUT when dispatchSave returns payload_too_large", async () => {
    const coordinator = new NovelcrafterSyncCoordinator();
    const base = createDefaultStoryState("Chapter 1");
    const scopesSeen: string[] = [];

    const outcome = await coordinator.enqueueSave(
      "s-large",
      base,
      async (_id, prepared, scope) => {
        scopesSeen.push(scope.kind);
        if (scope.kind === "chapter") {
          return { status: "payload_too_large" };
        }
        return { status: "saved", savedState: { ...prepared, version: 2, updatedAt: 2000 } };
      },
      { scope: { kind: "chapter", chapterId: "ch-1" } }
    );

    expect(scopesSeen).toEqual(["chapter", "full"]);
    expect(outcome.status).toBe("saved");
  });
});
