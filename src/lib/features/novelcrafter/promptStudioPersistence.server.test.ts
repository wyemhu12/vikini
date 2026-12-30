// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  fromMock: vi.fn(),
  encryptTextMock: vi.fn(),
  decryptTextMock: vi.fn(),
}));

vi.mock("@/lib/core/supabase.server", () => ({
  getTypedSupabaseAdmin: () => ({
    from: hoisted.fromMock,
  }),
}));

vi.mock("@/lib/core/encryption", () => ({
  encryptText: (val: string) => hoisted.encryptTextMock(val),
  decryptEncryptedText: (val: string) => hoisted.decryptTextMock(val),
}));

import {
  computePromptStudioOwnerHash,
  getPromptStudioSettings,
  savePromptStudioSettings,
  StalePromptStudioConflictError,
} from "./promptStudioPersistence.server";
import { createDefaultPromptStudioSettings } from "./promptStudioSettings";

const VALID_GCM = `${"a".repeat(24)}:${"b".repeat(32)}:deadbeef`;

function makeSelectBuilder(result: { data: unknown; error: unknown }) {
  return {
    select: () => ({
      eq: () => ({
        maybeSingle: vi.fn().mockResolvedValue(result),
      }),
    }),
  };
}

describe("promptStudioPersistence.server (Phase 8B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hoisted.encryptTextMock.mockReturnValue(VALID_GCM);
  });

  it("returns default snapshot with exists=false and deterministic 16-hex ownerHash when no row exists", async () => {
    hoisted.fromMock.mockReturnValueOnce(makeSelectBuilder({ data: null, error: null }));

    const snap = await getPromptStudioSettings("Writer@Example.com");
    expect(snap.exists).toBe(false);
    expect(snap.version).toBe(0);
    expect(snap.ownerHash).toBe(computePromptStudioOwnerHash("writer@example.com"));
    expect(snap.ownerHash).toMatch(/^[0-9a-f]{16}$/);
    expect(snap.settings).toEqual(createDefaultPromptStudioSettings());
  });

  it("decrypts stored GCM ciphertext and fails closed with PROMPT_STUDIO_CORRUPTED on bad ciphertext", async () => {
    const storedJson = JSON.stringify({
      overrides: { "write:auto": { directive: "Custom cloud directive" } },
      customPresets: [],
      activePresetId: null,
      showPromptInspector: true,
    });
    hoisted.decryptTextMock.mockReturnValueOnce(storedJson);
    hoisted.fromMock.mockReturnValueOnce(
      makeSelectBuilder({
        data: { settings_encrypted: VALID_GCM, version: 3, updated_at: "2026-12-23T00:00:00Z" },
        error: null,
      })
    );

    const snap = await getPromptStudioSettings("writer@example.com");
    expect(snap.exists).toBe(true);
    expect(snap.version).toBe(3);
    expect(snap.settings.overrides["write:auto"]?.directive).toBe("Custom cloud directive");
    expect(snap.settings.showPromptInspector).toBe(true);

    // Corrupted ciphertext format fails closed
    hoisted.fromMock.mockReturnValueOnce(
      makeSelectBuilder({
        data: { settings_encrypted: "plaintext-invalid", version: 1, updated_at: null },
        error: null,
      })
    );
    await expect(getPromptStudioSettings("writer@example.com")).rejects.toMatchObject({
      statusCode: 500,
      code: "PROMPT_STUDIO_CORRUPTED",
    });
  });

  it("handles initial insert (expectedVersion=0), 23505 race conflict, and CAS update mismatch", async () => {
    // 1. Happy insert
    hoisted.fromMock.mockReturnValueOnce({
      insert: () => ({
        select: () => ({
          single: vi.fn().mockResolvedValue({
            data: { version: 1, updated_at: "2026-12-23T01:00:00Z" },
            error: null,
          }),
        }),
      }),
    });
    const inserted = await savePromptStudioSettings(
      "writer@example.com",
      createDefaultPromptStudioSettings(),
      0
    );
    expect(inserted.version).toBe(1);
    expect(hoisted.encryptTextMock).toHaveBeenCalledTimes(1);

    // 2. Concurrent insert 23505 -> throws StalePromptStudioConflictError
    hoisted.decryptTextMock.mockReturnValueOnce(
      JSON.stringify(createDefaultPromptStudioSettings())
    );
    hoisted.fromMock
      .mockReturnValueOnce({
        insert: () => ({
          select: () => ({
            single: vi.fn().mockResolvedValue({
              data: null,
              error: { code: "23505", message: "duplicate key" },
            }),
          }),
        }),
      })
      .mockReturnValueOnce(
        makeSelectBuilder({
          data: { settings_encrypted: VALID_GCM, version: 1, updated_at: "2026-12-23T01:00:00Z" },
          error: null,
        })
      );
    await expect(
      savePromptStudioSettings("writer@example.com", createDefaultPromptStudioSettings(), 0)
    ).rejects.toBeInstanceOf(StalePromptStudioConflictError);

    // 3. Stale CAS update (0 rows updated) -> throws StalePromptStudioConflictError with server state
    hoisted.decryptTextMock.mockReturnValueOnce(
      JSON.stringify({
        ...createDefaultPromptStudioSettings(),
        showPromptInspector: true,
      })
    );
    hoisted.fromMock
      .mockReturnValueOnce({
        update: () => ({
          eq: () => ({
            eq: () => ({
              select: () => ({
                maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
              }),
            }),
          }),
        }),
      })
      .mockReturnValueOnce(
        makeSelectBuilder({
          data: { settings_encrypted: VALID_GCM, version: 4, updated_at: "2026-12-23T02:00:00Z" },
          error: null,
        })
      );

    await expect(
      savePromptStudioSettings("writer@example.com", createDefaultPromptStudioSettings(), 2)
    ).rejects.toMatchObject({
      statusCode: 409,
      code: "STALE_PROMPT_STUDIO_SETTINGS",
      serverVersion: 4,
    });
  });
});
