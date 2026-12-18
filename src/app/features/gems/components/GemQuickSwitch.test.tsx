// src/app/features/gems/components/GemQuickSwitch.test.tsx
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import GemQuickSwitch from "./GemQuickSwitch";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => {
      const dict: Record<string, string> = {
        gemChip: "Gem",
        selectGem: "Chọn GEM",
        gemNoneFound: "Chưa có Gem nào",
        gemRemove: "Gỡ Gem",
        gemApplyFailed: "Không thể áp dụng Gem",
        gemLoadFailed: "Không thể tải danh sách Gem",
        manageGems: "Quản lý Gems",
      };
      return dict[key] ?? key;
    },
    langs: ["vi", "en"] as const,
  }),
}));

const stableGemStore = { openGemModal: vi.fn(), triggerGemApplied: vi.fn() };
vi.mock("../stores/useGemStore", () => ({
  useGemStore: (selector?: (s: typeof stableGemStore) => unknown) =>
    selector ? selector(stableGemStore) : stableGemStore,
}));

const mockToastError = vi.fn();
const mockLoggerError = vi.fn();
vi.mock("@/lib/store/toastStore", () => ({
  toast: { error: (msg: string) => mockToastError(msg), success: vi.fn(), info: vi.fn() },
}));
vi.mock("@/lib/utils/logger", () => ({
  logger: { error: (...args: unknown[]) => mockLoggerError(...args), warn: vi.fn(), info: vi.fn() },
}));

vi.mock("@/components/ui/DynamicIcon", () => ({
  DynamicIcon: () => <svg data-testid="gem-icon" />,
}));

describe("GemQuickSwitch trigger (TC-17)", () => {
  it("prefixes the active gem name with 'Gem:'", () => {
    render(<GemQuickSwitch currentGem={{ name: "Kỹ sư Next.js" }} conversationId="c1" />);
    const trigger = screen.getByRole("button", { name: "Gem: Kỹ sư Next.js" });
    expect(trigger).not.toHaveAttribute("aria-pressed");
    expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
    expect(trigger.className).not.toContain("uppercase");
  });

  it("shows the plain 'Gem' label when no gem is applied", () => {
    render(<GemQuickSwitch currentGem={null} conversationId="c1" />);
    expect(screen.getByRole("button", { name: "Gem" })).toBeInTheDocument();
  });

  it("drops the prefix when showPrefix is false", () => {
    render(
      <GemQuickSwitch
        currentGem={{ name: "Kỹ sư Next.js" }}
        conversationId="c1"
        showPrefix={false}
      />
    );
    expect(screen.getByRole("button", { name: "Kỹ sư Next.js" })).toBeInTheDocument();
  });
});

