import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import AuditLogViewer from "./AuditLogViewer";

vi.mock("@/app/features/chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "en",
    t: (key: string) => key,
  }),
}));

describe("AuditLogViewer (D9-F03)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders ip_address badge and before->after diff chips", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          tableExists: true,
          pagination: { total: 1, limit: 30, offset: 0, hasMore: false },
          logs: [
            {
              id: "log-1",
              action: "UPDATE_USER_RANK",
              admin_id: "admin@test.com",
              admin_email: "admin@test.com",
              target_id: "user@test.com",
              target_email: "user@test.com",
              ip_address: "203.0.113.42",
              details: {
                before: { rank: "basic", is_blocked: false },
                after: { rank: "pro", is_blocked: false },
              },
              created_at: "2026-12-31T08:00:00Z",
            },
          ],
        },
      }),
    } as unknown as Response);

    render(<AuditLogViewer />);

    await waitFor(() => {
      expect(screen.getByText(/203\.0\.113\.42/)).toBeInTheDocument();
    });
    expect(screen.getByText("rank: basic → pro")).toBeInTheDocument();
  });
});
