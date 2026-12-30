import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { useChatStreamController } from "./useChatStreamController";
import { useChatStreamStore } from "@/lib/features/chat/chatStreamStore";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";

// Mock fetch globally
const mockFetch = vi.fn();
global.fetch = mockFetch;

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@/lib/store/toastStore", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
}));

describe("useChatStreamController", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useChatStreamStore.getState().resetStreamingState(null, null);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("initializes with default empty state", () => {
    const { result } = renderHook(() =>
      useChatStreamController({
        isAuthed: true,
        selectedConversationId: "conv-1",
      })
    );

    expect(result.current.messages).toEqual([]);
    expect(result.current.isStreaming).toBe(false);
    expect(useChatStreamStore.getState().streamingAssistant).toBeNull();
  });

  it("cancelStream(true) creates partial message with temp- id and triggers POST /api/messages", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          message: {
            id: "real-saved-id",
            role: "assistant",
            content: "Partial response...",
            meta: { isPartial: true, aborted: true },
          },
          alreadyComplete: false,
        },
      }),
    });

    const { result } = renderHook(() =>
      useChatStreamController({
        isAuthed: true,
        selectedConversationId: "conv-1",
      })
    );

    // Simulate sending message to start stream
    let streamBody = "";
    mockFetch.mockImplementationOnce((url, options) => {
      streamBody = options?.body as string;
      return Promise.resolve({
        ok: true,
        body: {
          getReader: () => {
            let done = false;
            return {
              read: () => {
                if (!done) {
                  done = true;
                  const encoder = new TextEncoder();
                  return Promise.resolve({
                    done: false,
                    value: encoder.encode('event: token\ndata: {"t":"Partial response..."}\n\n'),
                  });
                }
                return new Promise(() => {}); // hold open
              },
            };
          },
        },
      });
    });

    await act(async () => {
      result.current.handleSend("Hello");
    });

    // Verify stream was initiated with clientMessageId
    expect(streamBody).toContain("clientMessageId");

    // Cancel stream with commitPartial = true (equivalent to handleStop)
    await act(async () => {
      result.current.handleStop();
    });

    // Check that partial message is stored in local messages
    const msgs = result.current.messages;
    const partialMsg = msgs.find((m) => m.role === "assistant");
    expect(partialMsg).toBeDefined();
    expect(partialMsg?.content).toBe("Partial response...");
    expect((partialMsg?.meta as Record<string, unknown>)?.isPartial).toBe(true);
    expect((partialMsg?.meta as Record<string, unknown>)?.aborted).toBe(true);

    // Verify POST /api/messages was called to sync the partial message
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/messages",
      expect.objectContaining({
        method: "POST",
        body: expect.stringContaining("Partial response..."),
      })
    );
  });

  it("cancelStream(false) cancels stream without committing partial message", async () => {
    const { result } = renderHook(() =>
      useChatStreamController({
        isAuthed: true,
        selectedConversationId: "conv-1",
      })
    );

    mockFetch.mockImplementationOnce(() =>
      Promise.resolve({
        ok: true,
        body: {
          getReader: () => ({
            read: () => new Promise(() => {}), // hold open
          }),
        },
      })
    );

    await act(async () => {
      result.current.handleSend("Hello");
    });

    // Reset chat UI calls cancelStream(false)
    await act(async () => {
      result.current.resetChatUI();
    });

    expect(result.current.messages).toEqual([]);
    expect(result.current.isStreaming).toBe(false);
  });

  it("flushes typewriter buffer and finalizes assistant message on complete stream (done/flush)", async () => {
    const { result } = renderHook(() =>
      useChatStreamController({
        isAuthed: true,
        selectedConversationId: "conv-1",
      })
    );

    const encoder = new TextEncoder();
    let step = 0;
    mockFetch.mockImplementation((url: string) => {
      if (typeof url === "string" && url.includes("/api/chat")) {
        return Promise.resolve({
          ok: true,
          body: {
            getReader: () => ({
              read: () => {
                if (step === 0) {
                  step++;
                  return Promise.resolve({
                    done: false,
                    value: encoder.encode('event: token\ndata: {"t":"Complete answer"}\n\n'),
                  });
                }
                return Promise.resolve({ done: true, value: undefined });
              },
              cancel: () => Promise.resolve(),
            }),
          },
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({ success: true, data: { messages: [] } }),
      });
    });

    await act(async () => {
      await result.current.handleSend("Test prompt");
    });

    await waitFor(() => {
      const msgs = result.current.messages;
      const assistantMsg = msgs.find((m) => m.role === "assistant");
      expect(assistantMsg).toBeDefined();
      expect(assistantMsg?.content).toBe("Complete answer");
      expect(result.current.isStreaming).toBe(false);
    });
  });

  it("handles typewriter token streaming and buffers chunks smoothly", async () => {
    const { result } = renderHook(() =>
      useChatStreamController({
        isAuthed: true,
        selectedConversationId: "conv-1",
      })
    );

    const encoder = new TextEncoder();
    let emitted = false;

    mockFetch.mockImplementation((url: string) => {
      if (typeof url === "string" && url.includes("/api/chat")) {
        return Promise.resolve({
          ok: true,
          body: {
            getReader: () => ({
              read: () => {
                if (!emitted) {
                  emitted = true;
                  return Promise.resolve({
                    done: false,
                    value: encoder.encode('event: token\ndata: {"t":"Smooth typing"}\n\n'),
                  });
                }
                return new Promise(() => {}); // hold until cancel
              },
              cancel: () => Promise.resolve(),
            }),
          },
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({ success: true, data: { messages: [] } }),
      });
    });

    await act(async () => {
      result.current.handleSend("Start stream");
    });

    expect(result.current.isStreaming).toBe(true);

    // Clean up active stream to prevent leaks
    await act(async () => {
      result.current.resetChatUI();
    });
  });

  it("handles backend error event and populates streamError state (error rollback)", async () => {
    const onStreamError = vi.fn();
    const { result } = renderHook(() =>
      useChatStreamController({
        isAuthed: true,
        selectedConversationId: "conv-1",
        onStreamError,
      })
    );

    const encoder = new TextEncoder();
    mockFetch.mockImplementation((url: string) => {
      if (typeof url === "string" && url.includes("/api/chat")) {
        let sent = false;
        return Promise.resolve({
          ok: true,
          body: {
            getReader: () => ({
              read: () => {
                if (!sent) {
                  sent = true;
                  return Promise.resolve({
                    done: false,
                    value: encoder.encode(
                      'event: error\ndata: {"error":"Rate limit exceeded","code":"RATE_LIMIT"}\n\n'
                    ),
                  });
                }
                return Promise.resolve({ done: true, value: undefined });
              },
              cancel: () => Promise.resolve(),
            }),
          },
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({ success: true, data: { messages: [] } }),
      });
    });

    await act(async () => {
      await result.current.handleSend("Trigger error");
    });

    await waitFor(() => {
      expect(onStreamError).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "Rate limit exceeded",
          code: "RATE_LIMIT",
        })
      );
    });
  });

  it("balances think tags when aborting partial message (abort partial persistence)", async () => {
    const { result } = renderHook(() =>
      useChatStreamController({
        isAuthed: true,
        selectedConversationId: "conv-1",
      })
    );

    const encoder = new TextEncoder();
    let sent = false;
    mockFetch.mockImplementation((url: string) => {
      if (typeof url === "string" && url.includes("/api/chat")) {
        return Promise.resolve({
          ok: true,
          body: {
            getReader: () => ({
              read: () => {
                if (!sent) {
                  sent = true;
                  return Promise.resolve({
                    done: false,
                    value: encoder.encode(
                      'event: token\ndata: {"t":"<think>Internal thought"}\n\n'
                    ),
                  });
                }
                return new Promise(() => {}); // hold until stop
              },
              cancel: () => Promise.resolve(),
            }),
          },
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({ success: true, data: { message: { id: "p-1" } } }),
      });
    });

    await act(async () => {
      result.current.handleSend("Think test");
    });

    await act(async () => {
      result.current.handleStop();
    });

    const msgs = result.current.messages;
    const assistantMsg = msgs.find((m) => m.role === "assistant");
    expect(assistantMsg).toBeDefined();
    // Think tags should be balanced automatically
    expect(assistantMsg?.content).toContain("</think>");
  });

  it("handles thinking event and ragSources meta event during stream", async () => {
    const { result } = renderHook(() =>
      useChatStreamController({
        isAuthed: true,
        selectedConversationId: "conv-1",
      })
    );

    const encoder = new TextEncoder();
    mockFetch.mockImplementation((url: string) => {
      if (typeof url === "string" && url.includes("/api/chat")) {
        const streamData = [
          'event: meta\ndata: {"type":"ragSources","sources":[{"filename":"doc1.pdf","similarity":0.85}]}\n\n',
          'event: thinking\ndata: {"thinking":"Suy nghĩ bước 1..."}\n\n',
          'event: token\ndata: {"t":"Xin chào"}\n\n',
        ];
        let idx = 0;
        return Promise.resolve({
          ok: true,
          body: {
            getReader: () => ({
              read: () => {
                if (idx < streamData.length) {
                  const chunk = streamData[idx++];
                  return Promise.resolve({
                    done: false,
                    value: encoder.encode(chunk),
                  });
                }
                return Promise.resolve({ done: true, value: undefined });
              },
              cancel: () => Promise.resolve(),
            }),
          },
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({ success: true, data: { message: { id: "p-2" } } }),
      });
    });

    await act(async () => {
      await result.current.handleSend("Test thinking stream");
    });

    await waitFor(() => {
      const msgs = result.current.messages;
      const assistantMsg = msgs.find((m) => m.role === "assistant");
      expect(assistantMsg).toBeDefined();
      expect(assistantMsg?.content).toContain("Xin chào");
      const meta = assistantMsg?.meta as Record<string, unknown> | undefined;
      expect(meta?.reasoning).toBe("Suy nghĩ bước 1...");
      expect(meta?.ragSources).toEqual([{ filename: "doc1.pdf", similarity: 0.85 }]);
    });
  });

  it("TC-W4-05: fires toast.error when loading conversation history fails", async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ error: "DB unavailable" }),
    });

    const { result } = renderHook(() =>
      useChatStreamController({
        isAuthed: true,
        selectedConversationId: null,
      })
    );

    await act(async () => {
      await result.current.handleSelectConversation("conv-err");
    });

    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(result.current.messages).toEqual([]);
  });

  it("CT-6C-01 (#10): aborts active fetch and skips partial persistence/finalize when unmounted mid-stream", async () => {
    let capturedSignal: AbortSignal | undefined;
    const encoder = new TextEncoder();
    let chunkSent = false;

    mockFetch.mockImplementation((url: string, init?: RequestInit) => {
      if (typeof url === "string" && url.includes("/api/chat-stream")) {
        capturedSignal = init?.signal ?? undefined;
        return Promise.resolve({
          ok: true,
          body: {
            getReader: () => ({
              read: () => {
                if (!chunkSent) {
                  chunkSent = true;
                  return Promise.resolve({
                    done: false,
                    value: encoder.encode('event: token\ndata: {"t":"Partial chunk"}\n\n'),
                  });
                }
                // Resolve cleanly right after unmount to also exercise the 30ms post-stream guard
                return new Promise<{ done: boolean; value?: Uint8Array }>((resolve) => {
                  capturedSignal?.addEventListener("abort", () =>
                    resolve({ done: true, value: undefined })
                  );
                });
              },
              cancel: () => Promise.resolve(),
            }),
          },
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({ success: true, data: {} }),
      });
    });

    const { result, unmount } = renderHook(() =>
      useChatStreamController({
        isAuthed: true,
        selectedConversationId: "conv-unmount",
      })
    );

    await act(async () => {
      result.current.handleSend("Hello before unmount");
    });

    await waitFor(() => {
      expect(capturedSignal).toBeDefined();
    });
    expect(capturedSignal?.aborted).toBe(false);

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    unmount();

    expect(capturedSignal?.aborted).toBe(true);
    // Flush post-abort reader microtasks so the 30ms post-stream timer is registered,
    // then advance past it; isUnmountedRef must block POST /api/messages.
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(60);
    vi.useRealTimers();

    const postMessageCalls = mockFetch.mock.calls.filter(
      ([url, init]) =>
        typeof url === "string" && url.includes("/api/messages") && init?.method === "POST"
    );
    expect(postMessageCalls).toHaveLength(0);
  });

  it("TC-W2B-01: avoids double-fetch on conversation selection and aborts stale slow loads without clobbering newer conversation or showing false error toasts", async () => {
    let resolveConvA!: (val: unknown) => void;
    let signalA: AbortSignal | undefined;

    mockFetch.mockImplementation((url: string, init?: RequestInit) => {
      if (url.includes("conv-A")) {
        signalA = init?.signal ?? undefined;
        return new Promise((resolve) => {
          resolveConvA = resolve;
        });
      }
      if (url.includes("conv-B")) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            data: {
              messages: [
                { id: "c1", role: "user", content: "Ctx", meta: { isContextOnly: true } },
                { id: "b1", role: "user", content: "Message from B" },
              ],
            },
          }),
        });
      }
      return Promise.resolve({ ok: true, json: async () => ({ data: { messages: [] } }) });
    });

    let selectedId: string | null = null;
    const { result, rerender } = renderHook(
      ({ id }) =>
        useChatStreamController({
          isAuthed: true,
          selectedConversationId: id,
          setSelectedConversationId: (next) => {
            selectedId = next;
          },
        }),
      { initialProps: { id: null as string | null } }
    );

    // Start slow load for Conv A, then immediately switch to Conv B
    let loadAPromise!: Promise<void>;
    await act(async () => {
      loadAPromise = result.current.handleSelectConversation("conv-A");
      rerender({ id: selectedId });
    });

    await act(async () => {
      await result.current.handleSelectConversation("conv-B");
      rerender({ id: selectedId });
    });

    // Request A must have been aborted
    expect(signalA?.aborted).toBe(true);

    // Late resolution of A must NOT overwrite B's messages
    await act(async () => {
      resolveConvA({
        ok: true,
        json: async () => ({
          data: { messages: [{ id: "a1", role: "user", content: "Stale A" }] },
        }),
      });
      await loadAPromise;
    });

    expect(result.current.renderedMessages).toHaveLength(1);
    expect(result.current.renderedMessages[0].content).toBe("Message from B");
    expect(result.current.contextMessagesCount).toBe(1);
    expect(toast.error).not.toHaveBeenCalled();

    // Selecting Conv B must have fetched conv-B exactly ONCE (no double-fetch from auto-load effect)
    const convBFetches = mockFetch.mock.calls.filter(
      ([url]) => typeof url === "string" && url.includes("conv-B")
    );
    expect(convBFetches).toHaveLength(1);
  });

  it("TC-W2B-02 / NP-4: protects overlapping streams in finally, preserves input when createConversation fails/returns null, and prevents New Chat hijack on switch", async () => {
    // (a) Overlapping streams: stream 1 finally must NOT reset stream 2's isStreaming
    let rejectStream1!: (err: unknown) => void;
    let stream2ReadCount = 0;
    let callIdx = 0;

    mockFetch.mockImplementation((url: string) => {
      if (url.includes("/api/chat-stream")) {
        callIdx += 1;
        if (callIdx === 1) {
          return new Promise((_resolve, reject) => {
            rejectStream1 = reject;
          });
        }
        return Promise.resolve({
          ok: true,
          body: {
            getReader: () => ({
              read: () => {
                stream2ReadCount += 1;
                if (stream2ReadCount === 1) {
                  return Promise.resolve({
                    done: false,
                    value: new TextEncoder().encode('event: token\ndata: {"t":"Stream 2"}\n\n'),
                  });
                }
                return new Promise(() => {});
              },
            }),
          },
        });
      }
      return Promise.resolve({ ok: true, json: async () => ({ data: { messages: [] } }) });
    });

    const { result } = renderHook(() =>
      useChatStreamController({
        isAuthed: true,
        selectedConversationId: "conv-1",
      })
    );

    await act(async () => {
      result.current.handleSend("Prompt 1");
    });
    await act(async () => {
      result.current.handleSend("Prompt 2");
    });
    await act(async () => {
      rejectStream1(new DOMException("Aborted", "AbortError"));
      await Promise.resolve();
    });
    expect(result.current.isStreaming).toBe(true);
    await act(async () => {
      result.current.resetChatUI();
    });

    // (b) New Chat: createConversation returns null -> keeps input intact and resets isStreaming=false
    const createNullMock = vi.fn().mockResolvedValue(null);
    const { result: nullResult } = renderHook(() =>
      useChatStreamController({
        isAuthed: true,
        selectedConversationId: null,
        createConversation: createNullMock,
      })
    );

    await act(async () => {
      nullResult.current.setInput("Keep my draft");
    });
    await act(async () => {
      await nullResult.current.handleSend("Keep my draft");
    });
    expect(nullResult.current.isStreaming).toBe(false);
    expect(nullResult.current.input).toBe("Keep my draft");
    expect(nullResult.current.messages).toHaveLength(0);

    // (c) New Chat: user switches to Conv A while createConversation() is pending -> late conv-new must NOT hijack
    let resolveNewConv!: (val: { id: string } | null) => void;
    const setSelectedMock = vi.fn();
    mockFetch.mockReset();
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ data: { messages: [{ id: "a1", role: "user", content: "Conv A" }] } }),
    });

    const { result: hijackResult } = renderHook(() =>
      useChatStreamController({
        isAuthed: true,
        selectedConversationId: null,
        setSelectedConversationId: setSelectedMock,
        createConversation: () =>
          new Promise((resolve) => {
            resolveNewConv = resolve;
          }),
      })
    );

    await act(async () => {
      hijackResult.current.setInput("New chat draft");
    });
    await act(async () => {
      hijackResult.current.handleSend("New chat draft");
    });
    await act(async () => {
      await hijackResult.current.handleSelectConversation("conv-A");
    });
    await act(async () => {
      resolveNewConv({ id: "conv-new" });
      await Promise.resolve();
    });

    expect(setSelectedMock).not.toHaveBeenCalledWith("conv-new");
    const streamCalls = mockFetch.mock.calls.filter(
      ([url]) => typeof url === "string" && url.includes("/api/chat-stream")
    );
    expect(streamCalls).toHaveLength(0);
  });

  it("TC-W2B-03, TC-W2B-04 & TC-W2B-05: surfaces network error before first token, serializes cancelStream(true), flushes CRLF/UTF-8 trailing SSE frame, and forwards finalTitle", async () => {
    // 1. Network error before first token -> sets streamError(NETWORK_ERROR) + onStreamError + toast.error
    const onStreamError = vi.fn();
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("/api/chat-stream")) {
        return Promise.reject(new TypeError("Failed to fetch"));
      }
      return Promise.resolve({ ok: true, json: async () => ({ data: { messages: [] } }) });
    });
    const { result: netErrResult } = renderHook(() =>
      useChatStreamController({
        isAuthed: true,
        selectedConversationId: "conv-net",
        onStreamError,
      })
    );

    await act(async () => {
      await netErrResult.current.handleSend("Hello network");
    });
    expect(netErrResult.current.streamError).toMatchObject({ code: "NETWORK_ERROR" });
    expect(onStreamError).toHaveBeenCalledWith(expect.objectContaining({ code: "NETWORK_ERROR" }));
    expect(toast.error).toHaveBeenCalled();

    // 2. cancelStream(true) serializes POST /api/messages BEFORE GET /api/conversations
    const callOrder: string[] = [];
    let resolveSync!: (val: unknown) => void;
    mockFetch.mockImplementation((url: string, init?: RequestInit) => {
      if (url.includes("/api/chat-stream")) {
        let emitted = false;
        return Promise.resolve({
          ok: true,
          body: {
            getReader: () => ({
              read: () => {
                if (!emitted) {
                  emitted = true;
                  return Promise.resolve({
                    done: false,
                    value: new TextEncoder().encode('event: token\ndata: {"t":"Stop me"}\n\n'),
                  });
                }
                return new Promise(() => {});
              },
            }),
          },
        });
      }
      if (url.includes("/api/messages") && init?.method === "POST") {
        callOrder.push("POST /api/messages:start");
        return new Promise((resolve) => {
          resolveSync = resolve;
        });
      }
      if (url.includes("/api/conversations?id=")) {
        callOrder.push("GET /api/conversations");
        return Promise.resolve({ ok: true, json: async () => ({ data: { messages: [] } }) });
      }
      return Promise.resolve({ ok: true, json: async () => ({}) });
    });

    const { result: stopResult } = renderHook(() =>
      useChatStreamController({
        isAuthed: true,
        selectedConversationId: "conv-stop",
      })
    );
    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalled();
    });
    callOrder.length = 0;

    await act(async () => {
      stopResult.current.handleSend("Start");
    });
    await act(async () => {
      stopResult.current.handleStop();
    });
    // GET /api/conversations must NOT have fired while POST /api/messages is still pending
    expect(callOrder).toEqual(["POST /api/messages:start"]);

    await act(async () => {
      resolveSync({
        ok: true,
        json: async () => ({ data: { message: { id: "saved-1" } } }),
      });
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(callOrder).toEqual(["POST /api/messages:start", "GET /api/conversations"]);
    });

    // 3. CRLF + split UTF-8 bytes + trailing frame without \n\n + finalTitle meta
    const renameFinal = vi.fn();
    const fullBytes = new TextEncoder().encode(
      'event: token\r\ndata: {"t":"Tiếng Việt"}\r\n\r\nevent: meta\r\ndata: {"type":"finalTitle","conversationId":"conv-utf8","title":"Chủ đề mới"}'
    );
    // Split mid-UTF-8 character ("ế" starts around byte 26)
    const chunk1 = fullBytes.slice(0, 27);
    const chunk2 = fullBytes.slice(27);
    let idx = 0;
    let sentClientMessageId: string | undefined;

    mockFetch.mockImplementation((url: string, init?: RequestInit) => {
      if (url.includes("/api/chat-stream")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as { clientMessageId?: string };
        sentClientMessageId = body.clientMessageId;
        return Promise.resolve({
          ok: true,
          body: {
            getReader: () => ({
              read: () => {
                if (idx === 0) {
                  idx += 1;
                  return Promise.resolve({ done: false, value: chunk1 });
                }
                if (idx === 1) {
                  idx += 1;
                  return Promise.resolve({ done: false, value: chunk2 });
                }
                return Promise.resolve({ done: true, value: undefined });
              },
            }),
          },
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({
          data: {
            messages: [
              { id: "ctx-1", role: "user", content: "Hidden", meta: { isContextOnly: true } },
              { id: "ctx-2", role: "assistant", content: "Hidden", meta: { isContextOnly: true } },
              { id: "u-1", role: "user", content: "Hi" },
              {
                id: "a-1",
                role: "assistant",
                content: "Tiếng Việt",
                meta: sentClientMessageId ? { clientMessageId: sentClientMessageId } : undefined,
              },
            ],
          },
        }),
      });
    });

    const { result: utf8Result } = renderHook(() =>
      useChatStreamController({
        isAuthed: true,
        selectedConversationId: "conv-utf8",
        renameConversationFinal: renameFinal,
      })
    );

    await act(async () => {
      await utf8Result.current.handleSend("Hi");
    });

    await waitFor(() => {
      expect(renameFinal).toHaveBeenCalledWith("conv-utf8", "Chủ đề mới");
      expect(utf8Result.current.renderedMessages).toHaveLength(2);
      expect(utf8Result.current.contextMessagesCount).toBe(2);
    });
  });

  it("TC-SU-03: tracks streamingActivity across codeExecutionStatus and clears thinkingStats.live after interleaved thinking", async () => {
    const encoder = new TextEncoder();
    const queue: Array<string | null> = [];
    let pendingResolve: ((res: { done: boolean; value?: Uint8Array }) => void) | null = null;

    const pushFrame = (frame: string | null) => {
      if (pendingResolve) {
        const resolve = pendingResolve;
        pendingResolve = null;
        if (frame === null) resolve({ done: true });
        else resolve({ done: false, value: encoder.encode(frame) });
      } else {
        queue.push(frame);
      }
    };

    mockFetch.mockImplementation((url: string) => {
      if (typeof url === "string" && url.includes("/api/chat")) {
        return Promise.resolve({
          ok: true,
          body: {
            getReader: () => ({
              read: () => {
                if (queue.length > 0) {
                  const next = queue.shift()!;
                  return Promise.resolve(
                    next === null ? { done: true } : { done: false, value: encoder.encode(next) }
                  );
                }
                return new Promise<{ done: boolean; value?: Uint8Array }>((resolve) => {
                  pendingResolve = resolve;
                });
              },
              cancel: () => Promise.resolve(),
            }),
          },
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({ success: true, data: { messages: [] } }),
      });
    });

    const { result } = renderHook(() =>
      useChatStreamController({
        isAuthed: true,
        selectedConversationId: "conv-activity",
      })
    );

    await act(async () => {
      result.current.handleSend("Draw room diagram");
    });

    await waitFor(() =>
      expect(useChatStreamStore.getState().streamingActivity?.phase).toBe("connecting")
    );

    await act(async () => {
      pushFrame('event: thinking\ndata: {"thinking":"First plan"}\n\n');
    });
    await waitFor(() => {
      expect(useChatStreamStore.getState().streamingActivity?.phase).toBe("thinking");
      expect(useChatStreamStore.getState().streamingThinkingStats?.live).toBe(true);
    });

    await act(async () => {
      pushFrame('event: token\ndata: {"t":"Intro"}\n\n');
    });
    await waitFor(() => {
      expect(useChatStreamStore.getState().streamingActivity?.phase).toBe("responding");
      expect(useChatStreamStore.getState().streamingThinkingStats?.live).toBe(false);
    });

    await act(async () => {
      pushFrame(
        'event: meta\ndata: {"type":"codeExecutionStatus","status":"writing","chars":420}\n\n'
      );
    });
    await waitFor(() => {
      expect(useChatStreamStore.getState().streamingActivity?.phase).toBe("code_writing");
      expect(useChatStreamStore.getState().streamingActivity?.chars).toBe(420);
    });

    await act(async () => {
      pushFrame('event: meta\ndata: {"type":"codeExecutionStatus","status":"running"}\n\n');
    });
    await waitFor(() =>
      expect(useChatStreamStore.getState().streamingActivity?.phase).toBe("code_running")
    );

    await act(async () => {
      pushFrame('event: meta\ndata: {"type":"codeExecutionStatus","status":"done"}\n\n');
    });
    await waitFor(() =>
      expect(useChatStreamStore.getState().streamingActivity?.phase).toBe("responding")
    );

    // Interleaved thinking round 2 -> live turns true again, then post-tool token MUST turn live back to false!
    await act(async () => {
      pushFrame('event: thinking\ndata: {"thinking":"Reviewing result"}\n\n');
    });
    await waitFor(() => {
      expect(useChatStreamStore.getState().streamingActivity?.phase).toBe("thinking");
      expect(useChatStreamStore.getState().streamingThinkingStats?.live).toBe(true);
    });

    await act(async () => {
      pushFrame('event: token\ndata: {"t":" Final"}\n\n');
    });
    await waitFor(() => {
      expect(useChatStreamStore.getState().streamingActivity?.phase).toBe("responding");
      expect(useChatStreamStore.getState().streamingThinkingStats?.live).toBe(false);
    });

    await act(async () => {
      pushFrame('event: done\ndata: {"ok":true}\n\n');
      pushFrame(null);
    });
    await waitFor(() => {
      expect(result.current.isStreaming).toBe(false);
      expect(useChatStreamStore.getState().streamingActivity).toBeNull();
    });
  });

  it("TC-GEM-04: surfaces non-blocking toast and logs when gem meta event carries an error, and stays quiet when error is empty", async () => {
    const encoder = new TextEncoder();

    const mockSseStream = (chunks: string[]) => {
      mockFetch.mockImplementation((url: string) => {
        if (typeof url === "string" && url.includes("/api/chat-stream")) {
          let idx = 0;
          return Promise.resolve({
            ok: true,
            body: {
              getReader: () => ({
                read: () => {
                  if (idx < chunks.length) {
                    return Promise.resolve({
                      done: false,
                      value: encoder.encode(chunks[idx++]),
                    });
                  }
                  return Promise.resolve({ done: true, value: undefined });
                },
                cancel: () => Promise.resolve(),
              }),
            },
          });
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: {
              messages: [
                { id: "u-1", role: "user", content: "Hi" },
                { id: "a-1", role: "assistant", content: "Hello" },
              ],
            },
          }),
        });
      });
    };

    // (a) Non-empty gem meta error -> logs + shows translated toast, does NOT fail stream
    mockSseStream([
      'event: meta\ndata: {"type":"gem","gemId":"g1","hasSystemInstruction":false,"systemInstructionChars":0,"error":"GEM_LOAD_FAILED"}\n\n',
      'event: token\ndata: {"t":"Hello"}\n\n',
      'event: done\ndata: {"ok":true}\n\n',
    ]);

    const { result } = renderHook(() =>
      useChatStreamController({
        isAuthed: true,
        selectedConversationId: "conv-gem-err",
      })
    );

    await act(async () => {
      await result.current.handleSend("Hi");
    });

    await waitFor(() => {
      const assistantMsg = result.current.messages.find((m) => m.role === "assistant");
      expect(assistantMsg?.content).toBe("Hello");
      expect(result.current.isStreaming).toBe(false);
    });

    expect(result.current.streamError).toBeNull();
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith("[ChatStream] Failed to load GEM instructions:", {
      gemId: "g1",
      error: "GEM_LOAD_FAILED",
    });
    expect(toast.error).toHaveBeenCalledTimes(1);
    const toastArg = vi.mocked(toast.error).mock.calls[0]?.[0];
    expect(typeof toastArg).toBe("string");
    expect(toastArg).not.toBe("gemStreamLoadFailed");
    expect((toastArg as string).length).toBeGreaterThan(0);

    // (b) Empty gem meta error -> no toast, no logger.error
    vi.clearAllMocks();
    mockSseStream([
      'event: meta\ndata: {"type":"gem","gemId":"g1","hasSystemInstruction":true,"systemInstructionChars":42,"error":""}\n\n',
      'event: token\ndata: {"t":"Hello"}\n\n',
      'event: done\ndata: {"ok":true}\n\n',
    ]);

    await act(async () => {
      await result.current.handleSend("Hi again");
    });

    await waitFor(() => {
      expect(result.current.isStreaming).toBe(false);
    });
    expect(toast.error).not.toHaveBeenCalled();
    expect(logger.error).not.toHaveBeenCalled();
  });

  describe("First-Message Infinite Loading & loadingMessages Lifecycle (TC-LOAD-01..09, NP-01, NP-02a)", () => {
    const createSingleChunkSse = (chunks: string[]) => {
      const encoder = new TextEncoder();
      let idx = 0;
      return {
        ok: true,
        body: {
          getReader: () => ({
            read: () => {
              if (idx < chunks.length) {
                return Promise.resolve({
                  done: false,
                  value: encoder.encode(chunks[idx++]),
                });
              }
              return Promise.resolve({ done: true, value: undefined });
            },
            cancel: () => Promise.resolve(),
          }),
        },
      };
    };

    const createControlledSse = (signal?: AbortSignal) => {
      const encoder = new TextEncoder();
      const queue: Array<string | null> = [];
      let waiter: ((res: { done: boolean; value: Uint8Array | undefined }) => void) | null = null;
      let rejectWaiter: ((err: unknown) => void) | null = null;

      signal?.addEventListener("abort", () => {
        if (rejectWaiter) {
          const rej = rejectWaiter;
          waiter = null;
          rejectWaiter = null;
          rej(new DOMException("Aborted", "AbortError"));
        }
      });

      const push = (chunk: string | null) => {
        if (waiter) {
          const res = waiter;
          waiter = null;
          rejectWaiter = null;
          res(
            chunk === null
              ? { done: true, value: undefined }
              : { done: false, value: encoder.encode(chunk) }
          );
        } else {
          queue.push(chunk);
        }
      };

      return {
        push,
        response: {
          ok: true,
          body: {
            getReader: () => ({
              read: () => {
                if (signal?.aborted) {
                  return Promise.reject(new DOMException("Aborted", "AbortError"));
                }
                if (queue.length > 0) {
                  const next = queue.shift() ?? null;
                  return Promise.resolve(
                    next === null
                      ? { done: true, value: undefined }
                      : { done: false, value: encoder.encode(next) }
                  );
                }
                return new Promise<{ done: boolean; value: Uint8Array | undefined }>(
                  (resolve, reject) => {
                    waiter = resolve;
                    rejectWaiter = reject;
                  }
                );
              },
              cancel: () => Promise.resolve(),
            }),
          },
        },
      };
    };

    it("TC-LOAD-01: handleNewChat during setActiveId -> await mutate() never triggers spurious GET or sticks loadingMessages=true on first message (both normal & fallback !activatedEarly)", async () => {
      let getConvNewCount = 0;
      let sentStream = false;
      mockFetch.mockImplementation((url: string) => {
        if (typeof url === "string" && url.includes("/api/conversations?id=conv-new")) {
          if (!sentStream) getConvNewCount += 1;
          return Promise.resolve({
            ok: true,
            json: async () => ({
              success: true,
              data: {
                messages: sentStream
                  ? [
                      { id: "u1", role: "user", content: "Hello" },
                      { id: "a1", role: "assistant", content: "Hi there!" },
                    ]
                  : [],
              },
            }),
          });
        }
        if (typeof url === "string" && url.includes("/api/chat-stream")) {
          sentStream = true;
          return Promise.resolve(
            createSingleChunkSse([
              'event: token\ndata: {"t":"Hi there!"}\n\n',
              'event: done\ndata: {"ok":true}\n\n',
            ])
          );
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({ success: true, data: { messages: [] } }),
        });
      });

      let resolveMutate!: () => void;
      let activateReturn: boolean | void = undefined;
      const setSelectedUrl = vi.fn();

      const { result, rerender } = renderHook(
        ({
          convId,
          createFn,
        }: {
          convId: string | null;
          createFn: (opts?: {
            onBeforeActivate?: (id: string) => boolean | void;
          }) => Promise<{ id: string } | null>;
        }) =>
          useChatStreamController({
            isAuthed: true,
            selectedConversationId: convId,
            setSelectedConversationId: setSelectedUrl,
            createConversation: createFn,
          }),
        {
          initialProps: {
            convId: "conv-old" as string | null,
            createFn: (async (opts?: { onBeforeActivate?: (id: string) => boolean | void }) => {
              activateReturn = opts?.onBeforeActivate?.("conv-new");
              if (activateReturn !== false) {
                rerender({ convId: "conv-new", createFn: () => Promise.resolve(null) });
              }
              await new Promise<void>((r) => {
                resolveMutate = r;
              });
              return { id: "conv-new" };
            }) as (opts?: {
              onBeforeActivate?: (id: string) => boolean | void;
            }) => Promise<{ id: string } | null>,
          },
        }
      );

      await waitFor(() => expect(result.current.loadingMessages).toBe(false));

      let newChatPromise!: Promise<void>;
      await act(async () => {
        newChatPromise = result.current.handleNewChat();
      });

      // Mid-mutate window: must NOT have fired GET /api/conversations?id=conv-new or set loadingMessages=true
      expect(activateReturn).toBe(true);
      expect(getConvNewCount).toBe(0);
      expect(result.current.loadingMessages).toBe(false);

      await act(async () => {
        resolveMutate();
        await newChatPromise;
      });

      expect(getConvNewCount).toBe(0);
      expect(result.current.loadingMessages).toBe(false);

      // Send first message
      await act(async () => {
        result.current.handleSend("Hello");
      });

      await waitFor(() => {
        expect(result.current.isStreaming).toBe(false);
        expect(result.current.loadingMessages).toBe(false);
        expect(result.current.renderedMessages).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ role: "user", content: "Hello" }),
            expect.objectContaining({ role: "assistant", content: "Hi there!" }),
          ])
        );
      });
      expect(getConvNewCount).toBe(0);

      // Fallback (!activatedEarly): createConversation ignores onBeforeActivate
      let getFallbackCount = 0;
      const callOrder: string[] = [];
      mockFetch.mockImplementation((url: string) => {
        if (typeof url === "string" && url.includes("/api/conversations?id=conv-fb")) {
          getFallbackCount += 1;
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({ success: true, data: { messages: [] } }),
        });
      });

      const { result: fbRes, rerender: rerenderFb } = renderHook(
        ({ convId }: { convId: string | null }) =>
          useChatStreamController({
            isAuthed: true,
            selectedConversationId: convId,
            setSelectedConversationId: (id) => {
              callOrder.push(`setSelected:${id}`);
              rerenderFb({ convId: id });
            },
            createConversation: async () => ({ id: "conv-fb" }),
          }),
        { initialProps: { convId: null as string | null } }
      );

      act(() => {
        fbRes.current.setInput("Leftover text");
      });
      await act(async () => {
        await fbRes.current.handleNewChat();
      });

      expect(callOrder).toEqual(["setSelected:conv-fb"]);
      expect(getFallbackCount).toBe(0);
      expect(fbRes.current.loadingMessages).toBe(false);
      expect(fbRes.current.input).toBe("");
    });

    it("TC-LOAD-02: preserves fast first message sent while handleNewChat() await mutate() is still pending", async () => {
      let streamCtrl!: ReturnType<typeof createControlledSse>;
      let sentClientMessageId: string | undefined;
      mockFetch.mockImplementation((url: string, init?: RequestInit) => {
        if (typeof url === "string" && url.includes("/api/chat-stream")) {
          const body = JSON.parse(String(init?.body ?? "{}")) as { clientMessageId?: string };
          sentClientMessageId = body.clientMessageId;
          streamCtrl = createControlledSse(init?.signal ?? undefined);
          return Promise.resolve(streamCtrl.response);
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: {
              messages: [
                { id: "u-fast", role: "user", content: "First fast msg" },
                {
                  id: "a-fast",
                  role: "assistant",
                  content: "Fast reply",
                  meta: sentClientMessageId ? { clientMessageId: sentClientMessageId } : undefined,
                },
              ],
            },
          }),
        });
      });

      let resolveMutate!: () => void;
      const setSelectedUrl = vi.fn();

      const { result, rerender } = renderHook(
        ({ convId }: { convId: string | null }) =>
          useChatStreamController({
            isAuthed: true,
            selectedConversationId: convId,
            setSelectedConversationId: setSelectedUrl,
            createConversation: async (opts) => {
              if (opts?.onBeforeActivate?.("conv-fast") !== false) {
                rerender({ convId: "conv-fast" });
              }
              await new Promise<void>((r) => {
                resolveMutate = r;
              });
              return { id: "conv-fast" };
            },
          }),
        { initialProps: { convId: null as string | null } }
      );

      let newChatPromise!: Promise<void>;
      await act(async () => {
        newChatPromise = result.current.handleNewChat();
      });

      // User sends first message BEFORE mutate() resolves
      await act(async () => {
        result.current.handleSend("First fast msg");
      });
      expect(result.current.isStreaming).toBe(true);
      expect(result.current.renderedMessages).toHaveLength(1);
      expect(result.current.renderedMessages[0]?.content).toBe("First fast msg");

      // Now mutate() finishes -> handleNewChat MUST NOT reset messages or abort stream
      await act(async () => {
        resolveMutate();
        await newChatPromise;
      });
      expect(result.current.isStreaming).toBe(true);
      expect(result.current.loadingMessages).toBe(false);
      expect(result.current.renderedMessages[0]?.content).toBe("First fast msg");
      expect(setSelectedUrl).toHaveBeenCalledWith("conv-fast");

      await act(async () => {
        streamCtrl.push('event: token\ndata: {"t":"Fast reply"}\n\n');
        streamCtrl.push('event: done\ndata: {"ok":true}\n\n');
        streamCtrl.push(null);
      });

      await waitFor(() => {
        expect(result.current.isStreaming).toBe(false);
        expect(result.current.loadingMessages).toBe(false);
        expect(result.current.renderedMessages).toHaveLength(2);
        expect(result.current.renderedMessages[1]?.content).toBe("Fast reply");
      });
    });

    it("TC-LOAD-03: resetChatUI() and failed handleNewChat() clear loadingMessages immediately while slow GET is in flight", async () => {
      let capturedSignal: AbortSignal | undefined;
      let settleSlowGet!: () => void;

      mockFetch.mockImplementation((_url: string, init?: RequestInit) => {
        capturedSignal = init?.signal ?? undefined;
        return new Promise((_resolve, reject) => {
          const onAbort = () => reject(new DOMException("Aborted", "AbortError"));
          capturedSignal?.addEventListener("abort", onAbort, { once: true });
          settleSlowGet = onAbort;
        });
      });

      const { result } = renderHook(() =>
        useChatStreamController({
          isAuthed: true,
          selectedConversationId: null,
          createConversation: async () => null,
        })
      );

      // (a) resetChatUI() during pending fetch
      await act(async () => {
        void result.current.handleSelectConversation("conv-slow");
      });
      expect(result.current.loadingMessages).toBe(true);
      const signalA = capturedSignal;

      await act(async () => {
        result.current.resetChatUI();
        await Promise.resolve();
      });
      expect(signalA?.aborted).toBe(true);
      expect(result.current.loadingMessages).toBe(false);
      expect(toast.error).not.toHaveBeenCalled();

      // (b) handleNewChat() returning null during pending fetch
      await act(async () => {
        void result.current.handleSelectConversation("conv-slow-2");
      });
      expect(result.current.loadingMessages).toBe(true);
      const signalB = capturedSignal;

      await act(async () => {
        await result.current.handleNewChat();
        settleSlowGet();
        await Promise.resolve();
      });
      expect(signalB?.aborted).toBe(true);
      expect(result.current.loadingMessages).toBe(false);
      expect(toast.error).not.toHaveBeenCalled();
    });

    it("TC-LOAD-04: markConversationCreated preserves typed input, keeps loadingMessages=false, skips GET, and lets first message stream cleanly", async () => {
      let getDraftCalls = 0;
      let sent = false;
      let sentClientMessageId: string | undefined;
      mockFetch.mockImplementation((url: string, init?: RequestInit) => {
        if (typeof url === "string" && url.includes("/api/conversations?id=conv-draft")) {
          if (!sent) getDraftCalls += 1;
          return Promise.resolve({
            ok: true,
            json: async () => ({
              success: true,
              data: {
                messages: sent
                  ? [
                      { id: "u1", role: "user", content: "Build world setting" },
                      {
                        id: "a1",
                        role: "assistant",
                        content: "World built",
                        meta: sentClientMessageId
                          ? { clientMessageId: sentClientMessageId }
                          : undefined,
                      },
                    ]
                  : [],
              },
            }),
          });
        }
        if (typeof url === "string" && url.includes("/api/chat-stream")) {
          const body = JSON.parse(String(init?.body ?? "{}")) as { clientMessageId?: string };
          sentClientMessageId = body.clientMessageId;
          sent = true;
          return Promise.resolve(
            createSingleChunkSse([
              'event: token\ndata: {"t":"World built"}\n\n',
              'event: done\ndata: {"ok":true}\n\n',
            ])
          );
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({ success: true, data: { messages: [] } }),
        });
      });

      const { result, rerender } = renderHook(
        ({ convId }: { convId: string | null }) =>
          useChatStreamController({
            isAuthed: true,
            selectedConversationId: convId,
          }),
        { initialProps: { convId: null as string | null } }
      );

      act(() => {
        result.current.setInput("Build world setting");
      });

      let marked = false;
      await act(async () => {
        marked = result.current.markConversationCreated("conv-draft");
        rerender({ convId: "conv-draft" });
      });

      expect(marked).toBe(true);
      expect(result.current.input).toBe("Build world setting");
      expect(result.current.loadingMessages).toBe(false);
      expect(getDraftCalls).toBe(0);

      await act(async () => {
        result.current.handleSend("Build world setting");
      });

      await waitFor(() => {
        expect(result.current.isStreaming).toBe(false);
        expect(result.current.loadingMessages).toBe(false);
        expect(result.current.renderedMessages).toHaveLength(2);
        expect(result.current.renderedMessages[1]?.content).toBe("World built");
      });
      expect(getDraftCalls).toBe(0);
    });

    it("TC-LOAD-06: coreSend aborts stale GET load without wiping user message, and Landing ensureConversationExists does not self-cancel its own stream", async () => {
      // (a) Existing conv-1 has a pending GET that resolves to [] after send starts
      let staleGetSignal: AbortSignal | undefined;
      let resolveStaleGet!: () => void;
      let getCount = 0;

      mockFetch.mockImplementation((url: string, init?: RequestInit) => {
        if (typeof url === "string" && url.includes("/api/conversations?id=conv-1")) {
          getCount += 1;
          if (getCount === 1) {
            staleGetSignal = init?.signal ?? undefined;
            return new Promise((resolve) => {
              resolveStaleGet = () =>
                resolve({
                  ok: true,
                  json: async () => ({ success: true, data: { messages: [] } }),
                });
            });
          }
          return Promise.resolve({
            ok: true,
            json: async () => ({
              success: true,
              data: {
                messages: [
                  { id: "u-ovr", role: "user", content: "Override now" },
                  { id: "a-ovr", role: "assistant", content: "Done" },
                ],
              },
            }),
          });
        }
        if (typeof url === "string" && url.includes("/api/chat-stream")) {
          return Promise.resolve(
            createSingleChunkSse([
              'event: token\ndata: {"t":"Done"}\n\n',
              'event: done\ndata: {"ok":true}\n\n',
            ])
          );
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({ success: true, data: { messages: [] } }),
        });
      });

      const { result } = renderHook(() =>
        useChatStreamController({
          isAuthed: true,
          selectedConversationId: "conv-1",
        })
      );

      await waitFor(() => expect(result.current.loadingMessages).toBe(true));

      await act(async () => {
        result.current.handleSend("Override now");
      });
      expect(staleGetSignal?.aborted).toBe(true);
      expect(result.current.loadingMessages).toBe(false);

      await act(async () => {
        resolveStaleGet();
      });

      await waitFor(() => {
        expect(result.current.isStreaming).toBe(false);
        expect(result.current.loadingMessages).toBe(false);
        expect(result.current.renderedMessages.some((m) => m.content === "Override now")).toBe(
          true
        );
        expect(result.current.renderedMessages.some((m) => m.content === "Done")).toBe(true);
      });
      // Exactly 1 initial GET (aborted) + 1 reloadMessagesAfterStream GET (no extra auto-load GET!)
      expect(getCount).toBe(2);

      // (b) Landing send with onBeforeActivate inside ensureConversationExists MUST NOT self-cancel stream
      let landingGetBeforeStream = 0;
      let landingStreamed = false;
      let landingActivateReturn: boolean | void = undefined;
      let landingClientMessageId: string | undefined;
      mockFetch.mockImplementation((url: string, init?: RequestInit) => {
        if (typeof url === "string" && url.includes("/api/conversations?id=conv-landing-new")) {
          if (!landingStreamed) landingGetBeforeStream += 1;
          return Promise.resolve({
            ok: true,
            json: async () => ({
              success: true,
              data: {
                messages: [
                  { id: "u-l", role: "user", content: "Landing first" },
                  {
                    id: "a-l",
                    role: "assistant",
                    content: "Landing answer",
                    meta: landingClientMessageId
                      ? { clientMessageId: landingClientMessageId }
                      : undefined,
                  },
                ],
              },
            }),
          });
        }
        if (typeof url === "string" && url.includes("/api/chat-stream")) {
          const body = JSON.parse(String(init?.body ?? "{}")) as { clientMessageId?: string };
          landingClientMessageId = body.clientMessageId;
          landingStreamed = true;
          return Promise.resolve(
            createSingleChunkSse([
              'event: token\ndata: {"t":"Landing answer"}\n\n',
              'event: done\ndata: {"ok":true}\n\n',
            ])
          );
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({ success: true, data: { messages: [] } }),
        });
      });

      const { result: landingRes, rerender: rerenderLanding } = renderHook(
        ({ convId }: { convId: string | null }) =>
          useChatStreamController({
            isAuthed: true,
            selectedConversationId: convId,
            setSelectedConversationId: (id) => rerenderLanding({ convId: id }),
            createConversation: async (opts) => {
              landingActivateReturn = opts?.onBeforeActivate?.("conv-landing-new");
              if (landingActivateReturn !== false) {
                rerenderLanding({ convId: "conv-landing-new" });
              }
              return { id: "conv-landing-new" };
            },
          }),
        { initialProps: { convId: null as string | null } }
      );

      await act(async () => {
        landingRes.current.handleSend("Landing first");
      });

      await waitFor(() => {
        expect(landingRes.current.isStreaming).toBe(false);
        expect(landingRes.current.loadingMessages).toBe(false);
        expect(landingRes.current.renderedMessages).toHaveLength(2);
        expect(landingRes.current.renderedMessages[1]?.content).toBe("Landing answer");
      });
      expect(landingActivateReturn).toBe(true);
      expect(landingGetBeforeStream).toBe(0);
    });

    it("TC-LOAD-07: recovers and completes message loading under React 19 StrictMode double-mount", async () => {
      const signals: AbortSignal[] = [];
      let callCount = 0;

      mockFetch.mockImplementation((url: string, init?: RequestInit) => {
        if (typeof url === "string" && url.includes("/api/conversations?id=conv-strict")) {
          callCount += 1;
          const sig = init?.signal;
          if (sig) signals.push(sig);
          if (callCount === 1) {
            return new Promise((_resolve, reject) => {
              sig?.addEventListener(
                "abort",
                () => reject(new DOMException("Aborted", "AbortError")),
                { once: true }
              );
            });
          }
          return Promise.resolve({
            ok: true,
            json: async () => ({
              success: true,
              data: { messages: [{ id: "m1", role: "user", content: "Restored" }] },
            }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({ success: true, data: { messages: [] } }),
        });
      });

      const { result } = renderHook(
        () =>
          useChatStreamController({
            isAuthed: true,
            selectedConversationId: "conv-strict",
          }),
        { wrapper: React.StrictMode }
      );

      await waitFor(() => {
        expect(result.current.loadingMessages).toBe(false);
        expect(result.current.renderedMessages).toEqual([
          expect.objectContaining({ id: "m1", role: "user", content: "Restored" }),
        ]);
      });
      expect(callCount).toBeGreaterThanOrEqual(2);
      expect(signals[0]?.aborted).toBe(true);
      expect(signals[1]?.aborted).toBe(false);
    });

    it("TC-LOAD-08: Browser Back conv-A -> null cancels active stream, clears messages/loading, and refetches when returning to conv-A", async () => {
      let getConvACount = 0;
      let streamSignal: AbortSignal | undefined;

      mockFetch.mockImplementation((url: string, init?: RequestInit) => {
        if (typeof url === "string" && url.includes("/api/conversations?id=conv-A")) {
          getConvACount += 1;
          return Promise.resolve({
            ok: true,
            json: async () => ({
              success: true,
              data: { messages: [{ id: "m1", role: "user", content: "From A" }] },
            }),
          });
        }
        if (typeof url === "string" && url.includes("/api/chat-stream")) {
          streamSignal = init?.signal ?? undefined;
          return Promise.resolve(createControlledSse(streamSignal).response);
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({ success: true, data: { messages: [] } }),
        });
      });

      const { result, rerender } = renderHook(
        ({ convId }: { convId: string | null }) =>
          useChatStreamController({
            isAuthed: true,
            selectedConversationId: convId,
          }),
        { initialProps: { convId: "conv-A" as string | null } }
      );

      await waitFor(() => {
        expect(result.current.loadingMessages).toBe(false);
        expect(result.current.renderedMessages).toHaveLength(1);
      });
      expect(getConvACount).toBe(1);

      // Start an active SSE stream on conv-A
      await act(async () => {
        result.current.handleSend("Streaming on A");
      });
      expect(result.current.isStreaming).toBe(true);

      // Browser Back to `/` (selectedConversationId -> null)
      await act(async () => {
        rerender({ convId: null });
      });

      expect(streamSignal?.aborted).toBe(true);
      expect(result.current.isStreaming).toBe(false);
      expect(result.current.loadingMessages).toBe(false);
      expect(result.current.renderedMessages).toEqual([]);
      expect(result.current.contextMessagesCount).toBe(0);

      // Forward back to conv-A -> must refetch
      await act(async () => {
        rerender({ convId: "conv-A" });
      });
      await waitFor(() => {
        expect(getConvACount).toBe(2);
        expect(result.current.loadingMessages).toBe(false);
        expect(result.current.renderedMessages).toEqual([
          expect.objectContaining({ id: "m1", content: "From A" }),
        ]);
      });
    });

    it("TC-LOAD-09: markConversationCreated aborts active stream on conv-old without leaking tokens or POST /api/messages to new conversation, preserving input", async () => {
      let oldStreamSignal: AbortSignal | undefined;
      let oldStreamCtrl!: ReturnType<typeof createControlledSse>;
      const postMessagesCalls: Array<{ url: string; body?: unknown }> = [];

      mockFetch.mockImplementation((url: string, init?: RequestInit) => {
        if (typeof url === "string" && url.includes("/api/chat-stream")) {
          oldStreamSignal = init?.signal ?? undefined;
          oldStreamCtrl = createControlledSse(oldStreamSignal);
          return Promise.resolve(oldStreamCtrl.response);
        }
        if (typeof url === "string" && url.includes("/api/messages")) {
          postMessagesCalls.push({ url, body: init?.body });
          return Promise.resolve({
            ok: true,
            json: async () => ({ success: true, data: {} }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({ success: true, data: { messages: [] } }),
        });
      });

      const { result, rerender } = renderHook(
        ({ convId }: { convId: string | null }) =>
          useChatStreamController({
            isAuthed: true,
            selectedConversationId: convId,
          }),
        { initialProps: { convId: "conv-old" as string | null } }
      );

      await waitFor(() => expect(result.current.loadingMessages).toBe(false));

      await act(async () => {
        result.current.handleSend("Prompt on old");
      });
      await act(async () => {
        oldStreamCtrl.push('event: token\ndata: {"t":"Old stream token"}\n\n');
      });
      await waitFor(() => expect(result.current.isStreaming).toBe(true));

      act(() => {
        result.current.setInput("Draft for project chat");
      });

      // User clicks "+" Create Project Chat on sidebar mid-stream
      await act(async () => {
        result.current.markConversationCreated("proj-conv-1");
        rerender({ convId: "proj-conv-1" });
      });

      await act(async () => {
        await Promise.resolve();
      });

      expect(oldStreamSignal?.aborted).toBe(true);
      expect(result.current.isStreaming).toBe(false);
      expect(useChatStreamStore.getState().streamingAssistant).toBeNull();
      expect(result.current.loadingMessages).toBe(false);
      expect(result.current.renderedMessages).toEqual([]);
      expect(result.current.input).toBe("Draft for project chat");
      expect(postMessagesCalls).toHaveLength(0);
    });

    it("NP-01: concurrent switch conv-A (slow) -> conv-B (slow) keeps loadingMessages=true when conv-A aborts until conv-B resolves", async () => {
      let rejectA!: () => void;
      let resolveB!: () => void;

      mockFetch.mockImplementation((url: string, init?: RequestInit) => {
        if (typeof url === "string" && url.includes("/api/conversations?id=conv-A")) {
          return new Promise((_resolve, reject) => {
            rejectA = () => reject(new DOMException("Aborted", "AbortError"));
            init?.signal?.addEventListener("abort", () => {
              // Defer rejection to verify timing explicitly
            });
          });
        }
        if (typeof url === "string" && url.includes("/api/conversations?id=conv-B")) {
          return new Promise((resolve) => {
            resolveB = () =>
              resolve({
                ok: true,
                json: async () => ({
                  success: true,
                  data: { messages: [{ id: "mb", role: "user", content: "Msg B" }] },
                }),
              });
          });
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({ success: true, data: { messages: [] } }),
        });
      });

      const { result } = renderHook(() =>
        useChatStreamController({
          isAuthed: true,
          selectedConversationId: null,
        })
      );

      await act(async () => {
        void result.current.handleSelectConversation("conv-A");
      });
      expect(result.current.loadingMessages).toBe(true);

      await act(async () => {
        void result.current.handleSelectConversation("conv-B");
      });
      expect(result.current.loadingMessages).toBe(true);

      // conv-A settles with AbortError BEFORE conv-B resolves -> loadingMessages MUST remain true!
      await act(async () => {
        rejectA();
        await Promise.resolve();
      });
      expect(result.current.loadingMessages).toBe(true);

      // Now conv-B resolves -> loadingMessages flips to false
      await act(async () => {
        resolveB();
      });
      await waitFor(() => {
        expect(result.current.loadingMessages).toBe(false);
        expect(result.current.renderedMessages).toEqual([
          expect.objectContaining({ id: "mb", content: "Msg B" }),
        ]);
      });
    });

    it("NP-02(a): rejects stale creation and aborts cross-conversation streams across handleSelectConversation, external prop transitions (handleNewChat, Landing handleSend, active conv-A stream), and resetChatUI", async () => {
      // (i) & (ii-1) & (iii): handleNewChat() in flight interrupted by handleSelectConversation, external rerender("conv-B"), and resetChatUI()
      for (const interruptMode of ["select", "externalProp", "reset"] as const) {
        vi.clearAllMocks();
        let resolveCreate!: () => void;
        let onBeforeResult: boolean | void = undefined;
        let getConvNewCalls = 0;
        let activeIdProp: string | null = "conv-A";

        mockFetch.mockImplementation((url: string) => {
          if (typeof url === "string" && url.includes("/api/conversations?id=conv-new")) {
            getConvNewCalls += 1;
          }
          if (typeof url === "string" && url.includes("/api/conversations?id=conv-B")) {
            return Promise.resolve({
              ok: true,
              json: async () => ({
                success: true,
                data: { messages: [{ id: "m-b", role: "user", content: "From B" }] },
              }),
            });
          }
          return Promise.resolve({
            ok: true,
            json: async () => ({ success: true, data: { messages: [] } }),
          });
        });

        const setSelectedSpy = vi.fn((id: string | null) => {
          activeIdProp = id;
        });

        const { result, rerender } = renderHook(
          ({ convId }: { convId: string | null }) =>
            useChatStreamController({
              isAuthed: true,
              selectedConversationId: convId,
              setSelectedConversationId: setSelectedSpy,
              createConversation: async (opts) => {
                await new Promise<void>((r) => {
                  resolveCreate = r;
                });
                onBeforeResult = opts?.onBeforeActivate?.("conv-new");
                if (onBeforeResult !== false) {
                  activeIdProp = "conv-new";
                  rerender({ convId: "conv-new" });
                }
                return { id: "conv-new" };
              },
            }),
          { initialProps: { convId: "conv-A" as string | null } }
        );

        await waitFor(() => expect(result.current.loadingMessages).toBe(false));

        let newChatP!: Promise<void>;
        await act(async () => {
          newChatP = result.current.handleNewChat();
        });

        await act(async () => {
          if (interruptMode === "select") {
            void result.current.handleSelectConversation("conv-B");
          } else if (interruptMode === "externalProp") {
            activeIdProp = "conv-B";
            rerender({ convId: "conv-B" });
          } else {
            result.current.resetChatUI();
          }
        });

        await act(async () => {
          resolveCreate();
          await newChatP;
        });

        expect(onBeforeResult).toBe(false);
        expect(getConvNewCalls).toBe(0);
        expect(activeIdProp).not.toBe("conv-new");
        expect(setSelectedSpy).not.toHaveBeenCalledWith("conv-new");
        if (interruptMode !== "reset") {
          await waitFor(() => {
            expect(result.current.loadingMessages).toBe(false);
            expect(result.current.renderedMessages).toEqual([
              expect.objectContaining({ id: "m-b", content: "From B" }),
            ]);
          });
        }
      }

      // (ii-2) Landing handleSend() awaiting POST /api/conversations interrupted by external rerender("conv-B")
      vi.clearAllMocks();
      let resolveLandingCreate!: () => void;
      let landingOnBeforeResult: boolean | void = undefined;
      let streamCalls = 0;
      let getLandingNewCalls = 0;
      let currentActive: string | null = null;

      mockFetch.mockImplementation((url: string) => {
        if (typeof url === "string" && url.includes("/api/chat-stream")) {
          streamCalls += 1;
          return Promise.resolve(createSingleChunkSse(['event: done\ndata: {"ok":true}\n\n']));
        }
        if (typeof url === "string" && url.includes("/api/conversations?id=conv-new")) {
          getLandingNewCalls += 1;
        }
        if (typeof url === "string" && url.includes("/api/conversations?id=conv-B")) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              success: true,
              data: { messages: [{ id: "m-b2", role: "user", content: "Loaded B" }] },
            }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({ success: true, data: { messages: [] } }),
        });
      });

      const setUrlLanding = vi.fn((id: string | null) => {
        currentActive = id;
      });
      const { result: sendRes, rerender: rerenderSend } = renderHook(
        ({ convId }: { convId: string | null }) =>
          useChatStreamController({
            isAuthed: true,
            selectedConversationId: convId,
            setSelectedConversationId: setUrlLanding,
            createConversation: async (opts) => {
              await new Promise<void>((r) => {
                resolveLandingCreate = r;
              });
              landingOnBeforeResult = opts?.onBeforeActivate?.("conv-new");
              if (landingOnBeforeResult !== false) {
                currentActive = "conv-new";
                rerenderSend({ convId: "conv-new" });
              }
              return { id: "conv-new" };
            },
          }),
        { initialProps: { convId: null as string | null } }
      );

      await act(async () => {
        sendRes.current.handleSend("Landing message");
      });
      expect(sendRes.current.isStreaming).toBe(true);

      // Browser Forward/Back switches prop to conv-B while POST /api/conversations is in flight
      await act(async () => {
        currentActive = "conv-B";
        rerenderSend({ convId: "conv-B" });
      });

      await act(async () => {
        resolveLandingCreate();
        await Promise.resolve();
      });

      expect(landingOnBeforeResult).toBe(false);
      expect(currentActive).toBe("conv-B");
      expect(setUrlLanding).not.toHaveBeenCalledWith("conv-new");
      expect(streamCalls).toBe(0);
      expect(getLandingNewCalls).toBe(0);
      await waitFor(() => {
        expect(sendRes.current.isStreaming).toBe(false);
        expect(sendRes.current.loadingMessages).toBe(false);
        expect(sendRes.current.renderedMessages).toEqual([
          expect.objectContaining({ id: "m-b2", content: "Loaded B" }),
        ]);
      });

      // (ii-3) conv-A actively streaming SSE -> external rerender("conv-B") aborts conv-A stream & loads conv-B
      vi.clearAllMocks();
      let convAStreamSignal: AbortSignal | undefined;
      let convAStreamCtrl!: ReturnType<typeof createControlledSse>;
      const leakedPosts: string[] = [];

      mockFetch.mockImplementation((url: string, init?: RequestInit) => {
        if (typeof url === "string" && url.includes("/api/chat-stream")) {
          convAStreamSignal = init?.signal ?? undefined;
          convAStreamCtrl = createControlledSse(convAStreamSignal);
          return Promise.resolve(convAStreamCtrl.response);
        }
        if (typeof url === "string" && url.includes("/api/messages")) {
          leakedPosts.push(String(init?.body ?? ""));
          return Promise.resolve({ ok: true, json: async () => ({ success: true, data: {} }) });
        }
        if (typeof url === "string" && url.includes("/api/conversations?id=conv-B")) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              success: true,
              data: { messages: [{ id: "m-b3", role: "user", content: "Target B" }] },
            }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: { messages: [{ id: "m-a", role: "user", content: "From A" }] },
          }),
        });
      });

      const { result: streamSwitchRes, rerender: rerenderStreamSwitch } = renderHook(
        ({ convId }: { convId: string | null }) =>
          useChatStreamController({
            isAuthed: true,
            selectedConversationId: convId,
          }),
        { initialProps: { convId: "conv-A" as string | null } }
      );

      await waitFor(() => expect(streamSwitchRes.current.loadingMessages).toBe(false));

      await act(async () => {
        streamSwitchRes.current.handleSend("Stream on A");
      });
      await act(async () => {
        convAStreamCtrl.push('event: token\ndata: {"t":"Secret from A"}\n\n');
      });
      await waitFor(() => expect(streamSwitchRes.current.isStreaming).toBe(true));

      // Browser Back/Forward switches prop directly to conv-B
      await act(async () => {
        rerenderStreamSwitch({ convId: "conv-B" });
      });

      expect(convAStreamSignal?.aborted).toBe(true);
      await waitFor(() => {
        expect(streamSwitchRes.current.isStreaming).toBe(false);
        expect(streamSwitchRes.current.loadingMessages).toBe(false);
        expect(streamSwitchRes.current.renderedMessages).toEqual([
          expect.objectContaining({ id: "m-b3", content: "Target B" }),
        ]);
      });
      expect(leakedPosts).toHaveLength(0);
    });

    it("NP-12 & NP-14: fresh session (empty thinkingLevel) omits thinkingLevel and uses Strata thinkingOff preset (not thinkingOn)", async () => {
      window.localStorage.clear();
      // Store custom mode with omitted fields so readStoredStrataSampling(false) fills thinkingOff defaults (0.7) vs thinkingOn (1.0)
      window.localStorage.setItem("vikini.strataSampling", JSON.stringify({ mode: "custom" }));
      let sentBody: Record<string, unknown> | null = null;

      mockFetch.mockImplementation((url: string, init?: RequestInit) => {
        if (typeof url === "string" && url.includes("/api/chat-stream")) {
          sentBody = JSON.parse(String(init?.body || "{}")) as Record<string, unknown>;
          return Promise.resolve({
            ok: true,
            body: {
              getReader: () => ({
                read: () => Promise.resolve({ done: true, value: undefined }),
                cancel: () => Promise.resolve(),
              }),
            },
          });
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({ success: true, data: { messages: [] } }),
        });
      });

      const { result } = renderHook(() =>
        useChatStreamController({
          isAuthed: true,
          selectedConversationId: "conv-fresh",
        })
      );

      await act(async () => {
        await result.current.handleSend("Hello fresh session");
      });

      expect(sentBody).not.toBeNull();
      expect(sentBody).not.toHaveProperty("thinkingLevel");
      // Strata thinkingOff default preset has temperature 0.7 (vs thinkingOn 1.0)
      expect((sentBody as Record<string, unknown> | null)?.strataSampling).toEqual(
        expect.objectContaining({ mode: "custom", temperature: 0.7 })
      );
    });

    it("TC-W3-05 / NP-W3-02 (A1-10): rolls back optimistic user message, resets autoRoute & restores prompt on pre-stream HTTP 429/network error", async () => {
      mockFetch.mockImplementation((url: string) => {
        if (typeof url === "string" && url.includes("/api/chat-stream")) {
          return Promise.resolve({
            ok: false,
            status: 429,
            json: async () => ({ error: "Rate limited" }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: { messages: [{ id: "m-0", role: "assistant", content: "Existing" }] },
          }),
        });
      });

      const { result } = renderHook(() =>
        useChatStreamController({
          isAuthed: true,
          selectedConversationId: "conv-rollback",
          autoRouteEnabled: true,
        })
      );

      act(() => {
        result.current.setMessages([{ id: "m-0", role: "assistant", content: "Existing" }]);
        result.current.setInput("Long unsent user prompt");
      });

      await act(async () => {
        await result.current.handleSend("Long unsent user prompt");
      });

      expect(result.current.messages).toEqual([
        { id: "m-0", role: "assistant", content: "Existing" },
      ]);
      expect(useChatStreamStore.getState().streamingAutoRoute).toBeNull();
      expect(result.current.input).toBe("Long unsent user prompt");

      // Network throw before stream preserves newly typed input while request is in-flight
      let rejectStreamRequest!: (err: unknown) => void;
      mockFetch.mockImplementation((url: string) => {
        if (typeof url === "string" && url.includes("/api/chat-stream")) {
          return new Promise((_resolve, reject) => {
            rejectStreamRequest = reject;
          });
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({ success: true, data: { messages: [] } }),
        });
      });

      let pendingSend!: Promise<void>;
      act(() => {
        pendingSend = Promise.resolve(result.current.handleSend("Prompt 2"));
      });
      await waitFor(() => expect(result.current.input).toBe(""));
      act(() => {
        result.current.setInput("User already started typing");
      });
      await act(async () => {
        rejectStreamRequest(new TypeError("Failed to fetch"));
        await pendingSend;
      });

      expect(result.current.messages).toEqual([
        { id: "m-0", role: "assistant", content: "Existing" },
      ]);
      expect(result.current.input).toBe("User already started typing");
    });

    it("D4-F01: does NOT re-render host component on streaming token/thinking store updates and resets store on unmount", () => {
      let hostRenders = 0;
      const { unmount } = renderHook(() => {
        hostRenders += 1;
        return useChatStreamController({
          isAuthed: true,
          selectedConversationId: "conv-isolation",
        });
      });
      const initialRenders = hostRenders;

      act(() => {
        for (let i = 0; i < 10; i++) {
          useChatStreamStore.getState().appendStreamingAssistant(`tok-${i} `);
        }
        for (let i = 0; i < 5; i++) {
          useChatStreamStore.getState().setStreamingThinking((prev) => `${prev}think-${i} `);
        }
      });

      expect(hostRenders).toBe(initialRenders);
      expect(useChatStreamStore.getState().streamingAssistant).toContain("tok-9");

      unmount();
      expect(useChatStreamStore.getState().streamingAssistant).toBeNull();
      expect(useChatStreamStore.getState().streamingThinking).toBe("");
    });
  });
});
