import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import GemManager from "./GemManager";
import { useGemStore } from "../stores/useGemStore";
import { setGemAppliedHandler, setGemEnsureConversationId } from "../stores/gemHandlers";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => {
      const dict: Record<string, string> = {
        gemsTitle: "Quản lý Gems",
        gemsPageDescription: "Gem định nghĩa việc AI làm.",
        libraryOpenFromChat: "Mở từ một cuộc trò chuyện để áp dụng.",
        gemUse: "Dùng",
        libraryInUse: "Đang dùng",
        preview: "Xem trước",
        premadeGems: "Gems có sẵn",
        myGems: "Gems của tôi",
        gemNoPremade: "Chưa có Gem có sẵn",
        gemNoMine: "Chưa có Gem nào",
        gemApplyFailed: "Không thể áp dụng Gem",
        gemRemove: "Gỡ Gem",
        createGem: "Tạo Gem",
        managePersonas: "Quản lý Persona",
        loading: "Đang tải...",
        success: "Thành công",
        editGem: "Sửa Gem",
        deleteGem: "Xóa Gem",
        libraryBuiltIn: "Có sẵn",
        appliedGem: "Gem đang dùng",
        failedDeleteGem: "Không thể xóa Gem",
        failedSaveGem: "Không thể lưu Gem",
        gemLoadFailed: "Không thể tải Gems",
        messageMoreActions: "Thêm tùy chọn",
      };
      return dict[key] ?? key;
    },
    langs: ["vi", "en"] as const,
  }),
}));

const mockToastError = vi.fn();
const mockToastSuccess = vi.fn();
const mockLoggerError = vi.fn();

vi.mock("@/lib/store/toastStore", () => ({
  toast: {
    error: (msg: string) => mockToastError(msg),
    success: (msg: string) => mockToastSuccess(msg),
    info: vi.fn(),
  },
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    error: (...args: unknown[]) => mockLoggerError(...args),
    warn: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock("@/components/ui/DynamicIcon", () => ({
  DynamicIcon: () => <svg data-testid="gem-icon" />,
}));

const SAMPLE_GEM = {
  id: "g-1",
  name: "Tutor Gem",
  description: "Helpful tutor",
  instructions: "Teach clearly",
  icon: "Sparkles",
  color: "#6366f1",
  isPremade: true,
};

describe("GemManager (TC-GEM-07, NP-05)", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    useGemStore.setState({
      isOpen: true,
      contextConversationId: null,
      contextGemName: null,
      hasDirtyEditor: false,
    });
    setGemAppliedHandler(null);
    setGemEnsureConversationId(null);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.useRealTimers();
  });

  it("TC-GEM-07(a): inModal at Landing hides libraryOpenFromChat, creates draft only on Dùng click (0 calls on open), and applies gem", async () => {
    const ensureConversationId = vi.fn().mockResolvedValue("conv-draft-1");
    const onGemApplied = vi.fn();
    setGemEnsureConversationId(ensureConversationId);
    setGemAppliedHandler(onGemApplied);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { gems: [SAMPLE_GEM] } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true }),
      });
    global.fetch = fetchMock as unknown as typeof fetch;

    render(<GemManager inModal={true} />);

    const useBtn = await screen.findByRole("button", { name: "Dùng" });
    expect(screen.queryByText("Mở từ một cuộc trò chuyện để áp dụng.")).toBeNull();
    expect(ensureConversationId).not.toHaveBeenCalled();

    fireEvent.click(useBtn);

    await waitFor(() =>
      expect(onGemApplied).toHaveBeenCalledWith("conv-draft-1", {
        name: "Tutor Gem",
        icon: "Sparkles",
        color: "#6366f1",
      })
    );
    expect(ensureConversationId).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/conversations",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ id: "conv-draft-1", gemId: "g-1" }),
      })
    );
  });

  it("TC-GEM-07(b) / NP-05: handles both HTTP 500 JSON and HTTP 502 non-JSON HTML with bilingual toast.error and logger.error", async () => {
    useGemStore.setState({ contextConversationId: "conv-1" });

    // 1. HTTP 500 JSON
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { gems: [SAMPLE_GEM] } }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({ error: { message: "Database exploded" } }),
      }) as unknown as typeof fetch;

    const { unmount } = render(<GemManager inModal={true} />);
    fireEvent.click(await screen.findByRole("button", { name: "Dùng" }));

    await waitFor(() => expect(mockToastError).toHaveBeenCalledWith("Không thể áp dụng Gem"));
    expect(mockLoggerError).toHaveBeenCalledTimes(1);
    unmount();

    // 2. HTTP 502 non-JSON HTML (res.json() throws SyntaxError)
    mockToastError.mockClear();
    mockLoggerError.mockClear();
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { gems: [SAMPLE_GEM] } }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 502,
        json: async () => {
          throw new SyntaxError("Unexpected token '<'");
        },
      }) as unknown as typeof fetch;

    render(<GemManager inModal={true} />);
    fireEvent.click(await screen.findByRole("button", { name: "Dùng" }));

    await waitFor(() => expect(mockToastError).toHaveBeenCalledWith("Không thể áp dụng Gem"));
    expect(mockLoggerError).toHaveBeenCalledTimes(1);
  });

  it("TC-GEM-07(c) / NP-05: clears 300ms close timer on unmount so closeGemModal is not called on a reopened modal", async () => {
    const closeGemModal = vi.fn();
    useGemStore.setState({
      contextConversationId: "conv-1",
      closeGemModal,
    });

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { gems: [SAMPLE_GEM] } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true }),
      }) as unknown as typeof fetch;

    const { unmount } = render(<GemManager inModal={true} />);
    const useBtn = await screen.findByRole("button", { name: "Dùng" });

    vi.useFakeTimers();
    fireEvent.click(useBtn);
    await vi.waitFor(() => {
      expect(screen.getByText("Thành công")).toBeInTheDocument();
    });

    // Unmount before 300ms elapses
    unmount();
    vi.advanceTimersByTime(500);
    expect(closeGemModal).not.toHaveBeenCalled();
  });

  it("TC-GEM-07(d) / NP-05: standalone page (inModal=false) with null conversationId keeps canApply=false even if store has ensureConversationId", async () => {
    const ensureConversationId = vi.fn().mockResolvedValue("conv-should-not-create");
    useGemStore.setState({ contextConversationId: null });
    setGemEnsureConversationId(ensureConversationId);

    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: { gems: [SAMPLE_GEM] } }),
    }) as unknown as typeof fetch;

    render(<GemManager inModal={false} />);

    expect(await screen.findByRole("button", { name: "Xem trước" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Dùng" })).toBeNull();
    expect(screen.getByText("Mở từ một cuộc trò chuyện để áp dụng.")).toBeInTheDocument();
    expect(ensureConversationId).not.toHaveBeenCalled();
  });

  it("TC-W3-11 (A6-03, A6-11): displays contextGemName instead of raw UUID slice and marks status banner role='status'", async () => {
    useGemStore.setState({
      contextConversationId: "12345678-abcd-ef00-1111-222233334444",
      contextGemName: "Tutor Gem",
    });

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { gems: [SAMPLE_GEM] } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true }),
      }) as unknown as typeof fetch;

    render(<GemManager inModal={true} />);

    expect(await screen.findByText("Gem đang dùng: Tutor Gem")).toBeInTheDocument();
    expect(screen.queryByText(/12345678/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Dùng" }));
    const statusBanner = await screen.findByRole("status");
    expect(statusBanner).toHaveAttribute("aria-live", "polite");
  });
});
