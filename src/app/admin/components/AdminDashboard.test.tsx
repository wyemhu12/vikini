import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import React from "react";
import AdminDashboard from "./AdminDashboard";
import AuditLogViewer from "./AuditLogViewer";
import UserManager from "./UserManager";
import { useLanguageStore } from "@/lib/store/languageStore";

const mockToastError = vi.fn();
const mockToastSuccess = vi.fn();
const mockConfirm = vi.fn(async (..._args: unknown[]) => true);

vi.mock("@/lib/store/toastStore", () => ({
  toast: {
    error: (...args: unknown[]) => mockToastError(...args),
    success: (...args: unknown[]) => mockToastSuccess(...args),
  },
}));

vi.mock("@/lib/store/confirmStore", () => ({
  confirm: (...args: unknown[]) => mockConfirm(...args),
}));

vi.mock("@/app/features/chat/hooks/useTheme", () => ({
  useTheme: () => ({
    family: "vikini",
    mode: "dark",
    setFamily: vi.fn(),
    setMode: vi.fn(),
    toggleMode: vi.fn(),
  }),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

describe("AdminDashboard, UserManager & AuditLogViewer", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    useLanguageStore.setState({ language: "vi" });
    window.history.replaceState(null, "", "/admin");
  });

  afterEach(() => {
    global.fetch = originalFetch;
    window.history.replaceState(null, "", "/admin");
  });

  it("renders single responsive role='tablist' with 6 tabs, fetches /api/admin/stats once on default mount, and displays pending badge (TC-11)", async () => {
    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url === "/api/admin/stats") {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              users: {
                total: 10,
                active: 9,
                blocked: 1,
                byRank: { admin: 1, pro: 2, basic: 4, not_whitelisted: 3 },
              },
              conversations: { total: 20, today: 2 },
              messages: { today: 50 },
              byokUsers: 1,
              liveUsageToday: {
                dictationSeconds: 60,
                live1Seconds: 0,
                liveDuplexSeconds: 0,
                totalSeconds: 60,
                activeUsers: 1,
              },
              dailySeries: [{ date: "2026-12-19", conversations: 2, messages: 50, newUsers: 1 }],
            },
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          data: { users: [], pagination: { total: 0, limit: 25, offset: 0, hasMore: false } },
        }),
      };
    }) as unknown as typeof fetch;

    const { container } = render(<AdminDashboard currentUserId="admin-1" />);

    expect(container.firstElementChild?.className).toContain("bg-(--bg)");
    const tablists = screen.getAllByRole("tablist");
    expect(tablists).toHaveLength(1);
    expect(tablists[0].className).toContain("overflow-x-auto");
    expect(screen.getAllByRole("tab")).toHaveLength(6);

    const vnBtn = screen.getByRole("button", { name: "VN" });
    expect(vnBtn).toHaveAttribute("aria-pressed", "true");
    expect(vnBtn.className).toContain("bg-(--soft)");
    expect(vnBtn.className).toContain("text-(--accent)");

    // Pending badge synced from StatisticsOverview callback (no double-fetch!)
    expect(await screen.findByLabelText("3 chờ duyệt")).toBeInTheDocument();
    const statsCalls = vi
      .mocked(global.fetch)
      .mock.calls.filter(([u]) => String(u) === "/api/admin/stats");
    expect(statsCalls).toHaveLength(1);
  });

  it("hydrates ?tab=users directly without firing a 1-frame /api/admin/stats request and updates URL on switch", async () => {
    window.history.replaceState(null, "", "/admin?tab=users");
    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes("/api/admin/users")) {
        return {
          ok: true,
          json: async () => ({
            data: { users: [], pagination: { total: 2, limit: 25, offset: 0, hasMore: false } },
          }),
        };
      }
      return { ok: true, json: async () => ({}) };
    }) as unknown as typeof fetch;

    render(<AdminDashboard currentUserId="admin-1" />);

    await waitFor(() => {
      expect(screen.getByRole("tab", { name: /Người dùng/ })).toHaveAttribute(
        "aria-selected",
        "true"
      );
    });

    const statsCalls = vi
      .mocked(global.fetch)
      .mock.calls.filter(([u]) => String(u) === "/api/admin/stats");
    expect(statsCalls).toHaveLength(0);

    fireEvent.click(screen.getByRole("tab", { name: "Nhật ký" }));
    expect(window.location.search).toContain("tab=audit");
  });

  it("UserManager shows Skeleton, Inline Error + Retry, and opens Sheet drawer with toast.error on detail failure", async () => {
    let userCalls = 0;
    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.startsWith("/api/admin/users")) {
        userCalls += 1;
        if (userCalls === 1) {
          return { ok: false, status: 500, json: async () => ({}) };
        }
        return {
          ok: true,
          json: async () => ({
            data: {
              users: [
                {
                  id: "u-2",
                  email: "alice@example.com",
                  rank: "pro",
                  is_blocked: false,
                  created_at: "2026-01-01T00:00:00Z",
                },
              ],
              pagination: { total: 1, limit: 25, offset: 0, hasMore: false },
            },
          }),
        };
      }
      if (url.startsWith("/api/admin/stats")) {
        return { ok: false, status: 500, json: async () => ({}) };
      }
      return { ok: true, json: async () => ({}) };
    }) as unknown as typeof fetch;

    render(<UserManager currentUserId="admin-1" />);

    expect(screen.getByRole("status")).toBeInTheDocument();

    const alert = await screen.findByRole("alert");
    expect(alert).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));

    const emailBtn = await screen.findByRole("button", { name: "alice@example.com" });
    expect(screen.getByRole("button", { name: "Chọn tất cả người dùng" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    expect(
      screen.getByRole("button", { name: "Chọn người dùng: alice@example.com" })
    ).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(emailBtn);
    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(mockToastError).toHaveBeenCalledWith("Không thể tải chi tiết người dùng");
    });
  });

  it("AuditLogViewer renders bilingual labels, detail chips, raw JSON toggle, and Error Retry", async () => {
    let calls = 0;
    global.fetch = vi.fn().mockImplementation(async () => {
      calls += 1;
      if (calls === 1) {
        return { ok: false, status: 500, json: async () => ({}) };
      }
      return {
        ok: true,
        json: async () => ({
          data: {
            tableExists: true,
            logs: [
              {
                id: "log-1",
                action: "DELETE_USER",
                admin_id: "a1",
                admin_email: "admin@vikini.app",
                target_id: "u2",
                target_email: "alice@example.com",
                details: { previousRank: "basic" },
                created_at: "2026-01-02T00:00:00Z",
              },
            ],
            pagination: { total: 1, limit: 30, offset: 0, hasMore: false },
          },
        }),
      };
    }) as unknown as typeof fetch;

    render(<AuditLogViewer />);
    await screen.findByRole("alert");

    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByText("Gỡ người dùng")).toBeInTheDocument();
    expect(screen.getByText("Cũ: basic")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Xem JSON" }));
    expect(screen.getByRole("button", { name: "Ẩn JSON" })).toBeInTheDocument();
  });
});
