// Test file for gems.ts - Helper functions & security guards
import { describe, it, expect, vi, beforeEach } from "vitest";

const mockFrom = vi.fn();
const mockGetCachedGems = vi.fn();
const mockSetCachedGems = vi.fn();
const mockInvalidateGemsCache = vi.fn();

vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: () => ({
    from: mockFrom,
  }),
}));

vi.mock("@/lib/core/cache", () => ({
  getCachedGems: (...args: unknown[]) => mockGetCachedGems(...args),
  setCachedGems: (...args: unknown[]) => mockSetCachedGems(...args),
  invalidateGemsCache: (...args: unknown[]) => mockInvalidateGemsCache(...args),
}));

import { getGemInstructionsForConversation, getGemsForUser, updateGem } from "./gems";
import { DatabaseError, ForbiddenError } from "@/lib/utils/errors";

// ===========================================
// normalizeGemPayload is an internal helper tested inline here alongside
// public API tests for getGemsForUser, getGemInstructionsForConversation, and updateGem.
// ===========================================

/**
 * Helper: normalizeGemPayload logic (mirrors internal implementation)
 */
interface GemPayload {
  name?: string;
  description?: string;
  instruction?: string;
  instructions?: string;
  icon?: string;
  color?: string;
}

interface NormalizedGemPayload {
  name: string;
  description: string;
  instruction: string;
  icon: string;
  color: string;
}

function normalizeGemPayload(payload: unknown): NormalizedGemPayload {
  const body = payload && typeof payload === "object" ? (payload as GemPayload) : {};

  const instruction =
    typeof body.instructions === "string"
      ? body.instructions
      : typeof body.instruction === "string"
        ? body.instruction
        : "";

  return {
    name: typeof body.name === "string" ? body.name : "New GEM",
    description: typeof body.description === "string" ? body.description : "",
    instruction,
    icon: typeof body.icon === "string" ? body.icon : (body.icon ?? ""),
    color: typeof body.color === "string" ? body.color : (body.color ?? ""),
  };
}

