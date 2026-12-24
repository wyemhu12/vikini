import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TranslationKey } from "@/lib/utils/translations";
import { useStudioProjects } from "./useStudioProjects";

const mockConfirm = vi.fn();
vi.mock("@/lib/store/confirmStore", () => ({
  confirm: (...args: unknown[]) => mockConfirm(...args),
}));

const t = (key: TranslationKey) => key;

describe("useStudioProjects.handleDeleteProject", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("passes loadingLabel and onConfirm executing deleteConversation on confirm", async () => {
    const deleteConversation = vi.fn().mockResolvedValue(true);
    mockConfirm.mockImplementationOnce(
      async (opts?: { onConfirm?: () => Promise<void> | void }) => {
        await opts?.onConfirm?.();
        return true;
      }
    );

    const { result } = renderHook(() =>
      useStudioProjects({
        conversations: [{ id: "studio-1", title: "My Studio", model: "vikini-image-studio" }],
        createConversation: vi.fn(),
        renameConversation: vi.fn(),
        deleteConversation,
        setSelectedConversationId: vi.fn(),
        t,
      })
    );

    await act(async () => {
      await result.current.handleDeleteProject("studio-1");
    });

    expect(mockConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: "danger",
        loadingLabel: "deletingConversation",
        onConfirm: expect.any(Function),
      })
    );
    expect(deleteConversation).toHaveBeenCalledWith("studio-1");
  });

  it("does not delete when user cancels confirmation", async () => {
    const deleteConversation = vi.fn().mockResolvedValue(true);
    mockConfirm.mockResolvedValueOnce(false);

    const { result } = renderHook(() =>
      useStudioProjects({
        conversations: [],
        createConversation: vi.fn(),
        renameConversation: vi.fn(),
        deleteConversation,
        setSelectedConversationId: vi.fn(),
        t,
      })
    );

    await act(async () => {
      await result.current.handleDeleteProject("studio-1");
    });

    expect(deleteConversation).not.toHaveBeenCalled();
  });
});
