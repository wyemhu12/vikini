// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockSelect, mockEq, mockMaybeSingle, mockUpsert, mockSingle, mockDelete, mockLoggerError } =
  vi.hoisted(() => {
    process.env.DATA_ENCRYPTION_KEY =
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    return {
      mockSelect: vi.fn(),
      mockEq: vi.fn(),
      mockMaybeSingle: vi.fn(),
      mockUpsert: vi.fn(),
      mockSingle: vi.fn(),
      mockDelete: vi.fn(),
      mockLoggerError: vi.fn(),
    };
  });

const VALID_HEX_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

vi.mock("@/lib/core/supabase.server", () => ({
  getTypedSupabaseAdmin: () => ({
    from: () => ({
      select: (...args: unknown[]) => {
        mockSelect(...args);
        return {
          eq: (...eqArgs1: unknown[]) => {
            mockEq(...eqArgs1);
            return {
              eq: (...eqArgs2: unknown[]) => {
                mockEq(...eqArgs2);
                return { maybeSingle: () => mockMaybeSingle() };
              },
            };
          },
        };
      },
      upsert: (...args: unknown[]) => {
        mockUpsert(...args);
        return {
          select: () => ({
            single: () => mockSingle(),
          }),
        };
      },
      delete: () => ({
        eq: (...eqArgs1: unknown[]) => {
          mockEq(...eqArgs1);
          return {
            eq: (...eqArgs2: unknown[]) => {
              mockEq(...eqArgs2);
              return mockDelete();
            },
          };
        },
      }),
    }),
  }),
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    withContext: () => ({ error: mockLoggerError, warn: vi.fn(), info: vi.fn() }),
  },
}));

import { encryptText } from "@/lib/core/encryption";
import {
  BYOK_GCM_CIPHERTEXT_REGEX,
  deleteUserByokKey,
  getUserByokStatus,
  resolveUserByokKey,
  saveUserByokKey,
} from "./byokVault.server";

describe("byokVault.server (TC-BYOK-02)", () => {
  const validKey = "AIzaSyValidVaultTestKey_1234567890abcd";

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATA_ENCRYPTION_KEY = VALID_HEX_KEY;
  });

  it("encrypts with AES-256-GCM 3-part format on save and decrypts cleanly on resolve", async () => {
    let savedCipher = "";
    mockUpsert.mockImplementation((row: { encrypted_key: string; key_hint: string }) => {
      savedCipher = row.encrypted_key;
      expect(BYOK_GCM_CIPHERTEXT_REGEX.test(row.encrypted_key)).toBe(true);
      expect(row.key_hint).toBe("AIza...abcd");
    });
    mockSingle.mockResolvedValueOnce({
      data: { key_hint: "AIza...abcd", updated_at: "2026-12-18T12:00:00.000Z" },
      error: null,
    });

    const status = await saveUserByokKey(" User@Example.com ", `  ${validKey}  `);
    expect(status).toEqual({
      configured: true,
      keyHint: "AIza...abcd",
      updatedAt: "2026-12-18T12:00:00.000Z",
    });
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: "user@example.com", provider: "gemini" }),
      { onConflict: "user_id,provider" }
    );

    mockMaybeSingle.mockResolvedValueOnce({ data: { encrypted_key: savedCipher }, error: null });
    const resolved = await resolveUserByokKey("user@example.com");
    expect(resolved).toBe(validKey);
  });

  it("selects only key_hint and updated_at for getUserByokStatus", async () => {
    mockMaybeSingle.mockResolvedValueOnce({
      data: { key_hint: "AIza...abcd", updated_at: "2026-12-18T12:00:00.000Z" },
      error: null,
    });

    const status = await getUserByokStatus("user@example.com");
    expect(mockSelect).toHaveBeenCalledWith("key_hint, updated_at");
    expect(status.configured).toBe(true);

    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null });
    expect(await getUserByokStatus("user@example.com")).toEqual({
      configured: false,
      keyHint: null,
      updatedAt: null,
    });
  });

  it("fails closed on plaintext, tampered GCM ciphertext, and invalid decrypted values", async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: { encrypted_key: validKey }, error: null });
    await expect(resolveUserByokKey("u@e.com")).rejects.toMatchObject({
      statusCode: 500,
      code: "BYOK_VAULT_CORRUPTED",
    });

    const validCipher = encryptText(validKey);
    const parts = validCipher.split(":");
    const tampered = `${parts[0]}:${parts[1].slice(0, -1)}${parts[1].endsWith("a") ? "b" : "a"}:${parts[2]}`;
    mockMaybeSingle.mockResolvedValueOnce({ data: { encrypted_key: tampered }, error: null });
    await expect(resolveUserByokKey("u@e.com")).rejects.toMatchObject({
      statusCode: 500,
      code: "BYOK_VAULT_CORRUPTED",
    });

    const badPlaintextCipher = encryptText("not-a-gemini-key");
    mockMaybeSingle.mockResolvedValueOnce({
      data: { encrypted_key: badPlaintextCipher },
      error: null,
    });
    await expect(resolveUserByokKey("u@e.com")).rejects.toMatchObject({
      statusCode: 500,
      code: "BYOK_VAULT_CORRUPTED",
    });

    // Legacy 2-part CBC ciphertext fails closed (D1-F05)
    const legacyCbc = `${"a".repeat(32)}:${"b".repeat(32)}`;
    mockMaybeSingle.mockResolvedValueOnce({ data: { encrypted_key: legacyCbc }, error: null });
    await expect(resolveUserByokKey("u@e.com")).rejects.toMatchObject({
      statusCode: 500,
      code: "BYOK_VAULT_CORRUPTED",
    });
  });

  it("fails closed on encryption failure or invalid save format without logging raw key", async () => {
    await expect(saveUserByokKey("u@e.com", "invalid-key")).rejects.toMatchObject({
      statusCode: 400,
    });

    vi.resetModules();
    const encryptionMod = await import("@/lib/core/encryption");
    vi.spyOn(encryptionMod, "encryptText").mockImplementationOnce(() => {
      throw new Error(`cipher boom for ${validKey}`);
    });
    const freshVault = await import("./byokVault.server");
    await expect(freshVault.saveUserByokKey("u@e.com", validKey)).rejects.toMatchObject({
      statusCode: 500,
      code: "ENCRYPTION_ERROR",
    });
    expect(JSON.stringify(mockLoggerError.mock.calls)).not.toContain(validKey);
  });

  it("deletes idempotently and fails closed on database errors", async () => {
    mockDelete.mockResolvedValueOnce({ error: null });
    expect(await deleteUserByokKey("u@e.com")).toEqual({
      configured: false,
      keyHint: null,
      updatedAt: null,
    });

    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: { message: "DB down" } });
    await expect(resolveUserByokKey("u@e.com")).rejects.toMatchObject({ statusCode: 503 });
  });
});