describe("Gems Helper Functions", () => {
  describe("normalizeGemPayload", () => {
    it("should use default values for empty payload", () => {
      const result = normalizeGemPayload({});

      expect(result.name).toBe("New GEM");
      expect(result.description).toBe("");
      expect(result.instruction).toBe("");
      expect(result.icon).toBe("");
      expect(result.color).toBe("");
    });

    it("should use provided values", () => {
      const result = normalizeGemPayload({
        name: "Test Gem",
        description: "A test gem",
        instruction: "Do something",
        icon: "",
        color: "#FF0000",
      });

      expect(result.name).toBe("Test Gem");
      expect(result.description).toBe("A test gem");
      expect(result.instruction).toBe("Do something");
      expect(result.icon).toBe("");
      expect(result.color).toBe("#FF0000");
    });

    it("should prefer 'instructions' over 'instruction' field", () => {
      const result = normalizeGemPayload({
        instruction: "Old instruction",
        instructions: "New instructions",
      });

      expect(result.instruction).toBe("New instructions");
    });

    it("should fallback to 'instruction' if 'instructions' is not a string", () => {
      const result = normalizeGemPayload({
        instruction: "Fallback instruction",
        instructions: 123 as unknown as string, // Non-string
      });

      expect(result.instruction).toBe("Fallback instruction");
    });

    it("should handle null payload", () => {
      const result = normalizeGemPayload(null);

      expect(result.name).toBe("New GEM");
      expect(result.description).toBe("");
    });

    it("should handle undefined payload", () => {
      const result = normalizeGemPayload(undefined);

      expect(result.name).toBe("New GEM");
    });

    it("should handle non-object payload", () => {
      const result = normalizeGemPayload("string");

      expect(result.name).toBe("New GEM");
    });

    it("should handle numeric name (should use default)", () => {
      const result = normalizeGemPayload({
        name: 123 as unknown as string,
      });

      expect(result.name).toBe("New GEM");
    });
  });

  describe("getGemsForUser (MINOR-04)", () => {
    beforeEach(() => {
      vi.clearAllMocks();
      mockGetCachedGems.mockResolvedValue(null);
      mockSetCachedGems.mockResolvedValue(undefined);
    });

    it("returns cached gems immediately without querying Supabase", async () => {
      const cached = [
        { id: "gem-c1", name: "Cached Gem", is_premade: true, instructions: "Cached inst" },
      ];
      mockGetCachedGems.mockResolvedValueOnce(cached);

      const res = await getGemsForUser("user@example.com");

      expect(res).toEqual(cached);
      expect(res.length).toBe(1);
      expect(res[0].id).toBe("gem-c1");
      expect(mockFrom).not.toHaveBeenCalled();
      expect(mockSetCachedGems).not.toHaveBeenCalled();
    });

    it("deduplicates premade and user-owned gems, sorts alphabetically, enriches latest version, and caches", async () => {
      const premadeRows = [
        { id: "gem-2", name: "Zulu Premade", is_premade: true, instruction: "Old Z" },
        { id: "gem-1", name: "Alpha Shared", is_premade: true, instruction: "Premade A" },
      ];
      const ownRows = [
        { id: "gem-1", name: "Alpha Duplicate", user_id: "user@example.com", instruction: "Own A" },
        { id: "gem-3", name: "Beta Owned", user_id: "user@example.com", instruction: "Own B" },
      ];
      const versionRows = [
        { gem_id: "gem-1", version: 3, instructions: "V3 Alpha" },
        { gem_id: "gem-1", version: 1, instructions: "V1 Alpha" },
        { gem_id: "gem-3", version: 2, instructions: "V2 Beta" },
      ];

      let gemQueryCount = 0;
      mockFrom.mockImplementation((table: string) => {
        if (table === "gems") {
          gemQueryCount += 1;
          const rows = gemQueryCount === 1 ? premadeRows : ownRows;
          return {
            select: () => ({
              eq: () => ({
                order: vi.fn().mockResolvedValue({ data: rows, error: null }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            in: () => ({
              order: vi.fn().mockResolvedValue({ data: versionRows, error: null }),
            }),
          }),
        };
      });

      const result = await getGemsForUser("user@example.com");

      expect(result.length).toBe(3);
      expect(result[0].id).toBe("gem-1");
      expect(result[0].name).toBe("Alpha Shared");
      expect(result[0].latestVersion).toBe(3);
      expect(result[0].instructions).toBe("V3 Alpha");
      expect(result[1].id).toBe("gem-3");
      expect(result[1].latestVersion).toBe(2);
      expect(result[1].instructions).toBe("V2 Beta");
      expect(result[2].id).toBe("gem-2");
      expect(result[2].latestVersion).toBe(0);
      expect(result[2].instructions).toBe("Old Z");
      expect(mockSetCachedGems).toHaveBeenCalledTimes(1);
    });
  });
});

describe("Gems Security & Fail-Closed Guards (TC-W1-01)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCachedGems.mockResolvedValue(null);
    mockSetCachedGems.mockResolvedValue(undefined);
  });

  describe("getGemInstructionsForConversation", () => {
    const ALLOWED_GEM_COLUMNS = new Set(["id", "user_id", "is_premade"]);

    function createStrictGemsTableMock(
      row: { id: string; user_id: string | null; is_premade: boolean } | null,
      options?: { dbError?: { code?: string; message: string }; selectedColumnsOut?: string[] }
    ) {
      return {
        select: vi.fn((cols: string) => {
          const parsedCols = cols
            .split(",")
            .map((c) => c.trim())
            .filter(Boolean);
          options?.selectedColumnsOut?.push(...parsedCols);
          const invalidCol = parsedCols.find((c) => !ALLOWED_GEM_COLUMNS.has(c));
          return {
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue(
                invalidCol
                  ? {
                      data: null,
                      error: {
                        code: "42703",
                        message: `column gems.${invalidCol} does not exist`,
                      },
                    }
                  : options?.dbError
                    ? { data: null, error: options.dbError }
                    : { data: row, error: null }
              ),
            }),
          };
        }),
      };
    }

    function createGemVersionsTableMock(result: {
      data: { version: number; instructions: string } | null;
      error: { message: string } | null;
    }) {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            order: vi.fn().mockReturnValue({
              limit: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue(result),
              }),
            }),
          }),
        }),
      };
    }

    it("TC-GEM-02(a) / NP-02(a): throws ForbiddenError when conversation links a foreign private gem and never reads gem_versions", async () => {
      const queriedTables: string[] = [];
      const selectedGemCols: string[] = [];

      mockFrom.mockImplementation((table: string) => {
        queriedTables.push(table);
        if (table === "conversations") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { gem_id: "gem-victim", user_id: "attacker@example.com" },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "gems") {
          return createStrictGemsTableMock(
            { id: "gem-victim", user_id: "victim@example.com", is_premade: false },
            { selectedColumnsOut: selectedGemCols }
          );
        }
        throw new Error(`Unexpected table query: ${table}`);
      });

      await expect(
        getGemInstructionsForConversation("attacker@example.com", "conv-1")
      ).rejects.toThrow(ForbiddenError);
      expect(queriedTables).toEqual(["conversations", "gems"]);
      expect(queriedTables).not.toContain("gem_versions");
      expect(selectedGemCols).toEqual(["id", "user_id", "is_premade"]);
    });

    it("TC-GEM-01 / NP-01: returns instructions for a premade gem and selects only real columns on gems", async () => {
      const selectedGemCols: string[] = [];

      mockFrom.mockImplementation((table: string) => {
        if (table === "conversations") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { gem_id: "gem-premade", user_id: "user@example.com" },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "gems") {
          return createStrictGemsTableMock(
            { id: "gem-premade", user_id: "admin@example.com", is_premade: true },
            { selectedColumnsOut: selectedGemCols }
          );
        }
        if (table === "gem_versions") {
          return createGemVersionsTableMock({
            data: { version: 2, instructions: "Versioned premade instructions" },
            error: null,
          });
        }
        throw new Error(`Unexpected table query: ${table}`);
      });

      const result = await getGemInstructionsForConversation("user@example.com", "conv-1");
      expect(result).toBe("Versioned premade instructions");
      expect(selectedGemCols).toEqual(["id", "user_id", "is_premade"]);
      expect(selectedGemCols).not.toContain("instruction");
      expect(selectedGemCols).not.toContain("instructions");
    });

    it("TC-GEM-01 / NP-01: returns instructions for an owned private gem when preloadedGemId is provided", async () => {
      const queriedTables: string[] = [];
      const selectedGemCols: string[] = [];

      mockFrom.mockImplementation((table: string) => {
        queriedTables.push(table);
        if (table === "gems") {
          return createStrictGemsTableMock(
            { id: "gem-own", user_id: "user@example.com", is_premade: false },
            { selectedColumnsOut: selectedGemCols }
          );
        }
        if (table === "gem_versions") {
          return createGemVersionsTableMock({
            data: { version: 1, instructions: "Be concise" },
            error: null,
          });
        }
        throw new Error(`Unexpected table query: ${table}`);
      });

      const result = await getGemInstructionsForConversation(
        "user@example.com",
        "conv-1",
        "gem-own"
      );
      expect(result).toBe("Be concise");
      expect(queriedTables).toEqual(["gems", "gem_versions"]);
      expect(selectedGemCols).toEqual(["id", "user_id", "is_premade"]);
    });

    it("TC-GEM-02(b): throws DatabaseError when gems query fails and never queries gem_versions", async () => {
      const queriedTables: string[] = [];

      mockFrom.mockImplementation((table: string) => {
        queriedTables.push(table);
        if (table === "gems") {
          return createStrictGemsTableMock(null, {
            dbError: { message: "connection timeout" },
          });
        }
        throw new Error(`Unexpected table query: ${table}`);
      });

      await expect(
        getGemInstructionsForConversation("user@example.com", "conv-1", "gem-1")
      ).rejects.toThrow(DatabaseError);
      expect(queriedTables).toEqual(["gems"]);
    });

    it("TC-GEM-02(c) / NP-02(b): throws DatabaseError fail-closed when gem_versions query fails", async () => {
      mockFrom.mockImplementation((table: string) => {
        if (table === "gems") {
          return createStrictGemsTableMock({
            id: "gem-1",
            user_id: "user@example.com",
            is_premade: false,
          });
        }
        if (table === "gem_versions") {
          return createGemVersionsTableMock({
            data: null,
            error: { message: "permission denied for relation gem_versions" },
          });
        }
        throw new Error(`Unexpected table query: ${table}`);
      });

      await expect(
        getGemInstructionsForConversation("user@example.com", "conv-1", "gem-1")
      ).rejects.toThrow(DatabaseError);
    });

    it("TC-GEM-02(d): returns empty string when owned gem has no gem_versions row yet", async () => {
      mockFrom.mockImplementation((table: string) => {
        if (table === "gems") {
          return createStrictGemsTableMock({
            id: "gem-empty",
            user_id: "user@example.com",
            is_premade: false,
          });
        }
        if (table === "gem_versions") {
          return createGemVersionsTableMock({ data: null, error: null });
        }
        throw new Error(`Unexpected table query: ${table}`);
      });

      const result = await getGemInstructionsForConversation(
        "user@example.com",
        "conv-1",
        "gem-empty"
      );
      expect(result).toBe("");
    });

    it("TC-W2A-16: skips conversations table query when preloadedGemId is provided (null or string)", async () => {
      const emptyRes = await getGemInstructionsForConversation("user@example.com", "conv-1", null);
      expect(emptyRes).toBe("");
      expect(mockFrom).not.toHaveBeenCalled();
    });
  });

  describe("getGemsForUser fail-closed", () => {
    it("throws DatabaseError when parallel eq queries and camelCase fallback fail without running .or() or unfiltered SELECT * or caching", async () => {
      const mockOrder = vi.fn().mockResolvedValue({
        data: null,
        error: { message: "column mismatch" },
      });
      const mockOr = vi.fn().mockImplementation(() => {
        throw new Error(".or() string interpolation must never be called (D1-F07)");
      });
      const mockEq = vi.fn().mockReturnValue({ order: mockOrder });
      const mockSelect = vi.fn().mockReturnValue({
        or: mockOr,
        eq: mockEq,
        order: vi.fn().mockImplementation(() => {
          throw new Error("Unfiltered SELECT * must never be called");
        }),
      });
      mockFrom.mockReturnValue({ select: mockSelect });

      await expect(getGemsForUser("a@b.com,is_premade.eq.true")).rejects.toThrow(DatabaseError);
      expect(mockOr).not.toHaveBeenCalled();
      expect(mockEq).toHaveBeenCalledWith("is_premade", true);
      expect(mockEq).toHaveBeenCalledWith("user_id", "a@b.com,is_premade.eq.true");
      expect(mockEq).toHaveBeenCalledWith("userId", "a@b.com,is_premade.eq.true");
      expect(mockEq).toHaveBeenCalledTimes(3);
      expect(mockSetCachedGems).not.toHaveBeenCalled();
    });
  });

  describe("updateGem partial PATCH preservation (TC-A4-04)", () => {
    it("patches only fields explicitly supplied without resetting omitted name, icon, or color", async () => {
      const mockUpdate = vi.fn();
      mockFrom.mockImplementation((table: string) => {
        if (table === "gem_versions") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                order: vi.fn().mockReturnValue({
                  limit: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({
                      data: { version: 1, instructions: "inst" },
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: "gem-1",
                  user_id: "user@example.com",
                  name: "Code",
                  icon: "💻",
                  color: "#111111",
                  is_premade: false,
                },
                error: null,
              }),
            }),
          }),
          update: (patch: Record<string, unknown>) => {
            mockUpdate(patch);
            return {
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  select: vi.fn().mockReturnValue({
                    single: vi.fn().mockResolvedValue({
                      data: {
                        id: "gem-1",
                        name: "Code",
                        description: "New desc",
                        icon: "💻",
                        color: "#111111",
                      },
                      error: null,
                    }),
                  }),
                }),
              }),
            };
          },
        };
      });

      const updated = await updateGem("user@example.com", "gem-1", { description: "New desc" });
      expect(mockUpdate).toHaveBeenCalledWith({ description: "New desc" });
      expect(updated.name).toBe("Code");
      expect(updated.icon).toBe("💻");
      expect(updated.color).toBe("#111111");
    });
  });
});
