import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();

vi.mock("@/lib/store/toastStore", () => ({
  toast: {
    success: (...args: unknown[]) => mockToastSuccess(...args),
    error: (...args: unknown[]) => mockToastError(...args),
  },
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { useImageGenController } from "./useImageGenController";
import { logger } from "@/lib/utils/logger";

describe("useImageGenController (TC-IMG-07..TC-IMG-08, TC-LOAD-11, NP-05)", () => {
  const identityT = (key: string) => key;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("TC-IMG-07 & NP-1: handles 504 plain-text gateway timeout without JSON SyntaxError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response("An error occurred with your deployment", {
          status: 504,
          headers: { "Content-Type": "text/plain" },
        })
      )
    );

    const onSuccess = vi.fn();
    const { result } = renderHook(() =>
      useImageGenController({
        selectedConversationId: "conv-123",
        createConversation: vi.fn(),
        setSelectedConversationIdAndUrl: vi.fn(),
        currentModel: "gemini-3.1-flash",
        onSuccess,
        t: identityT,
      })
    );

    let ok: boolean | undefined = true;
    await act(async () => {
      ok = await result.current.handleImageGen("Draw a black dragon");
    });

    expect(ok).toBe(false);
    expect(mockToastError).toHaveBeenCalledWith("studioErrorTimeout");
    expect(mockToastError.mock.calls[0]?.[0]).not.toContain("Unexpected token");
    expect(result.current.lastGeneratedImage).toBeNull();
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it("TC-IMG-08: updates lastGeneratedImage, shows success toast, and calls onSuccess on 200 OK", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: { imageUrl: "https://cdn/1.png", message: { id: "m1" } },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
    );

    const onSuccess = vi.fn();
    const { result } = renderHook(() =>
      useImageGenController({
        selectedConversationId: "conv-123",
        createConversation: vi.fn(),
        setSelectedConversationIdAndUrl: vi.fn(),
        currentModel: "gemini-3.1-flash",
        onSuccess,
        t: identityT,
      })
    );

    let ok: boolean | undefined = false;
    await act(async () => {
      ok = await result.current.handleImageGen("Draw a sunrise");
    });

    expect(ok).toBe(true);
    expect(result.current.lastGeneratedImage).toEqual({
      url: "https://cdn/1.png",
      prompt: "Draw a sunrise",
    });
    expect(mockToastSuccess).toHaveBeenCalledWith("studioGenerateSuccess");
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(mockToastError).not.toHaveBeenCalled();
  });

  it("TC-LOAD-11: creates Landing conversation cleanly across onBeforeActivate self-promotion, fallback (!activatedEarly), and genuine null failure", async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            success: true,
            data: { imageUrl: "https://cdn/city.png", message: { id: "m-img" } },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    // (a) Normal path with onBeforeActivate -> self-promotion during await mutate()
    let resolveMutate!: () => void;
    let activateResult: boolean | void = undefined;
    const callOrder: string[] = [];
    const onBeforeConversationActivate = vi.fn((id: string) => {
      callOrder.push(`activate:${id}`);
      return true;
    });
    const setSelectedConversationIdAndUrl = vi.fn((id: string | null) => {
      callOrder.push(`url:${id}`);
    });
    const onSuccess = vi.fn();

    const createNormal = vi.fn(
      async (opts?: { onBeforeActivate?: (id: string) => boolean | void }) => {
        activateResult = opts?.onBeforeActivate?.("conv-img");
        await new Promise<void>((r) => {
          resolveMutate = r;
        });
        return { id: "conv-img" };
      }
    );

    const { result, rerender } = renderHook(
      ({ convId }: { convId: string | null }) =>
        useImageGenController({
          selectedConversationId: convId,
          createConversation: createNormal,
          setSelectedConversationIdAndUrl,
          currentModel: "gemini-4-argon",
          onSuccess,
          onBeforeConversationActivate,
          t: identityT,
        }),
      { initialProps: { convId: null as string | null } }
    );

    let pendingA!: Promise<boolean | undefined>;
    await act(async () => {
      pendingA = result.current.handleImageGen("Draw a city");
    });
    // Simulate self-promotion from setActiveId("conv-img") while await mutate() is pending
    await act(async () => {
      rerender({ convId: "conv-img" });
    });
    let okA: boolean | undefined;
    await act(async () => {
      resolveMutate();
      okA = await pendingA;
    });

    expect(okA).toBe(true);
    expect(activateResult).toBe(true);
    expect(onBeforeConversationActivate).toHaveBeenCalledTimes(1);
    expect(callOrder).toEqual(["activate:conv-img", "url:conv-img"]);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/generate-image",
      expect.objectContaining({
        method: "POST",
        body: expect.stringContaining('"conversationId":"conv-img"'),
      })
    );
    expect(result.current.lastGeneratedImage).toEqual({
      url: "https://cdn/city.png",
      prompt: "Draw a city",
    });
    expect(onSuccess).toHaveBeenCalledTimes(1);

    // (b) Fallback (!activatedEarly): mock createConversation does not invoke onBeforeActivate
    callOrder.length = 0;
    onBeforeConversationActivate.mockClear();
    setSelectedConversationIdAndUrl.mockClear();
    onSuccess.mockClear();
    fetchMock.mockClear();

    const createFallback = vi.fn(async () => ({ id: "conv-img-fb" }));
    const { result: fbResult } = renderHook(() =>
      useImageGenController({
        selectedConversationId: null,
        createConversation: createFallback,
        setSelectedConversationIdAndUrl,
        currentModel: "gemini-4-argon",
        onSuccess,
        onBeforeConversationActivate,
        t: identityT,
      })
    );

    let okB: boolean | undefined;
    await act(async () => {
      okB = await fbResult.current.handleImageGen("Draw a bridge");
    });

    expect(okB).toBe(true);
    expect(onBeforeConversationActivate).toHaveBeenCalledTimes(1);
    expect(callOrder).toEqual(["activate:conv-img-fb", "url:conv-img-fb"]);
    expect(onSuccess).toHaveBeenCalledTimes(1);

    // (c) Genuine null failure when not stale/unmounted -> reports error & does not call /api/generate-image
    fetchMock.mockClear();
    mockToastError.mockClear();
    vi.mocked(logger.error).mockClear();

    const { result: errResult } = renderHook(() =>
      useImageGenController({
        selectedConversationId: null,
        createConversation: vi.fn(async () => null),
        setSelectedConversationIdAndUrl: vi.fn(),
        currentModel: "gemini-4-argon",
        onBeforeConversationActivate,
        t: identityT,
      })
    );

    let okC: boolean | undefined;
    await act(async () => {
      okC = await errResult.current.handleImageGen("Draw clouds");
    });

    expect(okC).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(mockToastError).toHaveBeenCalledTimes(1);
    expect(errResult.current.lastGeneratedImage).toBeNull();
  });

  it("NP-05: exits quietly without URL hijack, /api/generate-image, or fake error toasts on stale navigation, callback rejection, or unmount", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    // (a) Stale rerender("conv-B") BEFORE onBeforeActivate fires (createConversation still returns { id: "conv-img" } like useConversationMutations)
    let resolvePostA!: () => void;
    let returnA: boolean | void = undefined;
    const onBeforeA = vi.fn(() => true);
    const setUrlA = vi.fn();
    const createA = vi.fn(async (opts?: { onBeforeActivate?: (id: string) => boolean | void }) => {
      await new Promise<void>((r) => {
        resolvePostA = r;
      });
      returnA = opts?.onBeforeActivate?.("conv-img");
      return { id: "conv-img" };
    });

    const { result: resA, rerender: rerenderA } = renderHook(
      ({ convId }: { convId: string | null }) =>
        useImageGenController({
          selectedConversationId: convId,
          createConversation: createA,
          setSelectedConversationIdAndUrl: setUrlA,
          currentModel: "gemini-4-argon",
          onBeforeConversationActivate: onBeforeA,
          t: identityT,
        }),
      { initialProps: { convId: null as string | null } }
    );

    let pendingA!: Promise<boolean | undefined>;
    await act(async () => {
      pendingA = resA.current.handleImageGen("Draw sunset");
      rerenderA({ convId: "conv-B" });
    });
    let okA: boolean | undefined;
    await act(async () => {
      resolvePostA();
      okA = await pendingA;
    });

    expect(returnA).toBe(false);
    expect(okA).toBe(false);
    expect(onBeforeA).not.toHaveBeenCalled();
    expect(setUrlA).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockToastError).not.toHaveBeenCalled();
    expect(logger.error).not.toHaveBeenCalled();
    expect(resA.current.lastGeneratedImage).toBeNull();

    // (b) Stale rerender("conv-B") AFTER self-promotion during await mutate()
    let resolveMutateB!: () => void;
    const setUrlB = vi.fn();
    const createB = vi.fn(async (opts?: { onBeforeActivate?: (id: string) => boolean | void }) => {
      opts?.onBeforeActivate?.("conv-img-b");
      await new Promise<void>((r) => {
        resolveMutateB = r;
      });
      return { id: "conv-img-b" };
    });

    const { result: resB, rerender: rerenderB } = renderHook(
      ({ convId }: { convId: string | null }) =>
        useImageGenController({
          selectedConversationId: convId,
          createConversation: createB,
          setSelectedConversationIdAndUrl: setUrlB,
          currentModel: "gemini-4-argon",
          onBeforeConversationActivate: () => true,
          t: identityT,
        }),
      { initialProps: { convId: null as string | null } }
    );

    let pendingB!: Promise<boolean | undefined>;
    await act(async () => {
      pendingB = resB.current.handleImageGen("Draw sunset");
    });
    await act(async () => {
      rerenderB({ convId: "conv-img-b" });
    });
    await act(async () => {
      rerenderB({ convId: "conv-B" });
    });
    let okB: boolean | undefined;
    await act(async () => {
      resolveMutateB();
      okB = await pendingB;
    });

    expect(okB).toBe(false);
    expect(setUrlB).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockToastError).not.toHaveBeenCalled();
    expect(logger.error).not.toHaveBeenCalled();
    expect(resB.current.lastGeneratedImage).toBeNull();

    // (c) onBeforeConversationActivate returns false
    let returnC: boolean | void = undefined;
    const setUrlC = vi.fn();
    const createC = vi.fn(async (opts?: { onBeforeActivate?: (id: string) => boolean | void }) => {
      returnC = opts?.onBeforeActivate?.("conv-img-c");
      return { id: "conv-img-c" };
    });

    const { result: resC } = renderHook(() =>
      useImageGenController({
        selectedConversationId: null,
        createConversation: createC,
        setSelectedConversationIdAndUrl: setUrlC,
        currentModel: "gemini-4-argon",
        onBeforeConversationActivate: () => false,
        t: identityT,
      })
    );

    let okC: boolean | undefined;
    await act(async () => {
      okC = await resC.current.handleImageGen("Draw sunset");
    });

    expect(returnC).toBe(false);
    expect(okC).toBe(false);
    expect(setUrlC).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockToastError).not.toHaveBeenCalled();
    expect(logger.error).not.toHaveBeenCalled();
    expect(resC.current.lastGeneratedImage).toBeNull();

    // (d) Unmount mid-flight
    let resolveUnmount!: () => void;
    let returnD: boolean | void = undefined;
    const onBeforeD = vi.fn(() => true);
    const setUrlD = vi.fn();
    const createD = vi.fn(async (opts?: { onBeforeActivate?: (id: string) => boolean | void }) => {
      await new Promise<void>((r) => {
        resolveUnmount = r;
      });
      returnD = opts?.onBeforeActivate?.("conv-img-d");
      return { id: "conv-img-d" };
    });

    const { result: resD, unmount: unmountD } = renderHook(() =>
      useImageGenController({
        selectedConversationId: null,
        createConversation: createD,
        setSelectedConversationIdAndUrl: setUrlD,
        currentModel: "gemini-4-argon",
        onBeforeConversationActivate: onBeforeD,
        t: identityT,
      })
    );

    let pendingD!: Promise<boolean | undefined>;
    await act(async () => {
      pendingD = resD.current.handleImageGen("Draw sunset");
    });
    unmountD();
    let okD: boolean | undefined;
    await act(async () => {
      resolveUnmount();
      okD = await pendingD;
    });

    expect(returnD).toBe(false);
    expect(okD).toBe(false);
    expect(onBeforeD).not.toHaveBeenCalled();
    expect(setUrlD).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockToastError).not.toHaveBeenCalled();
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("TC-A1-09 & NP-06: switching selectedConversationId mid-generation clears lastGeneratedImage and suppresses late response/catch", async () => {
    let resolveFetch!: (val: Response) => void;
    const fetchMock = vi.fn().mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        })
    );
    vi.stubGlobal("fetch", fetchMock);

    const onSuccess = vi.fn();
    const { result, rerender } = renderHook(
      ({ convId }: { convId: string | null }) =>
        useImageGenController({
          selectedConversationId: convId,
          createConversation: vi.fn(),
          setSelectedConversationIdAndUrl: vi.fn(),
          currentModel: "gemini-4-argon",
          onSuccess,
          t: identityT,
        }),
      { initialProps: { convId: "conv-a" } }
    );

    // Seed an existing lastGeneratedImage on conv-a
    act(() => {
      result.current.setLastGeneratedImage({ url: "/old.png", prompt: "old" });
    });

    let pending!: Promise<boolean | undefined>;
    await act(async () => {
      pending = result.current.handleImageGen("Draw dragon");
    });

    // Switch conversation mid-flight -> epoch increments & lastGeneratedImage clears
    rerender({ convId: "conv-b" });
    expect(result.current.lastGeneratedImage).toBeNull();

    // Late success response from conv-a arrives -> must be ignored cleanly
    await act(async () => {
      resolveFetch(
        new Response(JSON.stringify({ success: true, data: { imageUrl: "/stale-conv-a.png" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
      const ok = await pending;
      expect(ok).toBe(false);
    });

    expect(result.current.lastGeneratedImage).toBeNull();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(mockToastError).not.toHaveBeenCalled();

    // Second test: late rejection after switch must not show error toast
    let rejectFetch!: (err: Error) => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<Response>((_res, reject) => {
          rejectFetch = reject;
        })
    );
    let pendingErr!: Promise<boolean | undefined>;
    await act(async () => {
      pendingErr = result.current.handleImageGen("Draw phoenix");
    });
    rerender({ convId: "conv-c" });
    await act(async () => {
      rejectFetch(new Error("Network fail after switch"));
      const ok = await pendingErr;
      expect(ok).toBe(false);
    });
    expect(mockToastError).not.toHaveBeenCalled();
  });

  it("TC-OU-IMG-07: preserves originalOptions.model on regenerate/edit for pro and coerces cleanly when downgraded", async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            success: true,
            data: { imageUrl: "https://cdn/ou.png", message: { id: "m-ou" } },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const { result, rerender } = renderHook(
      ({ userRank }: { userRank: "basic" | "pro" | "admin" }) =>
        useImageGenController({
          selectedConversationId: "conv-ou",
          createConversation: vi.fn(),
          setSelectedConversationIdAndUrl: vi.fn(),
          currentModel: "gemini-3.5-flash-lite",
          isAuthed: false,
          userRank,
          t: identityT,
        }),
      { initialProps: { userRank: "pro" } }
    );

    const ouMessage = {
      id: "m1",
      role: "assistant",
      content: "Generated",
      meta: {
        type: "image_gen",
        prompt: "Neon portrait",
        imageUrl: "https://cdn/ou.png",
        originalOptions: { model: "chroma" },
      },
    };

    await act(async () => {
      await result.current.handleImageRegenerate(ouMessage);
    });
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)).options.model).toBe("chroma");

    act(() => {
      result.current.handleImageEdit(ouMessage);
    });
    await act(async () => {
      await result.current.confirmImageEdit("Neon portrait updated");
    });
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body)).options.model).toBe("chroma");

    // Downgraded user -> coerces chroma to gemini-nano-banana-2.1
    rerender({ userRank: "basic" });
    await act(async () => {
      await result.current.handleImageRegenerate(ouMessage);
    });
    expect(JSON.parse(String(fetchMock.mock.calls[2]?.[1]?.body)).options.model).toBe(
      "gemini-nano-banana-2.1"
    );

    // Retired legacy lustify-v8 message upgrades to qwen-image-3-uncensored for pro
    const legacyLustifyMessage = {
      id: "m-legacy",
      role: "assistant",
      content: "Generated",
      meta: {
        type: "image_gen",
        prompt: "Editorial portrait",
        imageUrl: "https://cdn/legacy.png",
        originalOptions: { model: "lustify-v8" },
      },
    };
    rerender({ userRank: "pro" });
    await act(async () => {
      await result.current.handleImageRegenerate(legacyLustifyMessage);
    });
    expect(JSON.parse(String(fetchMock.mock.calls[3]?.[1]?.body)).options.model).toBe(
      "qwen-image-3-uncensored"
    );
    act(() => {
      result.current.handleImageEdit(legacyLustifyMessage);
    });
    await act(async () => {
      await result.current.confirmImageEdit("Editorial portrait updated");
    });
    expect(JSON.parse(String(fetchMock.mock.calls[4]?.[1]?.body)).options.model).toBe(
      "qwen-image-3-uncensored"
    );

    // Retired legacy lustify-v8 falls back to gemini-nano-banana-2.1 for basic user
    rerender({ userRank: "basic" });
    await act(async () => {
      await result.current.handleImageRegenerate(legacyLustifyMessage);
    });
    expect(JSON.parse(String(fetchMock.mock.calls[5]?.[1]?.body)).options.model).toBe(
      "gemini-nano-banana-2.1"
    );
    act(() => {
      result.current.handleImageEdit(legacyLustifyMessage);
    });
    await act(async () => {
      await result.current.confirmImageEdit("Editorial portrait basic");
    });
    expect(JSON.parse(String(fetchMock.mock.calls[6]?.[1]?.body)).options.model).toBe(
      "gemini-nano-banana-2.1"
    );
  });
});
