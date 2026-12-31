import { beforeEach, describe, expect, it, vi } from "vitest";
import { DatabaseError } from "@/lib/utils/errors";

const { mockInsert, mockAuditLogger, mockWarnLogger, mockErrorLogger } = vi.hoisted(() => ({
  mockInsert: vi.fn(),
  mockAuditLogger: vi.fn(),
  mockWarnLogger: vi.fn(),
  mockErrorLogger: vi.fn(),
}));

vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: () => ({
    from: () => ({
      insert: mockInsert,
    }),
  }),
}));

vi.mock("@/lib/utils/logger", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/utils/logger")>();
  return {
    ...actual,
    logger: {
      ...actual.logger,
      withContext: () => ({
        audit: mockAuditLogger,
        warn: mockWarnLogger,
        error: mockErrorLogger,
      }),
    },
  };
});

import { logAuditEvent } from "./auditLog";

describe("admin/auditLog (D9-F03, D9-F04)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("writes audit log with ip_address, user_agent, and calls logger.audit on happy path", async () => {
    mockInsert.mockResolvedValue({ error: null });

    await logAuditEvent({
      action: "CREATE_PERSONA",
      adminId: "admin@test.com",
      targetId: "p-1",
      details: { name: "Analyst" },
      req: {
        headers: new Headers({
          "x-forwarded-for": "203.0.113.9, 10.0.0.1",
          "user-agent": "AdminBrowser/2.0",
        }),
      },
    });

    expect(mockAuditLogger).toHaveBeenCalledWith("CREATE_PERSONA", "admin@test.com", {
      targetId: "p-1",
      targetEmail: undefined,
      ipAddress: "203.0.113.9",
      details: { name: "Analyst" },
    });
    expect(mockInsert).toHaveBeenCalledWith({
      action: "CREATE_PERSONA",
      admin_id: "admin@test.com",
      admin_email: null,
      target_id: "p-1",
      target_email: null,
      ip_address: "203.0.113.9",
      user_agent: "AdminBrowser/2.0",
      details: { name: "Analyst" },
    });
    expect(mockErrorLogger).not.toHaveBeenCalled();
  });

  it("logs DB failures at error level, retries without new columns on 42703, and fails closed when strict is true", async () => {
    mockInsert
      .mockResolvedValueOnce({ error: { code: "42703", message: "column does not exist" } })
      .mockResolvedValueOnce({ error: null });
    await expect(
      logAuditEvent({
        action: "UPDATE_GEM",
        adminId: "admin@test.com",
        ipAddress: "198.51.100.1",
      })
    ).resolves.toBeUndefined();
    expect(mockInsert).toHaveBeenCalledTimes(2);
    expect(mockErrorLogger).not.toHaveBeenCalled();

    mockInsert.mockResolvedValueOnce({ error: { message: "table missing" } });
    await expect(
      logAuditEvent({ action: "DELETE_GEM", adminId: "admin@test.com" })
    ).resolves.toBeUndefined();
    expect(mockErrorLogger).toHaveBeenCalledTimes(1);

    mockInsert.mockRejectedValueOnce(new Error("connection dropped"));
    await expect(
      logAuditEvent({ action: "UPDATE_RANK_CONFIG", adminId: "admin@test.com" })
    ).resolves.toBeUndefined();
    expect(mockErrorLogger).toHaveBeenCalledTimes(2);

    mockInsert.mockResolvedValueOnce({ error: { message: "write blocked" } });
    await expect(
      logAuditEvent({ action: "DELETE_USER", adminId: "admin@test.com", strict: true })
    ).rejects.toBeInstanceOf(DatabaseError);
  });
});
