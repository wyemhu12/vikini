import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { FeaturesHubPage } from "./FeaturesHubPage";
import { translations } from "@/lib/utils/translations";
import {
  FEATURES_ONBOARDING_STORAGE_KEY,
  resetFeaturesOnboardingForTest,
} from "@/lib/features/hub/onboardingStorage";

const replaceMock = vi.fn();
const setLanguageMock = vi.fn();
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
    setLanguage: setLanguageMock,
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
    window.localStorage.clear();
    resetFeaturesOnboardingForTest();
    window.scrollTo = vi.fn();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("marks onboarding seen, exposes language switch only, hides Strata Local, and cycles hero arrows", async () => {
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
              hasByok: true,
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
                imageBatchLimits: { source: "rank_config", maxBatchSize: 2, quotas: { 2: 10 } },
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

    // Onboarding seen flag persisted on mount
    expect(window.localStorage.getItem(FEATURES_ONBOARDING_STORAGE_KEY)).toBe("1");

    // Excludes personal Strata Local LLM completely
    expect(screen.queryByText(/strata/i)).not.toBeInTheDocument();

    // Hero 1 Slide 2 describes real Side-by-Side Dual-Model Compare Chat
    const nextChatBtn = screen.getByRole("button", {
      name: `${translations.en.featuresLandingNextSlide} — ${translations.en.featGroupChatTitle}`,
    });
    fireEvent.click(nextChatBtn);
    await waitFor(() => {
      expect(screen.getByText(translations.en.slideChatModelsTitle)).toBeInTheDocument();
    });
    expect(screen.queryByText(/strata/i)).not.toBeInTheDocument();

    // Language switcher exists and toggles VI; no theme toggle exists
    const viBtn = screen.getByRole("button", { name: "VI" });
    fireEvent.click(viBtn);
    expect(setLanguageMock).toHaveBeenCalledWith("vi");
    expect(screen.queryByRole("button", { name: /theme|giao diện/i })).not.toBeInTheDocument();

    // Horizontal arrows advance sub-features inside Vikini Live hero
    expect(screen.getByText(translations.en.slideLiveDuplexTitle)).toBeInTheDocument();
    const nextLiveBtn = screen.getByRole("button", {
      name: `${translations.en.featuresLandingNextSlide} — ${translations.en.featGroupLiveTitle}`,
    });
    fireEvent.click(nextLiveBtn);

    await waitFor(() => {
      expect(screen.getByText(translations.en.slideLiveVisionTitle)).toBeInTheDocument();
    });

    // Switch to dynamic limits tab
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

  it("TC-HUB-INT: interactive visuals update aria-pressed, live_voice=false locks Live rows & video, and focus refetches limits", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          currentUser: {
            rank: "basic",
            dailyMessagesUsed: 1,
            hasByok: false,
            liveUsageToday: {
              utcDate: "2026-12-19",
              dictationSeconds: 0,
              live1Seconds: 0,
              liveDuplexSeconds: 0,
            },
          },
          ranks: [
            {
              rank: "basic",
              dailyMessageLimit: 50,
              maxFileSizeMb: 10,
              dailyDictationMinutes: 10,
              dailyLive1Minutes: 5,
              dailyLiveDuplexMinutes: 0,
              features: {
                web_search: true,
                unlimited_gems: true,
                live_voice: false,
                live_video: true,
              },
              imageBatchLimits: { source: "rank_config", maxBatchSize: 3, quotas: { 2: 8, 3: 2 } },
              allowedModels: [],
            },
          ],
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<FeaturesHubPage />);

    // Auto Router interactive scenario toggle
    const fastScenario = screen.getByRole("button", {
      name: translations.en.featuresRouterScenarioFastLabel,
    });
    expect(fastScenario).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(fastScenario);
    expect(fastScenario).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(translations.en.featuresRouterScenarioFastPrompt)).toBeInTheDocument();

    // No inaccurate 13+ or Code Mentor copy anywhere
    expect(screen.queryByText(/13\+/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Code Mentor/i)).not.toBeInTheDocument();
    expect(
      screen.getAllByText("12 Frontier Models", { exact: false }).length
    ).toBeGreaterThanOrEqual(1);

    // Switch to Limits tab and confirm live_voice=false locks Dictation, Live 1, Duplex & Video
    fireEvent.click(screen.getByRole("tab", { name: translations.en.featuresHubTabLimits }));
    await waitFor(() => {
      expect(screen.getByText("≤ 3")).toBeInTheDocument();
    });
    const disabledLabels = screen.getAllByText(translations.en.featuresHubDisabledValue);
    expect(disabledLabels.length).toBeGreaterThanOrEqual(5);

    // Manual refresh calls /api/features/limits with cache: "no-store"
    const initialCalls = fetchMock.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: translations.en.featuresHubRefreshLimits }));
    await waitFor(() => {
      expect(fetchMock.mock.calls.length).toBeGreaterThan(initialCalls);
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/features/limits", { cache: "no-store" });
  });

  it("switches Google Docs sources, Image Inpaint revisions, and RGBA SVG layers", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ success: true, data: { currentUser: null, ranks: [] } }),
      })
    );

    render(<FeaturesHubPage />);

    // Chat hero -> slide 3 (Google Docs interactive switcher)
    const nextChatBtn = screen.getByRole("button", {
      name: `${translations.en.featuresLandingNextSlide} — ${translations.en.featGroupChatTitle}`,
    });
    fireEvent.click(nextChatBtn);
    fireEvent.click(nextChatBtn);
    await waitFor(() => {
      expect(screen.getByText(translations.en.featuresDocsPreviewDocs)).toBeInTheDocument();
    });
    const sheetsBtn = screen.getByRole("button", { name: "Google Sheets (#gid)" });
    fireEvent.click(sheetsBtn);
    expect(sheetsBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(translations.en.featuresDocsPreviewSheets)).toBeInTheDocument();

    // Image Studio hero -> slide 2 (Inpaint real image revision swap)
    const nextImgBtn = screen.getByRole("button", {
      name: `${translations.en.featuresLandingNextSlide} — ${translations.en.featGroupImageTitle}`,
    });
    fireEvent.click(nextImgBtn);
    await waitFor(() => {
      expect(
        screen.getByRole("button", {
          name: (name) => name.includes(translations.en.featuresInpaintRev3Label),
        })
      ).toBeInTheDocument();
    });
    fireEvent.click(
      screen.getByRole("button", {
        name: (name) => name.includes(translations.en.featuresInpaintRev3Label),
      })
    );
    expect(
      screen.getByRole("img", { name: translations.en.featuresInpaintRev3Label })
    ).toHaveAttribute("src", "/features/inpaint-v3.png");

    // Image Studio hero -> slide 3 (RGBA backdrop & SVG layer visibility toggle)
    fireEvent.click(nextImgBtn);
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: translations.en.featuresRgbaBgLight })
      ).toBeInTheDocument();
    });
    const lightBgBtn = screen.getByRole("button", { name: translations.en.featuresRgbaBgLight });
    fireEvent.click(lightBgBtn);
    expect(lightBgBtn).toHaveAttribute("aria-pressed", "true");

    const textLayerBtn = screen.getByRole("button", {
      name: new RegExp(translations.en.featuresRgbaLayerText),
    });
    expect(textLayerBtn).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(textLayerBtn);
    expect(textLayerBtn).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByText("Vikini Studio")).not.toBeInTheDocument();
  });
});
