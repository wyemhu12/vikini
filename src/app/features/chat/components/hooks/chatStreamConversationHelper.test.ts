import { describe, it, expect, vi } from "vitest";
import { ensureStreamConversation } from "./chatStreamConversationHelper";

describe("chatStreamConversationHelper", () => {
  it("reuses selectedConversationId without creating a new conversation", async () => {
    const controller = new AbortController();
    const activeConvIdRef = { current: null as string | null };
    const prevConversationIdRef = { current: null as string | null };
    const setCreatingConversation = vi.fn();
    const createConversation = vi.fn();

    const id = await ensureStreamConversation({
      controller,
      selectedConversationId: "conv-existing",
      activeConvIdRef,
      prevConversationIdRef,
      isUnmountedRef: { current: false },
      abortControllerRef: { current: controller },
      setCreatingConversation,
      createConversation,
    });

    expect(id).toBe("conv-existing");
    expect(activeConvIdRef.current).toBe("conv-existing");
    expect(prevConversationIdRef.current).toBe("conv-existing");
    expect(createConversation).not.toHaveBeenCalled();
    expect(setCreatingConversation).not.toHaveBeenCalled();
  });

  it("creates and activates a new conversation when none is selected", async () => {
    const controller = new AbortController();
    const activeConvIdRef = { current: null as string | null };
    const prevConversationIdRef = { current: null as string | null };
    const setCreatingConversation = vi.fn();
    const setSelectedConversationId = vi.fn();
    let beforeActivateResult: boolean | void = undefined;

    const createConversation = vi.fn(
      async (opts?: { onBeforeActivate?: (id: string) => boolean | void }) => {
        beforeActivateResult = opts?.onBeforeActivate?.("conv-new-1");
        return { id: "conv-new-1" };
      }
    );

    const id = await ensureStreamConversation({
      controller,
      selectedConversationId: null,
      activeConvIdRef,
      prevConversationIdRef,
      isUnmountedRef: { current: false },
      abortControllerRef: { current: controller },
      setCreatingConversation,
      setSelectedConversationId,
      createConversation,
    });

    expect(beforeActivateResult).toBe(true);
    expect(id).toBe("conv-new-1");
    expect(setSelectedConversationId).toHaveBeenCalledWith("conv-new-1");
    expect(setCreatingConversation).toHaveBeenNthCalledWith(1, true);
    expect(setCreatingConversation).toHaveBeenNthCalledWith(2, false);
  });

  it("aborts activation and returns null when stream controller is aborted mid-creation", async () => {
    const controller = new AbortController();
    const activeConvIdRef = { current: null as string | null };
    const prevConversationIdRef = { current: null as string | null };
    const setCreatingConversation = vi.fn();
    const setSelectedConversationId = vi.fn();
    let beforeActivateResult: boolean | void = undefined;

    const createConversation = vi.fn(
      async (opts?: { onBeforeActivate?: (id: string) => boolean | void }) => {
        controller.abort();
        beforeActivateResult = opts?.onBeforeActivate?.("conv-stale");
        return { id: "conv-stale" };
      }
    );

    const id = await ensureStreamConversation({
      controller,
      selectedConversationId: null,
      activeConvIdRef,
      prevConversationIdRef,
      isUnmountedRef: { current: false },
      abortControllerRef: { current: controller },
      setCreatingConversation,
      setSelectedConversationId,
      createConversation,
    });

    expect(beforeActivateResult).toBe(false);
    expect(id).toBeNull();
    expect(setSelectedConversationId).not.toHaveBeenCalled();
    expect(setCreatingConversation).toHaveBeenLastCalledWith(false);
  });
});