describe("GemQuickSwitch translations and error feedback (3D TC-05, TC-06)", () => {
  const originalFetch = global.fetch;
  beforeEach(() => {
    mockToastError.mockClear();
    mockLoggerError.mockClear();
    stableGemStore.openGemModal.mockClear();
    stableGemStore.triggerGemApplied.mockClear();
  });
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("shows translated empty and remove labels", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({ gems: [] }) }) as unknown as typeof fetch;
    render(<GemQuickSwitch currentGem={null} conversationId="c1" />);
    fireEvent.click(screen.getByRole("button", { name: "Gem" }));
    expect(await screen.findByText("Chưa có Gem nào")).toBeInTheDocument();
    expect(screen.queryByText(/No GEMs found/)).toBeNull();
  });

  it("offers a translated remove action when a gem is applied", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ gems: [{ id: "g1", name: "Coder", icon: null }] }),
    }) as unknown as typeof fetch;
    render(<GemQuickSwitch currentGem={{ name: "Coder" }} conversationId="c1" />);
    fireEvent.click(screen.getByRole("button", { name: "Gem: Coder" }));
    expect(await screen.findByRole("button", { name: "Gỡ Gem" })).toBeInTheDocument();
  });

  it("logs and toasts when loading gems fails", async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error("network")) as unknown as typeof fetch;
    render(<GemQuickSwitch currentGem={null} conversationId="c1" />);
    fireEvent.click(screen.getByRole("button", { name: "Gem" }));
    await waitFor(() => expect(mockToastError).toHaveBeenCalledWith("Không thể tải danh sách Gem"));
    expect(mockLoggerError).toHaveBeenCalledTimes(1);
  });

  it("treats a non-ok response as a load failure", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({}),
    }) as unknown as typeof fetch;
    render(<GemQuickSwitch currentGem={null} conversationId="c1" />);
    fireEvent.click(screen.getByRole("button", { name: "Gem" }));
    await waitFor(() => expect(mockToastError).toHaveBeenCalledWith("Không thể tải danh sách Gem"));
  });

  it("toasts a translated message when applying a gem fails", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ gems: [{ id: "g1", name: "Coder", icon: null }] }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({}),
      }) as unknown as typeof fetch;
    render(<GemQuickSwitch currentGem={null} conversationId="c1" />);
    fireEvent.click(screen.getByRole("button", { name: "Gem" }));
    fireEvent.click(await screen.findByRole("button", { name: "Coder" }));
    await waitFor(() => expect(mockToastError).toHaveBeenCalledWith("Không thể áp dụng Gem"));
  });

  it("sets type='button' on every button inside PopoverContent and does not refetch on rerender (TC-6E-01)", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ gems: [{ id: "g1", name: "Coder", icon: null }] }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const { rerender } = render(
      <GemQuickSwitch currentGem={{ name: "Coder" }} conversationId="c1" />
    );
    fireEvent.click(screen.getByRole("button", { name: "Gem: Coder" }));
    await screen.findByRole("button", { name: "Coder" });

    const dialog = screen.getByRole("dialog");
    const buttons = dialog.querySelectorAll("button");
    expect(buttons.length).toBeGreaterThanOrEqual(3);
    buttons.forEach((btn) => {
      expect(btn).toHaveAttribute("type", "button");
    });

    rerender(<GemQuickSwitch currentGem={{ name: "Coder" }} conversationId="c1" />);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("TC-GEM-06(a) / NP-04: creates a draft conversation on Landing, prevents double-click duplicate PATCH, and applies gem", async () => {
    let resolveDraft!: (id: string) => void;
    const ensureConversationId = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveDraft = resolve;
        })
    );
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ gems: [{ id: "g1", name: "Coder", icon: "Code", color: "#fff" }] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true }),
      });
    global.fetch = fetchMock as unknown as typeof fetch;

    render(
      <GemQuickSwitch
        currentGem={null}
        conversationId={null}
        ensureConversationId={ensureConversationId}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Gem" }));
    const itemBtn = await screen.findByRole("button", { name: "Coder" });

    // Rapid double-click while draft creation is still pending
    fireEvent.click(itemBtn);
    fireEvent.click(itemBtn);

    expect(ensureConversationId).toHaveBeenCalledTimes(1);

    resolveDraft("c-draft");
    await waitFor(() =>
      expect(stableGemStore.triggerGemApplied).toHaveBeenCalledWith("c-draft", {
        name: "Coder",
        icon: "Code",
        color: "#fff",
      })
    );

    const patchCalls = fetchMock.mock.calls.filter(
      ([url, init]) => url === "/api/conversations" && (init as RequestInit)?.method === "PATCH"
    );
    expect(patchCalls).toHaveLength(1);
    expect(JSON.parse(patchCalls[0][1].body as string)).toEqual({ id: "c-draft", gemId: "g1" });
  });

  it("TC-GEM-06(b,c,e) / NP-04: handles draft errors, silences AbortError, warns when context missing, and skips draft on null clear", async () => {
    // 1. Draft creation fails with normal Error -> logs + toasts
    const failDraft = vi.fn().mockRejectedValueOnce(new Error("Draft failed"));
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ gems: [{ id: "g1", name: "Coder", icon: null }] }),
    }) as unknown as typeof fetch;

    const { unmount } = render(
      <GemQuickSwitch currentGem={null} conversationId={null} ensureConversationId={failDraft} />
    );
    fireEvent.click(screen.getByRole("button", { name: "Gem" }));
    fireEvent.click(await screen.findByRole("button", { name: "Coder" }));
    await waitFor(() => expect(mockToastError).toHaveBeenCalledWith("Không thể áp dụng Gem"));
    expect(mockLoggerError).toHaveBeenCalledTimes(1);
    unmount();

    // 2. Draft creation cancelled by navigation (AbortError) -> NO error toast or error log
    mockToastError.mockClear();
    mockLoggerError.mockClear();
    const abortDraft = vi
      .fn()
      .mockRejectedValueOnce(new DOMException("Draft creation cancelled", "AbortError"));
    const { unmount: unmount2 } = render(
      <GemQuickSwitch currentGem={null} conversationId={null} ensureConversationId={abortDraft} />
    );
    fireEvent.click(screen.getByRole("button", { name: "Gem" }));
    fireEvent.click(await screen.findByRole("button", { name: "Coder" }));
    await waitFor(() => expect(abortDraft).toHaveBeenCalledTimes(1));
    expect(mockToastError).not.toHaveBeenCalled();
    expect(mockLoggerError).not.toHaveBeenCalled();
    unmount2();

    // 3. Missing both conversationId and ensureConversationId -> logs + toasts, no PATCH
    mockToastError.mockClear();
    mockLoggerError.mockClear();
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ gems: [{ id: "g1", name: "Coder", icon: null }] }),
    });
    global.fetch = fetchSpy as unknown as typeof fetch;
    const { unmount: unmount3 } = render(
      <GemQuickSwitch currentGem={null} conversationId={null} />
    );
    fireEvent.click(screen.getByRole("button", { name: "Gem" }));
    fireEvent.click(await screen.findByRole("button", { name: "Coder" }));
    expect(mockLoggerError).toHaveBeenCalledTimes(1);
    expect(mockToastError).toHaveBeenCalledWith("Không thể áp dụng Gem");
    expect(fetchSpy).toHaveBeenCalledTimes(1); // Only GET /api/gems
    unmount3();

    // 4. Clearing gem (gemId === null) when conversationId === null -> NEVER calls ensureConversationId
    const unusedDraft = vi.fn();
    render(
      <GemQuickSwitch
        currentGem={{ name: "Coder" }}
        conversationId={null}
        ensureConversationId={unusedDraft}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Gem: Coder" }));
    fireEvent.click(await screen.findByRole("button", { name: "Gỡ Gem" }));
    expect(unusedDraft).not.toHaveBeenCalled();
  });

  it("TC-GEM-06(d): calls onBeforeOpenModal BEFORE openGemModal(conversationId) for both active chat and Landing", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ gems: [] }),
    }) as unknown as typeof fetch;

    const callOrder: string[] = [];
    const onBeforeOpenModal = vi.fn(() => callOrder.push("before"));
    stableGemStore.openGemModal.mockImplementation((id: string | null) => {
      callOrder.push(`open:${String(id)}`);
    });

    const { rerender } = render(
      <GemQuickSwitch currentGem={null} conversationId="c1" onBeforeOpenModal={onBeforeOpenModal} />
    );
    fireEvent.click(screen.getByRole("button", { name: "Gem" }));
    fireEvent.click(await screen.findByRole("button", { name: "Quản lý Gems" }));
    expect(callOrder).toEqual(["before", "open:c1"]);

    callOrder.length = 0;
    rerender(
      <GemQuickSwitch
        currentGem={null}
        conversationId={null}
        onBeforeOpenModal={onBeforeOpenModal}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Gem" }));
    fireEvent.click(await screen.findByRole("button", { name: "Quản lý Gems" }));
    expect(callOrder).toEqual(["before", "open:null"]);
  });

  it("TC-W3-11 (A6-03, A6-11): renders SVG icon inside Gỡ Gem button and passes currentGem.name to openGemModal", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ gems: [{ id: "g1", name: "Coder", icon: null, color: null }] }),
    }) as unknown as typeof fetch;

    render(<GemQuickSwitch currentGem={{ name: "Coder" }} conversationId="c1" />);
    fireEvent.click(screen.getByRole("button", { name: "Gem: Coder" }));

    const removeBtn = await screen.findByRole("button", { name: "Gỡ Gem" });
    expect(removeBtn.querySelector("svg")).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Quản lý Gems" }));
    expect(stableGemStore.openGemModal).toHaveBeenCalledWith("c1", "Coder");
  });
});
