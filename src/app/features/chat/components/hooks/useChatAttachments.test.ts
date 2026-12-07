import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useChatAttachments } from "./useChatAttachments";
import type { FrontendConversation } from "../../hooks/useConversation";

vi.mock("@/lib/features/files/useFiles", () => ({
  useFiles: vi.fn(() => ({ fileCount: 0 })),
}));

describe("useChatAttachments (TC-GEM-05, NP-04)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("TC-GEM-05(c): returns existing selectedConversationId immediately without calling createConversation", async () => {
    const createConversation = vi.fn();
    const setSelectedConversationIdAndUrl = vi.fn();

    const { result } = renderHook(() =>
      useChatAttachments({
        selectedConversationId: "c-existing",
        renderedMessages: [],
        landingModel: "gemini-3-flash-preview",
        createConversation,
        setSelectedConversationIdAndUrl,
      })
    );

    const id = await result.current.ensureConversationId();
    expect(id).toBe("c-existing");
    expect(createConversation).not.toHaveBeenCalled();
    expect(setSelectedConversationIdAndUrl).not.toHaveBeenCalled();
  });

  it("TC-GEM-05(a): preserves single-flight across createConversation ref change and onBeforeActivate -> setActiveId -> mutate() window", async () => {
    let resolveMutate!: () => void;
    let selectedId: string | null = null;
    const setSelectedConversationIdAndUrl = vi.fn();
    const createImpl = vi.fn(
      async (options: {
        model: string;
        onBeforeActivate?: (conversationId: string) => void;
      }): Promise<FrontendConversation | null> => {
        // Simulate useConversationMutations: onBeforeActivate -> setActiveId -> await mutate()
        options.onBeforeActivate?.("c-new");
        selectedId = "c-new";
        await new Promise<void>((resolve) => {
          resolveMutate = resolve;
        });
        return { id: "c-new", title: "New Chat", model: options.model };
      }
    );

    const { result, rerender } = renderHook(
      ({
        convId,
        createFn,
      }: {
        convId: string | null;
        createFn: (options: {
          model: string;
          onBeforeActivate?: (conversationId: string) => void;
        }) => Promise<FrontendConversation | null>;
      }) =>
        useChatAttachments({
          selectedConversationId: convId,
          renderedMessages: [],
          landingModel: "gemini-3-flash-preview",
          createConversation: createFn,
          setSelectedConversationIdAndUrl,
        }),
      {
        initialProps: { convId: null as string | null, createFn: createImpl },
      }
    );

    // Call ensureConversationId concurrently twice while createConversation changes reference (simulating setCreatingConversation(true))
    let p1!: Promise<string>;
    let p2!: Promise<string>;
    await act(async () => {
      p1 = result.current.ensureConversationId();
      // Simulate React re-render when setCreatingConversation(true) creates a new callback ref
      // AND when setActiveId("c-new") promotes selectedConversationId during await mutate()
      rerender({
        convId: selectedId,
        createFn: vi.fn((opts) => createImpl(opts)),
      });
      p2 = result.current.ensureConversationId();
    });

    await act(async () => {
      resolveMutate();
      await Promise.resolve();
    });

    const [id1, id2] = await Promise.all([p1, p2]);
    expect(id1).toBe("c-new");
    expect(id2).toBe("c-new");
    expect(createImpl).toHaveBeenCalledTimes(1);
    expect(setSelectedConversationIdAndUrl).toHaveBeenCalledTimes(1);
    expect(setSelectedConversationIdAndUrl).toHaveBeenCalledWith("c-new");
  });

  it("TC-GEM-05(b) / NP-04: rejects with AbortError and never hijacks URL when user switches conversation during await mutate()", async () => {
    let resolveMutate!: () => void;
    const setSelectedConversationIdAndUrl = vi.fn();
    const createConversation = vi.fn(
      async (options: {
        model: string;
        onBeforeActivate?: (conversationId: string) => void;
      }): Promise<FrontendConversation | null> => {
        options.onBeforeActivate?.("c-new");
        await new Promise<void>((resolve) => {
          resolveMutate = resolve;
        });
        return { id: "c-new", title: "New Chat", model: options.model };
      }
    );

    const { result, rerender } = renderHook(
      ({ convId }: { convId: string | null }) =>
        useChatAttachments({
          selectedConversationId: convId,
          renderedMessages: [],
          landingModel: "gemini-3-flash-preview",
          createConversation,
          setSelectedConversationIdAndUrl,
        }),
      { initialProps: { convId: null as string | null } }
    );

    let pendingPromise!: Promise<string>;
    await act(async () => {
      pendingPromise = result.current.ensureConversationId();
      // User switches to another conversation while await mutate() is still pending
      rerender({ convId: "c-other" });
    });

    const rejection = pendingPromise.catch((err: unknown) => err);
    await act(async () => {
      resolveMutate();
    });

    const err = await rejection;
    expect(err).toMatchObject({ name: "AbortError" });
    expect(setSelectedConversationIdAndUrl).not.toHaveBeenCalled();

    // Returning to Landing (null) must NOT serve stale "c-new"
    rerender({ convId: null });
    createConversation.mockResolvedValueOnce({ id: "c-fresh", title: "New Chat" });
    const freshId = await result.current.ensureConversationId();
    expect(freshId).toBe("c-fresh");
  });

  it("TC-GEM-05(b) / NP-04: rejects with AbortError when user returns Home (null) after self-promotion or unmounts mid-flight", async () => {
    let resolveMutateHome!: () => void;
    const setSelectedConversationIdAndUrl = vi.fn();
    const createConversationHome = vi.fn(
      async (options: {
        model: string;
        onBeforeActivate?: (conversationId: string) => void;
      }): Promise<FrontendConversation | null> => {
        options.onBeforeActivate?.("c-draft-1");
        await new Promise<void>((resolve) => {
          resolveMutateHome = resolve;
        });
        return { id: "c-draft-1", title: "New Chat", model: options.model };
      }
    );

    const { result, rerender } = renderHook(
      ({ convId }: { convId: string | null }) =>
        useChatAttachments({
          selectedConversationId: convId,
          renderedMessages: [],
          landingModel: "gemini-3-flash-preview",
          createConversation: createConversationHome,
          setSelectedConversationIdAndUrl,
        }),
      { initialProps: { convId: null as string | null } }
    );

    let homePromise!: Promise<string>;
    await act(async () => {
      homePromise = result.current.ensureConversationId();
    });
    // Commit 1: self-promotion from setActiveId("c-draft-1") while await mutate() is still pending
    await act(async () => {
      rerender({ convId: "c-draft-1" });
    });
    // Commit 2: user clicks Home (selectedConversationId -> null) before mutate() settles
    await act(async () => {
      rerender({ convId: null });
    });

    const homeErrPromise = homePromise.catch((e: unknown) => e);
    await act(async () => {
      resolveMutateHome();
    });
    expect(await homeErrPromise).toMatchObject({ name: "AbortError" });
    expect(setSelectedConversationIdAndUrl).not.toHaveBeenCalled();

    // Unmount mid-flight case
    let resolveMutateUnmount!: () => void;
    const createConversationUnmount = vi.fn(async (): Promise<FrontendConversation | null> => {
      await new Promise<void>((resolve) => {
        resolveMutateUnmount = resolve;
      });
      return { id: "c-unmount", title: "New Chat" };
    });

    const { result: unmountResult, unmount } = renderHook(() =>
      useChatAttachments({
        selectedConversationId: null,
        renderedMessages: [],
        landingModel: "gemini-3-flash-preview",
        createConversation: createConversationUnmount,
        setSelectedConversationIdAndUrl,
      })
    );

    let unmountPromise!: Promise<string>;
    await act(async () => {
      unmountPromise = unmountResult.current.ensureConversationId();
    });
    const unmountErrPromise = unmountPromise.catch((e: unknown) => e);
    unmount();

    await act(async () => {
      resolveMutateUnmount();
    });
    expect(await unmountErrPromise).toMatchObject({ name: "AbortError" });
    expect(setSelectedConversationIdAndUrl).not.toHaveBeenCalled();
  });

  it("TC-LOAD-04: calls onBeforeDraftActivate exactly once before URL sync on both normal onBeforeActivate and fallback (!activatedEarly) paths", async () => {
    const callOrder: string[] = [];
    const onBeforeDraftActivate = vi.fn((id: string) => {
      callOrder.push(`draft:${id}`);
      return true;
    });
    const setSelectedConversationIdAndUrl = vi.fn((id: string) => {
      callOrder.push(`url:${id}`);
    });

    // (a) Normal path: createConversation invokes onBeforeActivate
    let activationResult: boolean | void = undefined;
    const createNormal = vi.fn(
      async (options: {
        model: string;
        onBeforeActivate?: (conversationId: string) => boolean | void;
      }): Promise<FrontendConversation | null> => {
        activationResult = options.onBeforeActivate?.("conv-draft");
        return { id: "conv-draft", title: "New Chat", model: options.model };
      }
    );

    const { result } = renderHook(() =>
      useChatAttachments({
        selectedConversationId: null,
        renderedMessages: [],
        landingModel: "gemini-3-flash-preview",
        createConversation: createNormal,
        setSelectedConversationIdAndUrl,
        onBeforeDraftActivate,
      })
    );

    const idA = await result.current.ensureConversationId();
    expect(idA).toBe("conv-draft");
    expect(activationResult).toBe(true);
    expect(onBeforeDraftActivate).toHaveBeenCalledTimes(1);
    expect(onBeforeDraftActivate).toHaveBeenCalledWith("conv-draft");
    expect(callOrder).toEqual(["draft:conv-draft", "url:conv-draft"]);

    // (b) Fallback path (!activatedEarly): mock createConversation does not invoke onBeforeActivate
    callOrder.length = 0;
    onBeforeDraftActivate.mockClear();
    setSelectedConversationIdAndUrl.mockClear();

    const createFallback = vi.fn(
      async (): Promise<FrontendConversation | null> => ({ id: "conv-fallback", title: "New Chat" })
    );

    const { result: fallbackResult } = renderHook(() =>
      useChatAttachments({
        selectedConversationId: null,
        renderedMessages: [],
        landingModel: "gemini-3-flash-preview",
        createConversation: createFallback,
        setSelectedConversationIdAndUrl,
        onBeforeDraftActivate,
      })
    );

    const idB = await fallbackResult.current.ensureConversationId();
    expect(idB).toBe("conv-fallback");
    expect(onBeforeDraftActivate).toHaveBeenCalledTimes(1);
    expect(onBeforeDraftActivate).toHaveBeenCalledWith("conv-fallback");
    expect(callOrder).toEqual(["draft:conv-fallback", "url:conv-fallback"]);
  });

  it("NP-02(b): returns false from onBeforeActivate and rejects with AbortError when stale, unmounted, or rejected by onBeforeDraftActivate", async () => {
    const setSelectedConversationIdAndUrl = vi.fn();

    // (1) Stale navigation BEFORE onBeforeActivate fires
    let triggerActivate!: () => void;
    let staleCallbackReturn: boolean | void = undefined;
    const onBeforeDraftActivateStale = vi.fn(() => true);
    const createStale = vi.fn(
      async (options: {
        model: string;
        onBeforeActivate?: (conversationId: string) => boolean | void;
      }): Promise<FrontendConversation | null> => {
        await new Promise<void>((resolve) => {
          triggerActivate = resolve;
        });
        staleCallbackReturn = options.onBeforeActivate?.("c-new");
        return { id: "c-new", title: "New Chat", model: options.model };
      }
    );

    const { result: staleResult, rerender: rerenderStale } = renderHook(
      ({ convId }: { convId: string | null }) =>
        useChatAttachments({
          selectedConversationId: convId,
          renderedMessages: [],
          landingModel: "gemini-3-flash-preview",
          createConversation: createStale,
          setSelectedConversationIdAndUrl,
          onBeforeDraftActivate: onBeforeDraftActivateStale,
        }),
      { initialProps: { convId: null as string | null } }
    );

    let stalePromise!: Promise<string>;
    await act(async () => {
      stalePromise = staleResult.current.ensureConversationId();
      rerenderStale({ convId: "c-other" });
    });
    const staleErrPromise = stalePromise.catch((e: unknown) => e);
    await act(async () => {
      triggerActivate();
    });
    expect(await staleErrPromise).toMatchObject({ name: "AbortError" });
    expect(staleCallbackReturn).toBe(false);
    expect(onBeforeDraftActivateStale).not.toHaveBeenCalled();
    expect(setSelectedConversationIdAndUrl).not.toHaveBeenCalled();

    // (2) Unmount BEFORE onBeforeActivate fires
    let triggerUnmountActivate!: () => void;
    let unmountCallbackReturn: boolean | void = undefined;
    const onBeforeDraftActivateUnmount = vi.fn(() => true);
    const createUnmount = vi.fn(
      async (options: {
        model: string;
        onBeforeActivate?: (conversationId: string) => boolean | void;
      }): Promise<FrontendConversation | null> => {
        await new Promise<void>((resolve) => {
          triggerUnmountActivate = resolve;
        });
        unmountCallbackReturn = options.onBeforeActivate?.("c-unmount");
        return { id: "c-unmount", title: "New Chat", model: options.model };
      }
    );

    const { result: unmountResult, unmount } = renderHook(() =>
      useChatAttachments({
        selectedConversationId: null,
        renderedMessages: [],
        landingModel: "gemini-3-flash-preview",
        createConversation: createUnmount,
        setSelectedConversationIdAndUrl,
        onBeforeDraftActivate: onBeforeDraftActivateUnmount,
      })
    );

    let unmountPromise!: Promise<string>;
    await act(async () => {
      unmountPromise = unmountResult.current.ensureConversationId();
    });
    const unmountErr = unmountPromise.catch((e: unknown) => e);
    unmount();
    await act(async () => {
      triggerUnmountActivate();
    });
    expect(await unmountErr).toMatchObject({ name: "AbortError" });
    expect(unmountCallbackReturn).toBe(false);
    expect(onBeforeDraftActivateUnmount).not.toHaveBeenCalled();
    expect(setSelectedConversationIdAndUrl).not.toHaveBeenCalled();

    // (3) onBeforeDraftActivate returns false
    let rejectedCallbackReturn: boolean | void = undefined;
    const onReject = vi.fn(() => false);
    const createRejected = vi.fn(
      async (options: {
        model: string;
        onBeforeActivate?: (conversationId: string) => boolean | void;
      }): Promise<FrontendConversation | null> => {
        rejectedCallbackReturn = options.onBeforeActivate?.("c-rejected");
        return { id: "c-rejected", title: "New Chat", model: options.model };
      }
    );

    const { result: rejectResult } = renderHook(() =>
      useChatAttachments({
        selectedConversationId: null,
        renderedMessages: [],
        landingModel: "gemini-3-flash-preview",
        createConversation: createRejected,
        setSelectedConversationIdAndUrl,
        onBeforeDraftActivate: onReject,
      })
    );

    const rejectErr = await rejectResult.current.ensureConversationId().catch((e: unknown) => e);
    expect(rejectErr).toMatchObject({ name: "AbortError" });
    expect(rejectedCallbackReturn).toBe(false);
    expect(onReject).toHaveBeenCalledWith("c-rejected");
    expect(setSelectedConversationIdAndUrl).not.toHaveBeenCalled();
  });
});
