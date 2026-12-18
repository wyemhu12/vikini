import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockInsert, mockAuditLogger, mockWarnLogger } = vi.hoisted(() => ({
  mockInsert: vi.fn(),
  mockAuditLogger: vi.fn(),
  mockWarnLogger: vi.fn(),
}));

vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: () => ({
    from: () => ({
      insert: mockInsert,
    }),
  }),
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    withContext: () => ({
      audit: mockAuditLogger,
      warn: mockWarnLogger,
    }),
  },
}));

import { logAuditEvent } from "./auditLog";

describe("admin/auditLog (TC-A5-15)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("writes audit log to DB and calls logger.audit on happy path", async () => {
    mockInsert.mockResolvedValue({ error: null });

    await logAuditEvent({
      action: "CREATE_PERSONA",
      adminId: "admin@test.com",
      targetId: "p-1",
      details: { name: "Analyst" },
    });

    expect(mockAuditLogger).toHaveBeenCalledWith("CREATE_PERSONA", "admin@test.com", {
      targetId: "p-1",
      targetEmail: undefined,
      details: { name: "Analyst" },
    });
    expect(mockInsert).toHaveBeenCalledWith({
      action: "CREATE_PERSONA",
      admin_id: "admin@test.com",
      admin_email: null,
      target_id: "p-1",
      target_email: null,
      details: { name: "Analyst" },
    });
    expect(mockWarnLogger).not.toHaveBeenCalled();
  });

  it("degrades gracefully without throwing when Supabase returns error or throws", async () => {
    mockInsert.mockResolvedValueOnce({ error: { message: "table missing" } });
    await expect(
      logAuditEvent({ action: "DELETE_GEM", adminId: "admin@test.com" })
    ).resolves.toBeUndefined();
    expect(mockWarnLogger).toHaveBeenCalledTimes(1);

    mockInsert.mockRejectedValueOnce(new Error("connection dropped"));
    await expect(
      logAuditEvent({ action: "UPDATE_RANK_CONFIG", adminId: "admin@test.com" })
    ).resolves.toBeUndefined();
    expect(mockWarnLogger).toHaveBeenCalledTimes(2);
  });
});
