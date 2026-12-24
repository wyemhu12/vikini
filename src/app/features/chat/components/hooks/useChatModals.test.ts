// /app/features/chat/components/hooks/useChatModals.test.ts
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FrontendMessage } from "../../hooks/useConversation";
import { useChatModals } from "./useChatModals";

const mockConfirm = vi.fn();
const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();

vi.mock("@/lib/store/confirmStore", () => ({
  confirm: (...args: unknown[]) => mockConfirm(...args),
}));

vi.mock("@/lib/store/toastStore", () => ({
  toast: {
    success: (...args: unknown[]) => mockToastSuccess(...args),
    error: (...args: unknown[]) => mockToastError(...args),
    info: vi.fn(),
  },
}));

vi.mock("../../hooks/useLanguage", () => ({
  useLanguage: () => ({ t: (key: string) => key }),
}));

describe("useChatModals (TC-A1-03 & TC-A1-06)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConfirm.mockImplementation(async (opts?: { onConfirm?: () => Promise<void> | void }) => {
      await opts?.onConfirm?.();
      return true;
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("TC-A1-03: clears selectedConversationIdAndUrl(null) only when deleting the active conversation succeeds", async () => {
    const deleteConversation = vi.fn().mockResolvedValue(true);
    const setSelectedConversationIdAndUrl = vi.fn();
    const resetChatUI = vi.fn();
    const refreshConversations = vi.fn().mockResolvedValue(undefined);

    const { result, rerender } = renderHook(
      ({ selectedId }: { selectedId: string | null }) =>
        useChatModals({
          conversations: [
            { id: "conv-1", title: "C1", createdAt: 100, updatedAt: 100 },
            { id: "conv-2", title: "C2", createdAt: 100, updatedAt: 100 },
          ],
          selectedConversationId: selectedId,
          setSelectedConversationIdAndUrl,
          deleteConversation,
          renameConversation: vi.fn().mockResolvedValue(true),
          renameConversationOptimistic: vi.fn(),
          refreshConversations,
          resetChatUI,
          setMessages: vi.fn(),
        }),
      { initialProps: { selectedId: "conv-1" } }
    );

    // Deleting a non-selected conversation should NOT clear selectedConversationIdAndUrl
    await act(async () => {
      await result.current.openDeleteModal("conv-2");
    });
    expect(deleteConversation).toHaveBeenCalledWith("conv-2");
    expect(resetChatUI).not.toHaveBeenCalled();
    expect(setSelectedConversationIdAndUrl).not.toHaveBeenCalled();

    // Deleting the active conversation when server returns false must NOT clear selection
    deleteConversation.mockResolvedValueOnce(false);
    await act(async () => {
      await result.current.openDeleteModal("conv-1");
    });
    expect(resetChatUI).not.toHaveBeenCalled();
    expect(setSelectedConversationIdAndUrl).not.toHaveBeenCalled();

    // Deleting the active conversation when server returns true resets UI & clears URL/selection
    rerender({ selectedId: "conv-1" });
    deleteConversation.mockResolvedValueOnce(true);
    await act(async () => {
      await result.current.openDeleteModal("conv-1");
    });
    expect(resetChatUI).toHaveBeenCalledTimes(1);
    expect(setSelectedConversationIdAndUrl).toHaveBeenCalledWith(null);
    expect(refreshConversations).toHaveBeenCalled();
  });

  it("TC-A1-06: rolls back optimistic rename on false and avoids duplicate success toast", async () => {
    const renameConversation = vi.fn().mockResolvedValue(false);
    const renameConversationOptimistic = vi.fn();

    const { result } = renderHook(() =>
      useChatModals({
        conversations: [{ id: "conv-1", title: "Original Title", createdAt: 100, updatedAt: 100 }],
        selectedConversationId: "conv-1",
        setSelectedConversationIdAndUrl: vi.fn(),
        deleteConversation: vi.fn().mockResolvedValue(true),
        renameConversation,
        renameConversationOptimistic,
        refreshConversations: vi.fn().mockResolvedValue(undefined),
        resetChatUI: vi.fn(),
        setMessages: vi.fn(),
      })
    );

    act(() => {
      result.current.openRenameModal("conv-1", "Original Title");
      result.current.setRenameValue("New Title");
    });

    await act(async () => {
      await result.current.confirmRename();
    });

    expect(renameConversationOptimistic).toHaveBeenNthCalledWith(1, "conv-1", "New Title");
    expect(renameConversationOptimistic).toHaveBeenNthCalledWith(2, "conv-1", "Original Title");
    expect(mockToastSuccess).not.toHaveBeenCalled();

    // On success, still does not emit duplicate toast.success(t("success")) from modal
    renameConversation.mockResolvedValueOnce(true);
    act(() => {
      result.current.openRenameModal("conv-1", "Original Title");
      result.current.setRenameValue("Accepted Title");
    });
    await act(async () => {
      await result.current.confirmRename();
    });
    expect(mockToastSuccess).not.toHaveBeenCalled();
  });

  it("TC-W3-06 / NP-W3-04 (A1-13): restores deleted message in original index on DELETE failure and avoids leaking into another conversation", async () => {
    let convMessages: FrontendMessage[] = [
      { id: "m1", role: "user", content: "First" },
      { id: "m2", role: "assistant", content: "Second" },
      { id: "m3", role: "user", content: "Third" },
    ];
    const setMessages = vi.fn(
      (updater: FrontendMessage[] | ((prev: FrontendMessage[]) => FrontendMessage[])) => {
        convMessages = typeof updater === "function" ? updater(convMessages) : updater;
      }
    );

    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce({ ok: false, status: 500 }));

    const { result, rerender } = renderHook(
      ({ convId, msgs }: { convId: string | null; msgs: FrontendMessage[] }) =>
        useChatModals({
          conversations: [{ id: "conv-A", title: "A", createdAt: 100, updatedAt: 100 }],
          selectedConversationId: convId,
          setSelectedConversationIdAndUrl: vi.fn(),
          deleteConversation: vi.fn().mockResolvedValue(true),
          renameConversation: vi.fn().mockResolvedValue(true),
          renameConversationOptimistic: vi.fn(),
          refreshConversations: vi.fn().mockResolvedValue(undefined),
          resetChatUI: vi.fn(),
          messages: msgs,
          setMessages,
        }),
      { initialProps: { convId: "conv-A", msgs: convMessages } }
    );

    act(() => {
      result.current.openDeleteMessageModal("m2");
    });
    await act(async () => {
      await result.current.confirmDeleteMessage();
    });

    expect(convMessages.map((m) => m.id)).toEqual(["m1", "m2", "m3"]);
    expect(mockToastError).toHaveBeenCalledWith("error");

    // Now test switching conversation while DELETE is in-flight: must NOT inject conv-A message into conv-B
    let rejectDelete!: (err: unknown) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectDelete = reject;
          })
      )
    );

    act(() => {
      result.current.openDeleteMessageModal("m2");
    });

    let deletePromise!: Promise<void>;
    act(() => {
      deletePromise = result.current.confirmDeleteMessage();
    });

    const convBMessages: FrontendMessage[] = [{ id: "b1", role: "user", content: "In B" }];
    convMessages = convBMessages;
    rerender({ convId: "conv-B", msgs: convBMessages });

    await act(async () => {
      rejectDelete(new Error("Network timeout"));
      await deletePromise;
    });

    expect(convMessages.map((m) => m.id)).toEqual(["b1"]);
  });
});
