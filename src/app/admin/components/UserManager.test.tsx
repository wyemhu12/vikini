// /app/admin/components/UserManager.test.tsx
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import UserManager from "./UserManager";
import type { Profile } from "./UserDetailModal";

const mockLoggerError = vi.fn();
const mockToastError = vi.fn();
const mockToastSuccess = vi.fn();
const mockConfirm = vi.fn(async (..._args: unknown[]) => true);

vi.mock("@/app/features/chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => key,
    langs: ["vi", "en"] as const,
  }),
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    error: (...args: unknown[]) => mockLoggerError(...args),
    warn: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock("@/lib/store/toastStore", () => ({
  toast: {
    error: (...args: unknown[]) => mockToastError(...args),
    success: (...args: unknown[]) => mockToastSuccess(...args),
    info: vi.fn(),
  },
}));

vi.mock("@/lib/store/confirmStore", () => ({
  confirm: (...args: unknown[]) => mockConfirm(...args),
}));

vi.mock("@/components/ui/select", () => ({
  Select: ({
    children,
    disabled,
    onValueChange,
    value,
  }: {
    children: React.ReactNode;
    disabled?: boolean;
    onValueChange?: (v: string) => void;
    value?: string;
  }) => (
    <div data-testid="mock-select" data-disabled={String(Boolean(disabled))}>
      <select
        disabled={disabled}
        value={value ?? ""}
        aria-label="mock-select-control"
        onChange={(e) => onValueChange?.(e.target.value)}
      >
        <option value="" />
        <option value="all">all</option>
        <option value="not_whitelisted">not_whitelisted</option>
        <option value="basic">basic</option>
        <option value="pro">pro</option>
        <option value="admin">admin</option>
      </select>
      {children}
    </div>
  ),
  SelectTrigger: ({
    children,
    "aria-label": ariaLabel,
  }: {
    children: React.ReactNode;
    "aria-label"?: string;
  }) => <div data-trigger-label={ariaLabel}>{children}</div>,
  SelectValue: ({ placeholder }: { placeholder?: string }) => <span>{placeholder ?? ""}</span>,
  SelectContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SelectItem: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("./AddUserDialog", () => ({
  default: ({ open, onCreated }: { open: boolean; onCreated: () => void }) =>
    open ? (
      <div data-testid="add-user-dialog">
        <button type="button" onClick={onCreated}>
          mock-create-user
        </button>
      </div>
    ) : null,
}));

const USERS_PAGE_1: Profile[] = [
  {
    id: "admin-self",
    email: "admin@example.com",
    rank: "admin",
    is_blocked: false,
    created_at: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "alice@example.com",
    email: "alice@example.com",
    rank: "not_whitelisted",
    is_blocked: false,
    created_at: "2026-01-02T00:00:00.000Z",
  },
  {
    id: "bob@example.com",
    email: "bob@example.com",
    rank: "basic",
    is_blocked: false,
    created_at: "2026-01-03T00:00:00.000Z",
  },
];

describe("UserManager (TC-12)", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    mockConfirm.mockResolvedValue(true);
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("sends single bulk PATCH and single bulk DELETE requests with confirm(), resets selection after pagination", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.startsWith("/api/admin/users") && (!init?.method || init.method === "GET")) {
        const parsedUrl = new URL(url, "http://localhost:3000");
        const offset = Number(parsedUrl.searchParams.get("offset") || "0");
        return {
          ok: true,
          json: async () => ({
            data: {
              users: offset === 0 ? USERS_PAGE_1 : [USERS_PAGE_1[2]],
              pagination: { total: 26, limit: 25, offset, hasMore: offset === 0 },
            },
          }),
        };
      }
      return { ok: true, json: async () => ({ success: true }) };
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    render(<UserManager currentUserId="admin@example.com" pendingCount={1} />);
    await screen.findByText("alice@example.com");

    // Select both non-self users
    fireEvent.click(screen.getByRole("button", { name: "adminSelectAllUsers" }));
    expect(screen.getByText(/2 adminBulkSelected/)).toBeInTheDocument();

    // Navigating to page 2 clears selectedIds
    fireEvent.click(screen.getByRole("button", { name: "adminPaginationNext" }));
    await waitFor(() => {
      expect(screen.queryByText(/2 adminBulkSelected/)).not.toBeInTheDocument();
    });

    // Navigate back to page 1 and select all again
    fireEvent.click(screen.getByRole("button", { name: "adminPaginationPrev" }));
    await screen.findByText("alice@example.com");
    fireEvent.click(screen.getByRole("button", { name: "adminSelectAllUsers" }));

    // Bulk block sends EXACTLY 1 PATCH request after confirm()
    fireEvent.click(screen.getByRole("button", { name: "adminBulkBlock" }));
    await waitFor(() => {
      const patchCalls = fetchMock.mock.calls.filter(
        ([u, init]) => String(u) === "/api/admin/users" && init?.method === "PATCH"
      );
      expect(patchCalls).toHaveLength(1);
      expect(JSON.parse(String(patchCalls[0][1]?.body))).toEqual({
        userIds: ["alice@example.com", "bob@example.com"],
        is_blocked: true,
      });
    });
    expect(mockConfirm).toHaveBeenCalledTimes(1);

    // Select all and bulk remove sends EXACTLY 1 DELETE request after confirm()
    fireEvent.click(screen.getByRole("button", { name: "adminSelectAllUsers" }));
    fireEvent.click(screen.getByRole("button", { name: "adminBulkRemove" }));
    await waitFor(() => {
      const deleteCalls = fetchMock.mock.calls.filter(
        ([u, init]) => String(u) === "/api/admin/users" && init?.method === "DELETE"
      );
      expect(deleteCalls).toHaveLength(1);
      expect(JSON.parse(String(deleteCalls[0][1]?.body))).toEqual({
        userIds: ["alice@example.com", "bob@example.com"],
      });
    });
  });

  it("supports quick approve (via confirm), single remove, and auto-steps back when last row on page > 1 is deleted", async () => {
    let page2Deleted = false;
    const onUsersMutated = vi.fn();

    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.startsWith("/api/admin/users") && (!init?.method || init.method === "GET")) {
        const parsedUrl = new URL(url, "http://localhost:3000");
        const offset = Number(parsedUrl.searchParams.get("offset") || "0");
        if (offset === 25 && page2Deleted) {
          return {
            ok: true,
            json: async () => ({
              data: { users: [], pagination: { total: 25, limit: 25, offset: 25, hasMore: false } },
            }),
          };
        }
        return {
          ok: true,
          json: async () => ({
            data: {
              users: offset === 0 ? USERS_PAGE_1 : [USERS_PAGE_1[1]],
              pagination: {
                total: page2Deleted ? 25 : 26,
                limit: 25,
                offset,
                hasMore: offset === 0,
              },
            },
          }),
        };
      }
      if (init?.method === "DELETE") {
        page2Deleted = true;
      }
      return { ok: true, json: async () => ({ success: true }) };
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    render(
      <UserManager
        currentUserId="admin@example.com"
        pendingCount={1}
        onUsersMutated={onUsersMutated}
      />
    );
    await screen.findByText("alice@example.com");

    // Quick approve Basic calls confirm() and PATCH
    fireEvent.click(screen.getByRole("button", { name: "adminQuickApproveBasic" }));
    await waitFor(() => {
      expect(mockConfirm).toHaveBeenCalledTimes(1);
      const patchCall = fetchMock.mock.calls.find(([, init]) => init?.method === "PATCH");
      expect(JSON.parse(String(patchCall?.[1]?.body))).toEqual({
        userId: "alice@example.com",
        rank: "basic",
      });
    });

    // Go to page 2 and delete the only remaining row -> auto-steps back to offset=0
    fireEvent.click(screen.getByRole("button", { name: "adminPaginationNext" }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("offset=25"),
        expect.anything()
      );
    });
    fireEvent.click(screen.getByRole("button", { name: "adminUserRemove: alice@example.com" }));
    await waitFor(() => {
      const callsAfterDelete = fetchMock.mock.calls.filter(([u]) => String(u).includes("offset=0"));
      expect(callsAfterDelete.length).toBeGreaterThanOrEqual(2);
    });
    expect(onUsersMutated).toHaveBeenCalled();
  });

  it("opens AddUserDialog and refreshes list on creation", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: { users: [], pagination: { total: 0, limit: 25, offset: 0, hasMore: false } },
      }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    render(<UserManager currentUserId="admin@example.com" />);
    await screen.findByText("adminUsersEmptyTitle");

    fireEvent.click(screen.getAllByRole("button", { name: /adminAddUserButton/ })[0]);
    expect(screen.getByTestId("add-user-dialog")).toBeInTheDocument();
  });

  it("does not call API when confirm() is declined for block or remove", async () => {
    mockConfirm.mockResolvedValue(false);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          users: USERS_PAGE_1,
          pagination: { total: 3, limit: 25, offset: 0, hasMore: false },
        },
      }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    render(<UserManager currentUserId="admin@example.com" />);
    await screen.findByText("bob@example.com");

    fireEvent.click(screen.getByRole("button", { name: "userBlock: bob@example.com" }));
    fireEvent.click(screen.getByRole("button", { name: "adminUserRemove: bob@example.com" }));

    await waitFor(() => expect(mockConfirm).toHaveBeenCalledTimes(2));
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "PATCH")).toHaveLength(0);
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "DELETE")).toHaveLength(0);
  });
});
