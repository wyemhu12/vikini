// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useCompareChatController } from "./useCompareChatController";
import type { TranslationKey } from "@/lib/utils/translations";

const mockRunStream = vi.fn();
vi.mock("./useCompareCandidateStream", () => ({
  runCompareCandidateStream: (params: unknown) => mockRunStream(params),
}));

vi.mock("@/lib/store/toastStore", () => ({
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() },
}));

const t = (key: TranslationKey) => String(key);

function setupFetch(opts?: { limit?: number; used?: number; winnerFail?: boolean }) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.includes("/api/features/limits")) {
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            currentUser: { rank: "pro", dailyMessagesUsed: opts?.used ?? 0 },
            ranks: [{ rank: "pro", dailyMessageLimit: opts?.limit ?? 100 }],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/api/messages")) {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        role: string;
        content: string;
        clientMessageId: string;
      };
      if (body.role === "assistant" && opts?.winnerFail) {
        return new Response(JSON.stringify({ success: false, error: { message: "DB error" } }), {
          status: 500,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            message: {
              id: `msg-${body.role}`,
              role: body.role,
              content: body.content,
              meta: { clientMessageId: body.clientMessageId },
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response("{}", { status: 404 });
  });
}

describe("useCompareChatController", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockRunStream.mockReset();
    localStorage.clear();
  });

  it("blocks sendCompare when remaining daily quota < 2 without creating a conversation", async () => {
    setupFetch({ limit: 10, used: 9 });
    const createConversation = vi.fn(async () => ({ id: "new-conv" }));
    const { result } = renderHook(() =>
      useCompareChatController({
        currentModel: "gemini-3.5-flash-lite",
        allowedModelIds: ["gemini-3.5-flash-lite", "gemini-4-hydrogen"],
        selectedConversationId: null,
        setMessages: vi.fn(),
        createConversation,
        markConversationCreated: vi.fn(),
        setSelectedConversationIdAndUrl: vi.fn(),
        t,
      })
    );

    act(() => result.current.toggleCompareMode());
    let ok = true;
    await act(async () => {
      ok = await result.current.sendCompare("Hello");
    });

    expect(ok).toBe(false);
    expect(createConversation).not.toHaveBeenCalled();
    expect(mockRunStream).not.toHaveBeenCalled();
  });

  it("creates conversation on New Chat, runs dual streams, isolates B error, and commits winner A", async () => {
    setupFetch({ limit: -1, used: 500 });
    const setMessages = vi.fn();
    const createConversation = vi.fn(async () => ({ id: "11111111-1111-4111-8111-111111111111" }));
    const refreshConversations = vi.fn();

    mockRunStream.mockImplementation(
      async (params: {
        modelOverride: string;
        callbacks: {
          onToken: (s: string) => void;
          onComplete: (ms: number) => void;
          onError: (e: { message: string }) => void;
        };
      }) => {
        if (params.modelOverride === "gemini-3.5-flash-lite") {
          params.callbacks.onToken("Winner text A");
          params.callbacks.onComplete(500);
        } else {
          params.callbacks.onError({ message: "Upstream 429" });
        }
      }
    );

    const { result } = renderHook(() =>
      useCompareChatController({
        currentModel: "gemini-3.5-flash-lite",
        allowedModelIds: ["gemini-3.5-flash-lite", "gemini-4-hydrogen"],
        selectedConversationId: null,
        setMessages,
        createConversation,
        markConversationCreated: vi.fn(),
        setSelectedConversationIdAndUrl: vi.fn(),
        refreshConversations,
        t,
      })
    );

    act(() => result.current.toggleCompareMode());
    let ok = false;
    await act(async () => {
      ok = await result.current.sendCompare("Compare models");
    });
    expect(ok).toBe(true);
    expect(createConversation).toHaveBeenCalledTimes(1);
    expect(mockRunStream).toHaveBeenCalledTimes(2);
    expect(result.current.compareTurn?.candidates.a.content).toBe("Winner text A");
    expect(result.current.compareTurn?.candidates.b.status).toBe("error");

    await act(async () => {
      await result.current.chooseWinner("a");
    });
    expect(result.current.compareTurn).toBeNull();
    expect(refreshConversations).toHaveBeenCalledTimes(1);
  });

  it("preserves compareTurn for retry when committing winner fails", async () => {
    setupFetch({ limit: 100, used: 0, winnerFail: true });
    mockRunStream.mockImplementation(
      async (params: {
        callbacks: { onToken: (s: string) => void; onComplete: (ms: number) => void };
      }) => {
        params.callbacks.onToken("Draft reply");
        params.callbacks.onComplete(300);
      }
    );

    const { result } = renderHook(() =>
      useCompareChatController({
        currentModel: "gemini-3.5-flash-lite",
        allowedModelIds: ["gemini-3.5-flash-lite", "gemini-4-hydrogen"],
        selectedConversationId: "11111111-1111-4111-8111-111111111111",
        setMessages: vi.fn(),
        createConversation: vi.fn(async () => null),
        markConversationCreated: vi.fn(),
        setSelectedConversationIdAndUrl: vi.fn(),
        t,
      })
    );

    act(() => result.current.toggleCompareMode());
    await act(async () => {
      await result.current.sendCompare("Test retry");
    });
    await act(async () => {
      await result.current.chooseWinner("a");
    });
    expect(result.current.compareTurn).not.toBeNull();
    expect(result.current.compareTurn?.committingSide).toBeNull();
  });

  it("auto-swaps Model B when Model A changes to collide", () => {
    const { result, rerender } = renderHook(
      ({ modelA }) =>
        useCompareChatController({
          currentModel: modelA,
          allowedModelIds: ["gemini-3.5-flash-lite", "gemini-4-hydrogen"],
          selectedConversationId: "11111111-1111-4111-8111-111111111111",
          setMessages: vi.fn(),
          createConversation: vi.fn(async () => null),
          markConversationCreated: vi.fn(),
          setSelectedConversationIdAndUrl: vi.fn(),
          t,
        }),
      { initialProps: { modelA: "gemini-3.5-flash-lite" } }
    );

    act(() => result.current.toggleCompareMode());
    expect(result.current.compareModelB).toBe("gemini-4-hydrogen");

    rerender({ modelA: "gemini-4-hydrogen" });
    expect(result.current.compareModelB).toBe("gemini-3.5-flash-lite");
  });
});
