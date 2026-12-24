import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TranslationKey } from "@/lib/utils/translations";
import { deleteStoryAction, type DeleteStoryActionDeps } from "./storyCrudActions";

const mockConfirm = vi.fn();
const mockToastError = vi.fn();
const mockRemoveIdbStoryDraft = vi.fn().mockResolvedValue(undefined);

vi.mock("@/lib/store/confirmStore", () => ({
  confirm: (...args: unknown[]) => mockConfirm(...args),
}));

vi.mock("@/lib/store/toastStore", () => ({
  toast: {
    error: (...args: unknown[]) => mockToastError(...args),
    success: vi.fn(),
  },
}));

vi.mock("@/lib/features/novelcrafter/indexedDbDraftStore", () => ({
  removeIdbStoryDraft: (...args: unknown[]) => mockRemoveIdbStoryDraft(...args),
}));

function makeDeps(overrides: Partial<DeleteStoryActionDeps> = {}): DeleteStoryActionDeps {
  return {
    latestStateRef: {
      current: { ownerStoryId: "story-1" },
    } as DeleteStoryActionDeps["latestStateRef"],
    dirtyStoryIdsRef: { current: new Set(["story-1"]) },
    pendingDirtyScopeByStoryRef: { current: new Map() },
    cancelPendingSaveTimers: vi.fn(),
    clearLoadErrorForStory: vi.fn(),
    deleteConversation: vi.fn().mockResolvedValue(undefined),
    t: (key: TranslationKey) => key,
    ...overrides,
  };
}

describe("deleteStoryAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("does nothing when user cancels confirmation", async () => {
    const deps = makeDeps();
    mockConfirm.mockResolvedValueOnce(false);

    await deleteStoryAction("story-1", deps);

    expect(deps.cancelPendingSaveTimers).not.toHaveBeenCalled();
    expect(deps.deleteConversation).not.toHaveBeenCalled();
  });

  it("runs cleanup and deleteConversation inside onConfirm with deletingConversation loadingLabel", async () => {
    const deps = makeDeps();
    mockConfirm.mockImplementationOnce(
      async (opts?: { onConfirm?: () => Promise<void> | void }) => {
        await opts?.onConfirm?.();
        return true;
      }
    );

    await deleteStoryAction("story-1", deps);

    expect(mockConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: "danger",
        loadingLabel: "deletingConversation",
        onConfirm: expect.any(Function),
      })
    );
    expect(deps.cancelPendingSaveTimers).toHaveBeenCalledTimes(1);
    expect(deps.dirtyStoryIdsRef.current.has("story-1")).toBe(false);
    expect(mockRemoveIdbStoryDraft).toHaveBeenCalledWith("story-1");
    expect(deps.clearLoadErrorForStory).toHaveBeenCalledWith("story-1");
    expect(deps.deleteConversation).toHaveBeenCalledWith("story-1");
  });

  it("toasts error and rethrows from onConfirm when deleteConversation throws so dialog stays open", async () => {
    const boom = new Error("delete failed");
    const deps = makeDeps({
      deleteConversation: vi.fn().mockRejectedValueOnce(boom),
    });
    mockConfirm.mockImplementationOnce(
      async (opts?: { onConfirm?: () => Promise<void> | void }) => {
        await opts?.onConfirm?.();
        return true;
      }
    );

    await expect(deleteStoryAction("story-1", deps)).rejects.toThrow("delete failed");
    expect(mockToastError).toHaveBeenCalledWith("deleteFailed");
  });
});
