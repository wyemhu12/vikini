import { describe, it, expect, vi } from "vitest";
import { shouldClearQueue, createDraftCoordinator, DRAFT_PENDING } from "./draftConversation";

describe("draftConversation", () => {
  describe("shouldClearQueue", () => {
    it("returns false when nextId is DRAFT_PENDING", () => {
      expect(shouldClearQueue(null, DRAFT_PENDING, false)).toBe(false);
      expect(shouldClearQueue("conv-1", DRAFT_PENDING, false)).toBe(false);
    });

    it("returns false when prevId is null and isSelfInitiated is true", () => {
      expect(shouldClearQueue(null, "new-conv-id", true)).toBe(false);
      expect(shouldClearQueue(undefined, "new-conv-id", true)).toBe(false);
    });

    it("returns true when switching between different conversations", () => {
      expect(shouldClearQueue("conv-1", "conv-2", false)).toBe(true);
      expect(shouldClearQueue("conv-1", "conv-2", true)).toBe(true);
      expect(shouldClearQueue(null, "conv-1", false)).toBe(true);
    });

    it("returns false when conversationId remains unchanged", () => {
      expect(shouldClearQueue("conv-1", "conv-1", false)).toBe(false);
      expect(shouldClearQueue(null, null, false)).toBe(false);
    });
  });

  describe("createDraftCoordinator", () => {
    it("coordinates single-flight conversation creation across concurrent calls", async () => {
      let resolveCreate!: (value: { id: string }) => void;
      const mockCreate = vi.fn().mockImplementation(
        () =>
          new Promise<{ id: string }>((resolve) => {
            resolveCreate = resolve;
          })
      );
      const onCreated = vi.fn();

      const coordinator = createDraftCoordinator({
        createConversation: mockCreate,
        onConversationCreated: onCreated,
      });

      // Call ensureConversationId concurrently 3 times
      const pending = Promise.all([
        coordinator.ensureConversationId(),
        coordinator.ensureConversationId(),
        coordinator.ensureConversationId(),
      ]);

      expect(coordinator.isCreating()).toBe(true);
      expect(mockCreate).toHaveBeenCalledTimes(1);

      resolveCreate({ id: "created-conv-123" });
      const [id1, id2, id3] = await pending;

      expect(id1).toBe("created-conv-123");
      expect(id2).toBe("created-conv-123");
      expect(id3).toBe("created-conv-123");
      expect(mockCreate).toHaveBeenCalledTimes(1);
      expect(onCreated).toHaveBeenCalledWith("created-conv-123");
      expect(coordinator.isCreating()).toBe(false);
    });

    it("allows reset to start a new coordinator cycle", async () => {
      const mockCreate = vi
        .fn()
        .mockResolvedValueOnce({ id: "conv-cycle-1" })
        .mockResolvedValueOnce({ id: "conv-cycle-2" });

      const coordinator = createDraftCoordinator({
        createConversation: mockCreate,
      });

      const firstId = await coordinator.ensureConversationId();
      expect(firstId).toBe("conv-cycle-1");

      coordinator.reset();

      const secondId = await coordinator.ensureConversationId();
      expect(secondId).toBe("conv-cycle-2");
      expect(mockCreate).toHaveBeenCalledTimes(2);
    });

    it("throws when createConversation fails to return an id", async () => {
      const mockCreate = vi.fn().mockResolvedValue(null);
      const coordinator = createDraftCoordinator({
        createConversation: mockCreate,
      });

      await expect(coordinator.ensureConversationId()).rejects.toThrow(
        "Failed to create conversation"
      );
    });

    it("TC-GEM-05 / NP-04: reset() mid-flight prevents stale completion from caching createdId, firing onConversationCreated, or clobbering the next cycle", async () => {
      let resolveFirst!: (val: { id: string } | null) => void;
      let resolveSecond!: (val: { id: string } | null) => void;
      const onCreated = vi.fn();

      const mockCreate = vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise<{ id: string } | null>((resolve) => {
              resolveFirst = resolve;
            })
        )
        .mockImplementationOnce(
          () =>
            new Promise<{ id: string } | null>((resolve) => {
              resolveSecond = resolve;
            })
        );

      const coordinator = createDraftCoordinator({
        createConversation: mockCreate,
        onConversationCreated: onCreated,
      });

      const firstPromise = coordinator.ensureConversationId();
      expect(coordinator.isCreating()).toBe(true);

      // Reset while cycle 1 is still pending, then start cycle 2
      coordinator.reset();
      expect(coordinator.isCreating()).toBe(false);

      const secondPromiseA = coordinator.ensureConversationId();
      const secondPromiseB = coordinator.ensureConversationId();
      expect(mockCreate).toHaveBeenCalledTimes(2);
      expect(coordinator.isCreating()).toBe(true);

      // Stale cycle 1 finishes first -> MUST NOT cache stale id, fire callback, or clear cycle 2's inFlightPromise
      resolveFirst({ id: "stale-conv" });
      await firstPromise;
      expect(onCreated).not.toHaveBeenCalled();
      expect(coordinator.isCreating()).toBe(true);

      // Calling ensureConversationId again while cycle 2 is still pending MUST join cycle 2 (not start cycle 3)
      const secondPromiseC = coordinator.ensureConversationId();
      expect(mockCreate).toHaveBeenCalledTimes(2);

      // Cycle 2 finishes -> caches fresh id and notifies callback
      resolveSecond({ id: "fresh-conv" });
      const [idA, idB, idC] = await Promise.all([secondPromiseA, secondPromiseB, secondPromiseC]);
      expect(idA).toBe("fresh-conv");
      expect(idB).toBe("fresh-conv");
      expect(idC).toBe("fresh-conv");
      expect(onCreated).toHaveBeenCalledTimes(1);
      expect(onCreated).toHaveBeenCalledWith("fresh-conv");
      expect(await coordinator.ensureConversationId()).toBe("fresh-conv");
      expect(mockCreate).toHaveBeenCalledTimes(2);
    });
  });
});
