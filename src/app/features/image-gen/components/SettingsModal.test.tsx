import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { translations } from "@/lib/utils/translations";
import { LEGACY_BYOK_LOCAL_STORAGE_KEYS } from "@/lib/features/byok/byokHelpers";
import { useByokStore } from "@/lib/store/byokStore";
import { toast } from "@/lib/store/toastStore";
import SettingsModal from "./SettingsModal";

vi.mock("@/app/features/chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "en",
    t: (key: keyof typeof translations.en) => translations.en[key],
  }),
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
});
