import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import RankConfigManager from "./RankConfigManager";

vi.mock("@/app/features/chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "en",
    t: (key: string) => key,
  }),
}));

vi.mock("@/lib/store/toastStore", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
  },
}));

describe("RankConfigManager (Tier B quotas & read-only not_whitelisted)", () => {
  const mockConfigs = [
    {
      rank: "not_whitelisted",
      daily_message_limit: 0,
      max_file_size_mb: 0,
      daily_dictation_minutes: 0,
      daily_live_1_minutes: 0,
      daily_live_duplex_minutes: 0,
      features: { web_search: false, unlimited_gems: false },
      allowed_models: [],
    },
    {
      rank: "basic",
      daily_message_limit: 100,
      max_file_size_mb: 10,
      daily_dictation_minutes: 10,
      daily_live_1_minutes: 5,
      daily_live_duplex_minutes: 0,
      features: { web_search: true, unlimited_gems: true, live_voice: true, live_video: false },
      allowed_models: ["openai/gpt-oss-120b"],
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ success: true, data: { configs: mockConfigs } }),
      })
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("TC-REM-M06 (a): renders Tier B inputs, forces not_whitelisted features unchecked & read-only, and saves PATCH", async () => {
    render(<RankConfigManager />);

    const basicLive1Input = (await screen.findByLabelText("adminLive1Minutes", {
      selector: "#rank-basic-daily_live_1_minutes",
    })) as HTMLInputElement;
    expect(basicLive1Input.value).toBe("5");
    expect(globalThis.fetch).toHaveBeenCalledWith("/api/admin/rank-configs", { cache: "no-store" });

    const basicMaxBatch = screen.getByLabelText("adminImageBatchMaxSize", {
      selector: "#rank-basic-max-batch-size",
    }) as HTMLInputElement;
    expect(basicMaxBatch.value).toBe("2");
    fireEvent.change(basicMaxBatch, { target: { value: "3" } });

    const basicBatch3Quota = screen.getByLabelText("adminImageBatchQuotaPerDay", {
      selector: "#rank-basic-batch-quota-3",
    }) as HTMLInputElement;
    expect(basicBatch3Quota.value).toBe("10");
    fireEvent.change(basicBatch3Quota, { target: { value: "6" } });

    const nwMaxBatch = screen.getByLabelText("adminImageBatchMaxSize", {
      selector: "#rank-not_whitelisted-max-batch-size",
    }) as HTMLInputElement;
    expect(nwMaxBatch.disabled).toBe(true);

    const nwLive1Input = screen.getByLabelText("adminLive1Minutes", {
      selector: "#rank-not_whitelisted-daily_live_1_minutes",
    }) as HTMLInputElement;
    expect(nwLive1Input.disabled).toBe(true);
    expect(screen.getByText("adminReadOnlyNotWhitelisted")).toBeInTheDocument();

    // Even when DB record omits live_voice, not_whitelisted live_voice checkbox must be unchecked & disabled
    const liveVoiceCheckboxes = screen.getAllByRole("checkbox", {
      name: "adminLiveVoiceFlag",
    }) as HTMLInputElement[];
    expect(liveVoiceCheckboxes[0].checked).toBe(false);
    expect(liveVoiceCheckboxes[0].disabled).toBe(true);
    expect(liveVoiceCheckboxes[1].checked).toBe(true);

    fireEvent.change(basicLive1Input, { target: { value: "12" } });

    const saveBtn = screen.getByRole("button", { name: "saveChanges" });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        "/api/admin/rank-configs",
        expect.objectContaining({ method: "PATCH" })
      );
    });
    const patchCall = vi
      .mocked(globalThis.fetch)
      .mock.calls.find((call) => call[1]?.method === "PATCH");
    const parsedBody = JSON.parse(String(patchCall?.[1]?.body ?? "{}"));
    expect(parsedBody.configs[1].image_batch_limits).toEqual({
      maxBatchSize: 3,
      quotas: { 2: 10, 3: 6 },
    });
  });

  it("reports onDirtyChange, supports Discard Changes, and renders translated rank title in RankModelsModal", async () => {
    const onDirtyChange = vi.fn();
    render(<RankConfigManager onDirtyChange={onDirtyChange} />);

    const basicLive1Input = (await screen.findByLabelText("adminLive1Minutes", {
      selector: "#rank-basic-daily_live_1_minutes",
    })) as HTMLInputElement;
    fireEvent.change(basicLive1Input, { target: { value: "22" } });

    await waitFor(() => expect(onDirtyChange).toHaveBeenCalledWith(true));
    expect(screen.getByText("adminUnsavedChangesHint")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /adminDiscardChanges/ }));
    expect(basicLive1Input.value).toBe("5");
    await waitFor(() => expect(onDirtyChange).toHaveBeenCalledWith(false));

    // Translated rank title inside card & models modal
    expect(screen.getByRole("heading", { name: "userNotWhitelisted" })).toBeInTheDocument();
    const configureButtons = screen.getAllByRole("button", { name: /configureModels/ });
    fireEvent.click(configureButtons[1]);
    expect(await screen.findByText("userBasic — models")).toBeInTheDocument();
  });
});
