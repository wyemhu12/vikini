// src/app/features/personas/components/PersonaQuickSwitch.test.tsx
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import PersonaQuickSwitch from "./PersonaQuickSwitch";

let mockLang: "vi" | "en" = "vi";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: mockLang,
    setLanguage: vi.fn(),
    t: (key: string) => {
      const dict: Record<string, string> = {
        personaChip: "Persona",
        selectPersona: "Chọn Persona",
        personaNoneFound: mockLang === "vi" ? "Chưa có Persona nào" : "No Personas found",
        personaRemove: "Gỡ Persona",
        personaLoadFailed: "Không thể tải danh sách Persona",
        personaApplyFailed: "Không thể áp dụng Persona",
        managePersonas: "Quản lý Persona",
      };
      return dict[key] ?? key;
    },
    langs: ["vi", "en"] as const,
  }),
}));

const stablePersonaStore = { openPersonaModal: vi.fn(), triggerPersonaApplied: vi.fn() };
vi.mock("../stores/usePersonaStore", () => ({
  usePersonaStore: (selector?: (s: typeof stablePersonaStore) => unknown) =>
    selector ? selector(stablePersonaStore) : stablePersonaStore,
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
  DynamicIcon: () => <svg data-testid="persona-icon" />,
}));

describe("PersonaQuickSwitch trigger (TC-18)", () => {
  it("prefixes the active persona name with 'Persona:'", () => {
    render(
      <PersonaQuickSwitch
        currentPersona={{ name: "Mentor", icon: null, color: null }}
        conversationId="c1"
      />
    );
    const trigger = screen.getByRole("button", { name: "Persona: Mentor" });
    expect(trigger).not.toHaveAttribute("aria-pressed");
    expect(trigger.className).not.toContain("uppercase");
  });

  it("shows the plain 'Persona' label when none is applied", () => {
    render(<PersonaQuickSwitch currentPersona={null} conversationId="c1" />);
    expect(screen.getByRole("button", { name: "Persona" })).toBeInTheDocument();
  });

  it("drops the prefix when showPrefix is false", () => {
    render(
      <PersonaQuickSwitch
        currentPersona={{ name: "Mentor", icon: null, color: null }}
        conversationId="c1"
        showPrefix={false}
      />
    );
    expect(screen.getByRole("button", { name: "Mentor" })).toBeInTheDocument();
  });
});

