import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import PersonaManager from "./PersonaManager";
import { usePersonaStore } from "../stores/usePersonaStore";
import {
  setPersonaAppliedHandler,
  setPersonaEnsureConversationId,
} from "../stores/personaHandlers";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => {
      const dict: Record<string, string> = {
        personasTitle: "Quản lý Persona",
        personasPageDescription: "Persona định nghĩa cách AI trò chuyện.",
        libraryOpenFromChat: "Mở từ một cuộc trò chuyện để áp dụng.",
        personaUse: "Dùng",
        libraryInUse: "Đang dùng",
        preview: "Xem trước",
        premadePersonas: "Persona có sẵn",
        personaMyPersonas: "Persona của tôi",
        personaNoPersonas: "Chưa có Persona nào",
        personaApplyFailed: "Không thể áp dụng Persona",
        personaRemove: "Gỡ Persona",
        personaCreate: "Tạo Persona",
        manageGems: "Quản lý Gems",
        loading: "Đang tải...",
        success: "Thành công",
        personaEdit: "Sửa Persona",
        personaDelete: "Xóa Persona",
        libraryBuiltIn: "Có sẵn",
        toneFriendly: "Thân thiện",
        personaApplied: "Persona đang dùng",
        failedDeletePersona: "Không thể xóa Persona",
        failedSavePersona: "Không thể lưu Persona",
        personaLoadFailed: "Không thể tải Persona",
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
  DynamicIcon: () => <svg data-testid="persona-icon" />,
}));

const SAMPLE_PERSONA = {
  id: "p-1",
  name: "Mentor Persona",
  description: "Friendly mentor",
  tone: "friendly" as const,
  useEmojis: true,
  useHeadersLists: true,
  userContext: "",
  customInstructions: "Be warm",
  icon: "User",
  color: "#10b981",
  isPremade: true,
};

describe("PersonaManager (TC-GEM-07, NP-05)", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    usePersonaStore.setState({
      isOpen: true,
      contextConversationId: null,
      contextPersonaName: null,
      hasDirtyEditor: false,
    });
    setPersonaAppliedHandler(null);
    setPersonaEnsureConversationId(null);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.useRealTimers();
  });

  it("TC-GEM-07(a): inModal at Landing hides libraryOpenFromChat, creates draft only on Dùng click (0 calls on open), and applies persona", async () => {
    const ensureConversationId = vi.fn().mockResolvedValue("conv-draft-p1");
    const onPersonaApplied = vi.fn();
    setPersonaEnsureConversationId(ensureConversationId);
    setPersonaAppliedHandler(onPersonaApplied);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { personas: [SAMPLE_PERSONA] } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true }),
      });
    global.fetch = fetchMock as unknown as typeof fetch;

    render(<PersonaManager inModal={true} />);

    const useBtn = await screen.findByRole("button", { name: "Dùng" });
    expect(screen.queryByText("Mở từ một cuộc trò chuyện để áp dụng.")).toBeNull();
    expect(ensureConversationId).not.toHaveBeenCalled();

    fireEvent.click(useBtn);

    await waitFor(() =>
      expect(onPersonaApplied).toHaveBeenCalledWith("conv-draft-p1", {
        name: "Mentor Persona",
        icon: "User",
        color: "#10b981",
      })
    );
    expect(ensureConversationId).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/conversations",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ id: "conv-draft-p1", personaId: "p-1" }),
      })
    );
  });

  it("TC-GEM-07(b) / NP-05: handles both HTTP 500 JSON and HTTP 502 non-JSON HTML with bilingual toast.error and logger.error", async () => {
    usePersonaStore.setState({ contextConversationId: "conv-1" });

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { personas: [SAMPLE_PERSONA] } }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({ error: { message: "Apply persona failed raw" } }),
      }) as unknown as typeof fetch;

    const { unmount } = render(<PersonaManager inModal={true} />);
    fireEvent.click(await screen.findByRole("button", { name: "Dùng" }));

    await waitFor(() => expect(mockToastError).toHaveBeenCalledWith("Không thể áp dụng Persona"));
    expect(mockLoggerError).toHaveBeenCalledTimes(1);
    unmount();

    mockToastError.mockClear();
    mockLoggerError.mockClear();
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { personas: [SAMPLE_PERSONA] } }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 502,
        json: async () => {
          throw new SyntaxError("Unexpected token '<'");
        },
      }) as unknown as typeof fetch;

    render(<PersonaManager inModal={true} />);
    fireEvent.click(await screen.findByRole("button", { name: "Dùng" }));

    await waitFor(() => expect(mockToastError).toHaveBeenCalledWith("Không thể áp dụng Persona"));
    expect(mockLoggerError).toHaveBeenCalledTimes(1);
  });

  it("TC-GEM-07(c) / NP-05: clears 300ms close timer on unmount so closePersonaModal is not called on a reopened modal", async () => {
    const closePersonaModal = vi.fn();
    usePersonaStore.setState({
      contextConversationId: "conv-1",
      closePersonaModal,
    });

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { personas: [SAMPLE_PERSONA] } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true }),
      }) as unknown as typeof fetch;

    const { unmount } = render(<PersonaManager inModal={true} />);
    const useBtn = await screen.findByRole("button", { name: "Dùng" });

    vi.useFakeTimers();
    fireEvent.click(useBtn);
    await vi.waitFor(() => {
      expect(screen.getByText("Thành công")).toBeInTheDocument();
    });

    unmount();
    vi.advanceTimersByTime(500);
    expect(closePersonaModal).not.toHaveBeenCalled();
  });

  it("TC-GEM-07(d) / NP-05: standalone page (inModal=false) with null conversationId keeps canApply=false even if store has ensureConversationId", async () => {
    const ensureConversationId = vi.fn().mockResolvedValue("conv-should-not-create");
    usePersonaStore.setState({ contextConversationId: null });
    setPersonaEnsureConversationId(ensureConversationId);

    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: { personas: [SAMPLE_PERSONA] } }),
    }) as unknown as typeof fetch;

    render(<PersonaManager inModal={false} />);

    expect(await screen.findByRole("button", { name: "Xem trước" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Dùng" })).toBeNull();
    expect(screen.getByText("Mở từ một cuộc trò chuyện để áp dụng.")).toBeInTheDocument();
    expect(ensureConversationId).not.toHaveBeenCalled();
  });

  it("TC-W3-11 (A6-03, A6-11): displays contextPersonaName instead of raw UUID slice and marks status banner role='status'", async () => {
    usePersonaStore.setState({
      contextConversationId: "12345678-abcd-ef00-1111-222233334444",
      contextPersonaName: "Mentor Persona",
    });

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { personas: [SAMPLE_PERSONA] } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true }),
      }) as unknown as typeof fetch;

    render(<PersonaManager inModal={true} />);

    expect(await screen.findByText("Persona đang dùng: Mentor Persona")).toBeInTheDocument();
    expect(screen.queryByText(/12345678/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Dùng" }));
    const statusBanner = await screen.findByRole("status");
    expect(statusBanner).toHaveAttribute("aria-live", "polite");
  });
});
