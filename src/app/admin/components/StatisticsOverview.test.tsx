import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import StatisticsOverview from "./StatisticsOverview";

vi.mock("@/app/features/chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    t: (key: string) => key,
  }),
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
  },
}));

describe("StatisticsOverview", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("renders 8 KPI cards, notifies pending count, switches trend metric, and triggers pending filter callback", async () => {
    const onPendingCountChange = vi.fn();
    const onSelectPendingUsers = vi.fn();

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          users: {
            total: 40,
            active: 37,
            blocked: 3,
            byRank: { admin: 2, pro: 8, basic: 25, not_whitelisted: 5 },
          },
          conversations: { total: 120, today: 4 },
          messages: { today: 350 },
          byokUsers: 6,
          liveUsageToday: {
            dictationSeconds: 180,
            live1Seconds: 120,
            liveDuplexSeconds: 60,
            totalSeconds: 360,
            activeUsers: 2,
          },
          dailySeries: [
            { date: "2026-12-18", conversations: 3, messages: 120, newUsers: 2 },
            { date: "2026-12-19", conversations: 4, messages: 350, newUsers: 1 },
          ],
        },
      }),
    }) as unknown as typeof fetch;

    const { container } = render(
      <StatisticsOverview
        onPendingCountChange={onPendingCountChange}
        onSelectPendingUsers={onSelectPendingUsers}
      />
    );

    expect(await screen.findByText("adminStatsByokUsers")).toBeInTheDocument();
    expect(onPendingCountChange).toHaveBeenCalledWith(5);

    // Zero inline style attributes anywhere in the stats view
    expect(container.querySelectorAll("[style]").length).toBe(0);

    // Clicking pending KPI card navigates to pending approval queue
    fireEvent.click(screen.getByRole("button", { name: /adminStatsPending/ }));
    expect(onSelectPendingUsers).toHaveBeenCalledTimes(1);

    // Switching trend chart metric updates aria-pressed state
    const convMetricBtn = screen.getByRole("button", { name: "adminTrendMetricConversations" });
    fireEvent.click(convMetricBtn);
    await waitFor(() => expect(convMetricBtn).toHaveAttribute("aria-pressed", "true"));
  });

  it("shows error state and retries on failure", async () => {
    let calls = 0;
    global.fetch = vi.fn().mockImplementation(async () => {
      calls += 1;
      if (calls === 1) return { ok: false, status: 500, json: async () => ({}) };
      return {
        ok: true,
        json: async () => ({
          data: {
            users: {
              total: 1,
              active: 1,
              blocked: 0,
              byRank: { admin: 1, pro: 0, basic: 0, not_whitelisted: 0 },
            },
            conversations: { total: 0, today: 0 },
            messages: { today: 0 },
          },
        }),
      };
    }) as unknown as typeof fetch;

    render(<StatisticsOverview />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "tryAgain" }));
    expect(await screen.findByText("adminStatsTotal")).toBeInTheDocument();
  });
});