describe("PersonaQuickSwitch single-fetch guard & button types (TC-6E-01)", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    mockLang = "vi";
    mockToastError.mockClear();
    mockLoggerError.mockClear();
    stablePersonaStore.openPersonaModal.mockClear();
    stablePersonaStore.triggerPersonaApplied.mockClear();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("fetches /api/personas only once per opening when list is empty and does not refetch on language change", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ personas: [] }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const { rerender } = render(<PersonaQuickSwitch currentPersona={null} conversationId="c1" />);
    fireEvent.click(screen.getByRole("button", { name: "Persona" }));

    expect(await screen.findByText("Chưa có Persona nào")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    mockLang = "en";
    rerender(<PersonaQuickSwitch currentPersona={null} conversationId="c1" />);
    expect(await screen.findByText("No Personas found")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Closing and reopening allows a fresh retry
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Persona" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it("fires fetch and toast.error only once when /api/personas returns HTTP 500", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({}),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    render(<PersonaQuickSwitch currentPersona={null} conversationId="c1" />);
    fireEvent.click(screen.getByRole("button", { name: "Persona" }));

    await waitFor(() =>
      expect(mockToastError).toHaveBeenCalledWith("Không thể tải danh sách Persona")
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mockToastError).toHaveBeenCalledTimes(1);
  });

  it("sets type='button' on every button inside PopoverContent", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ personas: [{ id: "p1", name: "Mentor", icon: null, color: null }] }),
    }) as unknown as typeof fetch;

    render(
      <PersonaQuickSwitch
        currentPersona={{ name: "Mentor", icon: null, color: null }}
        conversationId="c1"
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Persona: Mentor" }));
    await screen.findByRole("button", { name: "Mentor" });

    const dialog = screen.getByRole("dialog");
    const buttons = dialog.querySelectorAll("button");
    expect(buttons.length).toBeGreaterThanOrEqual(3);
    buttons.forEach((btn) => {
      expect(btn).toHaveAttribute("type", "button");
    });
  });

  it("TC-GEM-06(a) / NP-04: creates a draft conversation on Landing, prevents double-click duplicate PATCH, and applies persona", async () => {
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
        json: async () => ({
          personas: [{ id: "p1", name: "Mentor", icon: "User", color: "#000" }],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true }),
      });
    global.fetch = fetchMock as unknown as typeof fetch;

    render(
      <PersonaQuickSwitch
        currentPersona={null}
        conversationId={null}
        ensureConversationId={ensureConversationId}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Persona" }));
    const itemBtn = await screen.findByRole("button", { name: "Mentor" });

    fireEvent.click(itemBtn);
    fireEvent.click(itemBtn);

    expect(ensureConversationId).toHaveBeenCalledTimes(1);

    resolveDraft("c-draft");
    await waitFor(() =>
      expect(stablePersonaStore.triggerPersonaApplied).toHaveBeenCalledWith("c-draft", {
        name: "Mentor",
        icon: "User",
        color: "#000",
      })
    );

    const patchCalls = fetchMock.mock.calls.filter(
      ([url, init]) => url === "/api/conversations" && (init as RequestInit)?.method === "PATCH"
    );
    expect(patchCalls).toHaveLength(1);
    expect(JSON.parse(patchCalls[0][1].body as string)).toEqual({
      id: "c-draft",
      personaId: "p1",
    });
  });

  it("TC-GEM-06(b,c,e) / NP-04: handles draft errors, silences AbortError, warns when context missing, and skips draft on null clear", async () => {
    const failDraft = vi.fn().mockRejectedValueOnce(new Error("Draft failed"));
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ personas: [{ id: "p1", name: "Mentor", icon: null, color: null }] }),
    }) as unknown as typeof fetch;

    const { unmount } = render(
      <PersonaQuickSwitch
        currentPersona={null}
        conversationId={null}
        ensureConversationId={failDraft}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Persona" }));
    fireEvent.click(await screen.findByRole("button", { name: "Mentor" }));
    await waitFor(() => expect(mockToastError).toHaveBeenCalledWith("Không thể áp dụng Persona"));
    expect(mockLoggerError).toHaveBeenCalledTimes(1);
    unmount();

    mockToastError.mockClear();
    mockLoggerError.mockClear();
    const abortDraft = vi
      .fn()
      .mockRejectedValueOnce(new DOMException("Draft creation cancelled", "AbortError"));
    const { unmount: unmount2 } = render(
      <PersonaQuickSwitch
        currentPersona={null}
        conversationId={null}
        ensureConversationId={abortDraft}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Persona" }));
    fireEvent.click(await screen.findByRole("button", { name: "Mentor" }));
    await waitFor(() => expect(abortDraft).toHaveBeenCalledTimes(1));
    expect(mockToastError).not.toHaveBeenCalled();
    expect(mockLoggerError).not.toHaveBeenCalled();
    unmount2();

    mockToastError.mockClear();
    mockLoggerError.mockClear();
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ personas: [{ id: "p1", name: "Mentor", icon: null, color: null }] }),
    });
    global.fetch = fetchSpy as unknown as typeof fetch;
    const { unmount: unmount3 } = render(
      <PersonaQuickSwitch currentPersona={null} conversationId={null} />
    );
    fireEvent.click(screen.getByRole("button", { name: "Persona" }));
    fireEvent.click(await screen.findByRole("button", { name: "Mentor" }));
    expect(mockLoggerError).toHaveBeenCalledTimes(1);
    expect(mockToastError).toHaveBeenCalledWith("Không thể áp dụng Persona");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    unmount3();

    const unusedDraft = vi.fn();
    render(
      <PersonaQuickSwitch
        currentPersona={{ name: "Mentor", icon: null, color: null }}
        conversationId={null}
        ensureConversationId={unusedDraft}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Persona: Mentor" }));
    fireEvent.click(await screen.findByRole("button", { name: "Gỡ Persona" }));
    expect(unusedDraft).not.toHaveBeenCalled();
  });

  it("TC-GEM-06(d): calls onBeforeOpenModal BEFORE openPersonaModal(conversationId) for both active chat and Landing", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ personas: [] }),
    }) as unknown as typeof fetch;

    const callOrder: string[] = [];
    const onBeforeOpenModal = vi.fn(() => callOrder.push("before"));
    stablePersonaStore.openPersonaModal.mockImplementation((id: string | null) => {
      callOrder.push(`open:${String(id)}`);
    });

    const { rerender } = render(
      <PersonaQuickSwitch
        currentPersona={null}
        conversationId="c1"
        onBeforeOpenModal={onBeforeOpenModal}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Persona" }));
    fireEvent.click(await screen.findByRole("button", { name: "Quản lý Persona" }));
    expect(callOrder).toEqual(["before", "open:c1"]);

    callOrder.length = 0;
    rerender(
      <PersonaQuickSwitch
        currentPersona={null}
        conversationId={null}
        onBeforeOpenModal={onBeforeOpenModal}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Persona" }));
    fireEvent.click(await screen.findByRole("button", { name: "Quản lý Persona" }));
    expect(callOrder).toEqual(["before", "open:null"]);
  });

  it("TC-W3-11 (A6-03): passes currentPersona.name to openPersonaModal", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ personas: [] }),
    }) as unknown as typeof fetch;

    render(
      <PersonaQuickSwitch
        currentPersona={{ name: "Mentor", icon: null, color: null }}
        conversationId="c1"
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Persona: Mentor" }));
    fireEvent.click(await screen.findByRole("button", { name: "Quản lý Persona" }));
    expect(stablePersonaStore.openPersonaModal).toHaveBeenCalledWith("c1", "Mentor");
  });
});
