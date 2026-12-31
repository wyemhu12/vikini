import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useProjectNavigation } from "./useProjectNavigation";
import type { FrontendConversation } from "../../hooks/useConversation";

let mockLastDeletedProject: { id: string; nonce: number } | null = null;
vi.mock("@/lib/store/projectStore", () => ({
  useProjectStore: (
    selector: (s: {
      projects: Array<{ id: string; name: string }>;
      lastDeletedProject: { id: string; nonce: number } | null;
    }) => unknown
  ) =>
    selector({
      projects: [
        { id: "proj-1", name: "Project One" },
        { id: "proj-2", name: "Project Two" },
      ],
      lastDeletedProject: mockLastDeletedProject,
    }),
}));

describe("useProjectNavigation (TC-LOAD-05, NP-04)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLastDeletedProject = null;
  });

  it("TC-LOAD-05: passes onBeforeActivate, activates once (normal & fallback !activatedEarly), and handles null response safely", async () => {
    const callOrder: string[] = [];
    const setSelectedProjectId = vi.fn();
    const setSelectedConversationIdAndUrl = vi.fn((id: string) => {
      callOrder.push(`url:${id}`);
    });
    const handleSelectConversation = vi.fn(async () => undefined);
    const closeMobileSidebar = vi.fn();
    const onBeforeConversationActivate = vi.fn((id: string) => {
      callOrder.push(`activate:${id}`);
      return true;
    });

    // (a) Normal path: createConversation invokes onBeforeActivate
    let activationResult: boolean | void = undefined;
    const createNormal = vi.fn(
      async (options: {
        title: string;
        projectId: string;
        model: string;
        onBeforeActivate?: (conversationId: string) => boolean | void;
      }): Promise<FrontendConversation | null> => {
        activationResult = options.onBeforeActivate?.("proj-conv-1");
        return {
          id: "proj-conv-1",
          title: options.title,
          projectId: options.projectId,
          model: options.model,
        };
      }
    );

    const { result } = renderHook(() =>
      useProjectNavigation({
        selectedProjectId: "proj-1",
        selectedConversationId: null,
        conversations: [],
        setSelectedProjectId,
        landingModel: "gemini-4-argon",
        createConversation: createNormal,
        setSelectedConversationIdAndUrl,
        handleSelectConversation,
        closeMobileSidebar,
        onBeforeConversationActivate,
      })
    );

    await act(async () => {
      await result.current.createProjectChat("proj-1");
    });

    expect(createNormal).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "",
        projectId: "proj-1",
        model: "gemini-4-argon",
        onBeforeActivate: expect.any(Function),
      })
    );
    expect(activationResult).toBe(true);
    expect(onBeforeConversationActivate).toHaveBeenCalledTimes(1);
    expect(onBeforeConversationActivate).toHaveBeenCalledWith("proj-conv-1");
    expect(callOrder).toEqual(["activate:proj-conv-1", "url:proj-conv-1"]);
    expect(setSelectedProjectId).toHaveBeenCalledWith(null);
    expect(closeMobileSidebar).not.toHaveBeenCalled();

    // (b) Sidebar variant + fallback (!activatedEarly)
    callOrder.length = 0;
    onBeforeConversationActivate.mockClear();
    setSelectedConversationIdAndUrl.mockClear();
    setSelectedProjectId.mockClear();

    const createFallback = vi.fn(
      async (): Promise<FrontendConversation | null> => ({
        id: "proj-conv-2",
        title: "",
        projectId: "proj-1",
      })
    );

    const { result: sidebarResult } = renderHook(() =>
      useProjectNavigation({
        selectedProjectId: "proj-1",
        selectedConversationId: null,
        conversations: [],
        setSelectedProjectId,
        landingModel: "gemini-4-argon",
        createConversation: createFallback,
        setSelectedConversationIdAndUrl,
        handleSelectConversation,
        closeMobileSidebar,
        onBeforeConversationActivate,
      })
    );

    await act(async () => {
      await sidebarResult.current.memoizedOnCreateProjectChat("proj-1");
    });

    expect(onBeforeConversationActivate).toHaveBeenCalledTimes(1);
    expect(callOrder).toEqual(["activate:proj-conv-2", "url:proj-conv-2"]);
    expect(setSelectedProjectId).toHaveBeenCalledWith(null);
    expect(closeMobileSidebar).toHaveBeenCalledTimes(1);

    // (c) Error / null path
    setSelectedConversationIdAndUrl.mockClear();
    setSelectedProjectId.mockClear();
    closeMobileSidebar.mockClear();
    const createNull = vi.fn(async () => null);

    const { result: nullResult } = renderHook(() =>
      useProjectNavigation({
        selectedProjectId: "proj-1",
        selectedConversationId: null,
        conversations: [],
        setSelectedProjectId,
        landingModel: "gemini-4-argon",
        createConversation: createNull,
        setSelectedConversationIdAndUrl,
        handleSelectConversation,
        closeMobileSidebar,
        onBeforeConversationActivate,
      })
    );

    await act(async () => {
      await nullResult.current.memoizedOnCreateProjectChat("proj-1");
    });

    expect(setSelectedConversationIdAndUrl).not.toHaveBeenCalled();
    expect(setSelectedProjectId).not.toHaveBeenCalled();
    expect(closeMobileSidebar).not.toHaveBeenCalled();
  });

  it("NP-04(a,b,e): rejects stale activation on openProjectChat, selectedProjectId change in same batch as self-promotion, and callback returning false", async () => {
    // (a) Stale via openProjectChat("conv-B") before onBeforeActivate
    let resolvePostA!: () => void;
    let activateReturnA: boolean | void = undefined;
    const onBeforeA = vi.fn(() => true);
    const setUrlA = vi.fn();
    const setProjectA = vi.fn();
    const closeSidebarA = vi.fn();
    const handleSelectA = vi.fn(async () => undefined);

    const createA = vi.fn(
      async (opts: {
        title: string;
        projectId: string;
        model: string;
        onBeforeActivate?: (id: string) => boolean | void;
      }): Promise<FrontendConversation | null> => {
        await new Promise<void>((r) => {
          resolvePostA = r;
        });
        activateReturnA = opts.onBeforeActivate?.("proj-stale-a");
        return { id: "proj-stale-a" };
      }
    );

    const { result: resA } = renderHook(() =>
      useProjectNavigation({
        selectedProjectId: "proj-1",
        selectedConversationId: null,
        conversations: [],
        setSelectedProjectId: setProjectA,
        landingModel: "gemini-4-argon",
        createConversation: createA,
        setSelectedConversationIdAndUrl: setUrlA,
        handleSelectConversation: handleSelectA,
        closeMobileSidebar: closeSidebarA,
        onBeforeConversationActivate: onBeforeA,
      })
    );

    let pendingA!: Promise<void>;
    await act(async () => {
      pendingA = resA.current.memoizedOnCreateProjectChat("proj-1");
      resA.current.openProjectChat("conv-B");
    });
    setProjectA.mockClear();

    await act(async () => {
      resolvePostA();
      await pendingA;
    });

    expect(activateReturnA).toBe(false);
    expect(onBeforeA).not.toHaveBeenCalled();
    expect(setUrlA).not.toHaveBeenCalled();
    expect(setProjectA).not.toHaveBeenCalled();
    expect(closeSidebarA).not.toHaveBeenCalled();

    // (b) selectedProjectId changes in the SAME render batch as self-promotion (selectedConversationId === pendingCreatedIdRef.current)
    let resolveMutateB!: () => void;
    const setUrlB = vi.fn();
    const setProjectB = vi.fn();
    const closeSidebarB = vi.fn();
    const onBeforeB = vi.fn(() => true);

    const createB = vi.fn(
      async (opts: {
        title: string;
        projectId: string;
        model: string;
        onBeforeActivate?: (id: string) => boolean | void;
      }): Promise<FrontendConversation | null> => {
        opts.onBeforeActivate?.("proj-conv-batch");
        await new Promise<void>((r) => {
          resolveMutateB = r;
        });
        return { id: "proj-conv-batch" };
      }
    );

    const { result: resB, rerender: rerenderB } = renderHook(
      ({ projId, convId }: { projId: string | null; convId: string | null }) =>
        useProjectNavigation({
          selectedProjectId: projId,
          selectedConversationId: convId,
          conversations: [],
          setSelectedProjectId: setProjectB,
          landingModel: "gemini-4-argon",
          createConversation: createB,
          setSelectedConversationIdAndUrl: setUrlB,
          handleSelectConversation: vi.fn(async () => undefined),
          closeMobileSidebar: closeSidebarB,
          onBeforeConversationActivate: onBeforeB,
        }),
      { initialProps: { projId: "proj-1" as string | null, convId: null as string | null } }
    );

    let pendingB!: Promise<void>;
    await act(async () => {
      pendingB = resB.current.memoizedOnCreateProjectChat("proj-1");
    });
    // Self-promotion + user switches project in the same render batch
    await act(async () => {
      rerenderB({ projId: "proj-2", convId: "proj-conv-batch" });
    });
    await act(async () => {
      resolveMutateB();
      await pendingB;
    });

    expect(setUrlB).not.toHaveBeenCalled();
    expect(setProjectB).not.toHaveBeenCalled();
    expect(closeSidebarB).not.toHaveBeenCalled();

    // (e) onBeforeConversationActivate returns false -> onBeforeActivate returns false & skips post-await side effects
    let activateReturnE: boolean | void = undefined;
    const setUrlE = vi.fn();
    const setProjectE = vi.fn();
    const closeSidebarE = vi.fn();
    const createE = vi.fn(
      async (opts: {
        title: string;
        projectId: string;
        model: string;
        onBeforeActivate?: (id: string) => boolean | void;
      }): Promise<FrontendConversation | null> => {
        activateReturnE = opts.onBeforeActivate?.("proj-rejected");
        return { id: "proj-rejected" };
      }
    );

    const { result: resE } = renderHook(() =>
      useProjectNavigation({
        selectedProjectId: "proj-1",
        selectedConversationId: null,
        conversations: [],
        setSelectedProjectId: setProjectE,
        landingModel: "gemini-4-argon",
        createConversation: createE,
        setSelectedConversationIdAndUrl: setUrlE,
        handleSelectConversation: vi.fn(async () => undefined),
        closeMobileSidebar: closeSidebarE,
        onBeforeConversationActivate: () => false,
      })
    );

    await act(async () => {
      await resE.current.memoizedOnCreateProjectChat("proj-1");
    });

    expect(activateReturnE).toBe(false);
    expect(setUrlE).not.toHaveBeenCalled();
    expect(setProjectE).not.toHaveBeenCalled();
    expect(closeSidebarE).not.toHaveBeenCalled();
  });

  it("NP-04(c,d): guards against same-tick double-click overwrite and mid-flight unmount", async () => {
    // (d) Same-tick double-click: call #1 resolves AFTER call #2 -> call #2 wins, call #1 is rejected
    const resolvers: Array<() => void> = [];
    const activateReturns: Array<boolean | void> = [];
    const setUrl = vi.fn();
    const setProject = vi.fn();
    const onBefore = vi.fn(() => true);
    let callIdx = 0;

    const createDouble = vi.fn(
      async (opts: {
        title: string;
        projectId: string;
        model: string;
        onBeforeActivate?: (id: string) => boolean | void;
      }): Promise<FrontendConversation | null> => {
        const myIdx = ++callIdx;
        const id = `proj-conv-${myIdx}`;
        await new Promise<void>((r) => {
          resolvers[myIdx - 1] = r;
        });
        activateReturns[myIdx - 1] = opts.onBeforeActivate?.(id);
        return { id };
      }
    );

    const { result } = renderHook(() =>
      useProjectNavigation({
        selectedProjectId: "proj-1",
        selectedConversationId: null,
        conversations: [],
        setSelectedProjectId: setProject,
        landingModel: "gemini-4-argon",
        createConversation: createDouble,
        setSelectedConversationIdAndUrl: setUrl,
        handleSelectConversation: vi.fn(async () => undefined),
        closeMobileSidebar: vi.fn(),
        onBeforeConversationActivate: onBefore,
      })
    );

    let p1!: Promise<void>;
    let p2!: Promise<void>;
    await act(async () => {
      p1 = result.current.createProjectChat("proj-1");
      p2 = result.current.createProjectChat("proj-1");
    });

    // Resolve call #2 first, then call #1
    await act(async () => {
      resolvers[1]();
      await p2;
    });
    await act(async () => {
      resolvers[0]();
      await p1;
    });

    expect(activateReturns[1]).toBe(true);
    expect(activateReturns[0]).toBe(false);
    expect(onBefore).toHaveBeenCalledTimes(1);
    expect(onBefore).toHaveBeenCalledWith("proj-conv-2");
    expect(setUrl).toHaveBeenCalledTimes(1);
    expect(setUrl).toHaveBeenCalledWith("proj-conv-2");
    expect(setProject).toHaveBeenCalledTimes(1);

    // (c) Unmount mid-flight
    let resolveUnmount!: () => void;
    let unmountReturn: boolean | void = undefined;
    const setUrlUnmount = vi.fn();
    const setProjectUnmount = vi.fn();
    const closeUnmount = vi.fn();
    const onBeforeUnmount = vi.fn(() => true);

    const createUnmount = vi.fn(
      async (opts: {
        title: string;
        projectId: string;
        model: string;
        onBeforeActivate?: (id: string) => boolean | void;
      }): Promise<FrontendConversation | null> => {
        await new Promise<void>((r) => {
          resolveUnmount = r;
        });
        unmountReturn = opts.onBeforeActivate?.("proj-unmount");
        return { id: "proj-unmount" };
      }
    );

    const { result: unmountRes, unmount } = renderHook(() =>
      useProjectNavigation({
        selectedProjectId: "proj-1",
        selectedConversationId: null,
        conversations: [],
        setSelectedProjectId: setProjectUnmount,
        landingModel: "gemini-4-argon",
        createConversation: createUnmount,
        setSelectedConversationIdAndUrl: setUrlUnmount,
        handleSelectConversation: vi.fn(async () => undefined),
        closeMobileSidebar: closeUnmount,
        onBeforeConversationActivate: onBeforeUnmount,
      })
    );

    let pUnmount!: Promise<void>;
    await act(async () => {
      pUnmount = unmountRes.current.memoizedOnCreateProjectChat("proj-1");
    });
    unmount();
    await act(async () => {
      resolveUnmount();
      await pUnmount;
    });

    expect(unmountReturn).toBe(false);
    expect(onBeforeUnmount).not.toHaveBeenCalled();
    expect(setUrlUnmount).not.toHaveBeenCalled();
    expect(setProjectUnmount).not.toHaveBeenCalled();
    expect(closeUnmount).not.toHaveBeenCalled();
  });

  it("D10-F06: closes project view and deselects active chat when lastDeletedProject matches", () => {
    const setSelectedProjectId = vi.fn();
    const handleSelectConversation = vi.fn(async () => undefined);

    const { rerender } = renderHook(
      ({ projectId, convId }: { projectId: string | null; convId: string | null }) =>
        useProjectNavigation({
          selectedProjectId: projectId,
          selectedConversationId: convId,
          conversations: [{ id: "c-in-p1", title: "Chat", projectId: "proj-1" }],
          setSelectedProjectId,
          landingModel: "gemini-4-argon",
          createConversation: vi.fn(async () => null),
          setSelectedConversationIdAndUrl: vi.fn(),
          handleSelectConversation,
          closeMobileSidebar: vi.fn(),
        }),
      { initialProps: { projectId: "proj-1" as string | null, convId: "c-in-p1" as string | null } }
    );

    mockLastDeletedProject = { id: "proj-1", nonce: 1 };
    rerender({ projectId: "proj-1", convId: "c-in-p1" });

    expect(setSelectedProjectId).toHaveBeenCalledWith(null);
    expect(handleSelectConversation).toHaveBeenCalledWith(null);
  });
});
