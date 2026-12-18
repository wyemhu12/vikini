import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { FeaturesHubPage } from "./FeaturesHubPage";
import { translations } from "@/lib/utils/translations";

const replaceMock = vi.fn();
let currentTabParam: string | null = null;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock, push: vi.fn() }),
  useSearchParams: () => ({
    get: (k: string) => (k === "tab" ? currentTabParam : null),
  }),
}));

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
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    withContext: () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn() }),
  },
}));

vi.mock("@/app/features/image-gen/components/SettingsModal", () => ({
  default: () => null,
}));

describe("FeaturesHubPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    currentTabParam = null;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders 9 feature groups on overview tab and switches to dynamic limits tab", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            currentUser: {
              rank: "basic",
              dailyMessagesUsed: 3,
              liveUsageToday: {
                utcDate: "2026-12-17",
                dictationSeconds: 60,
                live1Seconds: 120,
                liveDuplexSeconds: 0,
              },
            },
            ranks: [
              {
                rank: "basic",
                dailyMessageLimit: 100,
                maxFileSizeMb: 10,
                dailyDictationMinutes: 10,
                dailyLive1Minutes: 14,
                dailyLiveDuplexMinutes: 0,
                features: {
                  web_search: true,
                  unlimited_gems: true,
                  live_voice: true,
                  live_video: false,
                },
                imageBatchLimits: { source: "system_constant", maxBatchSize: 2, quotas: { 2: 10 } },
                allowedModels: [
                  {
                    id: "gemini-4-hydrogen",
                    name: "Gemini 4 Hydrogen",
                    uiGroup: "Gemini",
                    contextWindow: 1000000,
                    priceTier: "standard",
                  },
                ],
              },
            ],
          },
        }),
      })
    );

    render(<FeaturesHubPage />);

    expect(screen.getByText(translations.en.featGroupLiveTitle)).toBeInTheDocument();
    expect(screen.getByText(translations.en.featGroupDictationTitle)).toBeInTheDocument();

    const limitsTab = screen.getByRole("tab", { name: translations.en.featuresHubTabLimits });
    fireEvent.click(limitsTab);

    expect(replaceMock).toHaveBeenCalledWith("/features?tab=limits", { scroll: false });
    await waitFor(() => {
      expect(screen.getByText("14 min/day")).toBeInTheDocument();
      expect(screen.getByText("Gemini 4 Hydrogen")).toBeInTheDocument();
    });
  });

  it("shows error state with retry button when /api/features/limits fails", async () => {
    currentTabParam = "limits";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        json: async () => ({ success: false, error: { message: "Server unavailable" } }),
      })
    );

    render(<FeaturesHubPage />);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Server unavailable");
      expect(screen.getByRole("button", { name: translations.en.tryAgain })).toBeInTheDocument();
    });
  });
});
