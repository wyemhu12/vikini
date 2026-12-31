import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { translations } from "@/lib/utils/translations";
import { LEGACY_BYOK_LOCAL_STORAGE_KEYS } from "@/lib/core/byokHelpers";
import { useByokStore } from "@/lib/store/byokStore";
import { toast } from "@/lib/store/toastStore";
import SettingsModal from "./SettingsModal";

vi.mock("@/app/features/chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "en",
    t: (key: keyof typeof translations.en) => translations.en[key],
  }),
}));

const mockSignOut = vi.fn().mockResolvedValue(undefined);
vi.mock("next-auth/react", () => ({
  signOut: (...args: unknown[]) => mockSignOut(...args),
}));

vi.mock("@/lib/store/toastStore", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

describe("SettingsModal (TC-BYOK-08)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    useByokStore.setState({
      configured: false,
      keyHint: null,
      updatedAt: null,
      loaded: false,
      loading: false,
      error: null,
    });
  });

  it("forces status refresh on open, purges legacy localStorage, and renders masked hint", async () => {
    for (const k of LEGACY_BYOK_LOCAL_STORAGE_KEYS) {
      window.localStorage.setItem(k, "plaintext-old");
    }
    const fetchStatusSpy = vi.fn().mockImplementation(async () => {
      useByokStore.setState({
        configured: true,
        keyHint: "AIza...9x2Q",
        updatedAt: "2026-12-18T12:00:00.000Z",
        loaded: true,
        loading: false,
        error: null,
      });
      return { configured: true, keyHint: "AIza...9x2Q", updatedAt: "2026-12-18T12:00:00.000Z" };
    });
    useByokStore.setState({ fetchStatus: fetchStatusSpy });

    render(<SettingsModal open={true} onOpenChange={vi.fn()} />);

    await waitFor(() => {
      expect(fetchStatusSpy).toHaveBeenCalledWith({ force: true });
      expect(screen.getByText("AIza...9x2Q")).toBeInTheDocument();
      expect(screen.getByText(translations.en.studioByokConfiguredBadge)).toBeInTheDocument();
    });
    for (const k of LEGACY_BYOK_LOCAL_STORAGE_KEYS) {
      expect(window.localStorage.getItem(k)).toBeNull();
    }
  });

  it("rejects invalid format with toast.error and saves valid key via store without writing localStorage", async () => {
    const saveKeySpy = vi.fn().mockResolvedValue({
      configured: true,
      keyHint: "AIza...abcd",
      updatedAt: "2026-12-18T12:00:00.000Z",
    });
    const fetchStatusSpy = vi.fn().mockResolvedValue(null);
    const onOpenChange = vi.fn();
    const onKeySaved = vi.fn();

    useByokStore.setState({ fetchStatus: fetchStatusSpy, saveKey: saveKeySpy });
    render(<SettingsModal open={true} onOpenChange={onOpenChange} onKeySaved={onKeySaved} />);

    const input = screen.getByLabelText(translations.en.studioGeminiKey);
    fireEvent.change(input, { target: { value: "invalid-key" } });
    fireEvent.click(screen.getByRole("button", { name: translations.en.studioSaveSettings }));
    expect(toast.error).toHaveBeenCalledWith(translations.en.studioByokInvalidFormat);
    expect(saveKeySpy).not.toHaveBeenCalled();

    const validKey = "AIzaSyValidModalTestKey_1234567890abcd";
    fireEvent.change(input, { target: { value: validKey } });
    fireEvent.click(screen.getByRole("button", { name: translations.en.studioSaveSettings }));

    await waitFor(() => {
      expect(saveKeySpy).toHaveBeenCalledWith(validKey);
      expect(onKeySaved).toHaveBeenCalledOnce();
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
    expect(window.localStorage.getItem("vikini-gemini-key")).toBeNull();
  });

  it("renders error alert with retry button when vault status fails", () => {
    const fetchStatusSpy = vi.fn().mockResolvedValue(null);
    useByokStore.setState({
      fetchStatus: fetchStatusSpy,
      error: "Vault unreachable",
      loading: false,
      loaded: true,
    });

    render(<SettingsModal open={true} onOpenChange={vi.fn()} />);

    expect(screen.getByRole("alert")).toHaveTextContent("Vault unreachable");
    fireEvent.click(screen.getByRole("button", { name: translations.en.tryAgain }));
    expect(fetchStatusSpy).toHaveBeenCalledTimes(2);
  });

  it("D10-F02 & D10-F04: exports account JSON, links to /privacy & /terms, and requires typing DELETE to erase account and sign out", async () => {
    const fetchStatusSpy = vi.fn().mockResolvedValue(null);
    const resetSpy = vi.fn();
    useByokStore.setState({ fetchStatus: fetchStatusSpy, reset: resetSpy });

    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => "blob:mock-export");
    URL.revokeObjectURL = vi.fn();
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ success: true, data: { schemaVersion: "vikini.gdpr-export.v1" } }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { deleted: true } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    vi.stubGlobal("fetch", fetchMock);

    const onOpenChange = vi.fn();
    render(<SettingsModal open={true} onOpenChange={onOpenChange} />);

    // Legal links
    expect(screen.getByRole("link", { name: translations.en.legalPrivacyLink })).toHaveAttribute(
      "href",
      "/privacy"
    );
    expect(screen.getByRole("link", { name: translations.en.legalTermsLink })).toHaveAttribute(
      "href",
      "/terms"
    );

    // Export JSON
    fireEvent.click(screen.getByRole("button", { name: translations.en.dataPrivacyExportBtn }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith("/api/user/export", { cache: "no-store" });
      expect(toast.success).toHaveBeenCalledWith(translations.en.dataPrivacyExportSuccess);
    });

    // Delete account requires typing DELETE
    fireEvent.click(screen.getByRole("button", { name: translations.en.dataPrivacyDeleteBtn }));
    const confirmAction = await screen.findByRole("button", {
      name: translations.en.dataPrivacyDeleteAction,
    });
    expect(confirmAction).toBeDisabled();

    const confirmInput = screen.getByLabelText(translations.en.dataPrivacyDeleteConfirmLabel);
    fireEvent.change(confirmInput, { target: { value: "DELETE" } });
    expect(confirmAction).not.toBeDisabled();

    fireEvent.click(confirmAction);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/user/account",
        expect.objectContaining({
          method: "DELETE",
          body: JSON.stringify({ confirmText: "DELETE" }),
        })
      );
      expect(resetSpy).toHaveBeenCalledTimes(1);
      expect(mockSignOut).toHaveBeenCalledWith({ callbackUrl: "/auth/signin" });
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    clickSpy.mockRestore();
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    vi.unstubAllGlobals();
  });
});
