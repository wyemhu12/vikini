// @vitest-environment node
// /lib/features/novelcrafter/legacyStoryStorage.server.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => {
  process.env.DATA_ENCRYPTION_KEY =
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  return {
    rows: [] as Array<{
      id: string;
      content: string | null;
      meta: Record<string, unknown> | null;
      created_at: string;
    }>,
    insertedBackups: [] as Array<Record<string, unknown>>,
  };
});

vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            order: () => Promise.resolve({ data: hoisted.rows, error: null }),
          }),
        }),
      }),
      insert: (row: Record<string, unknown>) => {
        hoisted.insertedBackups.push(row);
        return Promise.resolve({ error: null });
      },
    }),
  }),
}));

import { encryptText } from "@/lib/core/encryption";
import { backupCorruptedLegacyRow, readLegacyStoryState } from "./legacyStoryStorage.server";
import { createDefaultStoryState } from "./types";

describe("legacyStoryStorage.server (B2)", () => {
  beforeEach(() => {
    hoisted.rows.length = 0;
    hoisted.insertedBackups.length = 0;
  });

  it("picks the highest-version legacy row, decrypts it safely, and backs up corrupted rows", async () => {
    const s1 = createDefaultStoryState("Cũ");
    s1.version = 2;
    const s2 = createDefaultStoryState("Mới nhất");
    s2.version = 5;
    s2.chapters[0].content = "Nội dung v5";

    hoisted.rows.push(
      {
        id: "m1",
        content: encryptText(JSON.stringify(s1)),
        meta: { novelcrafterType: "story_state", version: 2, updatedAt: 100 },
        created_at: "2026-01-01T00:00:00Z",
      },
      {
        id: "m2",
        content: encryptText(JSON.stringify(s2)),
        meta: { novelcrafterType: "story_state", version: 5, updatedAt: 200 },
        created_at: "2026-01-02T00:00:00Z",
      }
    );

    const snap = await readLegacyStoryState("conv-1", "Chương 1");
    expect(snap?.corrupted).toBe(false);
    expect(snap?.version).toBe(5);
    expect(snap?.state?.chapters[0].content).toBe("Nội dung v5");

    // Corrupted row detection + backup write
    hoisted.rows.length = 0;
    hoisted.rows.push({
      id: "bad-1",
      content: "not-valid-cipher:bad",
      meta: { novelcrafterType: "story_state", version: 7, contentChars: 3500 },
      created_at: "2026-01-03T00:00:00Z",
    });

    const badSnap = await readLegacyStoryState("conv-1");
    expect(badSnap?.corrupted).toBe(true);
    expect(badSnap?.previousChars).toBe(3500);
    await backupCorruptedLegacyRow("conv-1", badSnap!, 123456);
    expect(hoisted.insertedBackups).toHaveLength(1);
    expect(hoisted.insertedBackups[0].meta).toEqual(
      expect.objectContaining({
        novelcrafterType: "story_state_corrupted_backup",
        corruptedVersion: 7,
      })
    );
  });
});
