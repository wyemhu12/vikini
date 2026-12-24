import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  extractMessageImageStoragePaths,
  filterUnreferencedUserStoragePaths,
  removeOwnedStoragePaths,
} from "./storageCleanup";
import type { SupabaseClient } from "@supabase/supabase-js";

describe("storageCleanup - removeOwnedStoragePaths", () => {
  let removeMock: ReturnType<typeof vi.fn>;
  let mockSupabase: unknown;

  beforeEach(() => {
    removeMock = vi.fn().mockResolvedValue({ data: [], error: null });
    mockSupabase = {
      storage: {
        from: vi.fn().mockReturnValue({
          remove: removeMock,
        }),
      },
    };
  });

  it("removes valid paths starting with userId prefix", async () => {
    const userId = "user-123";
    const paths = ["user-123/conv-1/image1.png", "user-123/conv-1/image2.png"];

    await removeOwnedStoragePaths(mockSupabase as SupabaseClient, userId, paths);

    expect(removeMock).toHaveBeenCalledTimes(1);
    expect(removeMock).toHaveBeenCalledWith([
      "user-123/conv-1/image1.png",
      "user-123/conv-1/image2.png",
    ]);
  });

  it("ignores paths belonging to other users", async () => {
    const userId = "user-123";
    const paths = ["other-user/conv-1/secret.png", "user-123/my-file.png"];

    await removeOwnedStoragePaths(mockSupabase as SupabaseClient, userId, paths);

    expect(removeMock).toHaveBeenCalledTimes(1);
    expect(removeMock).toHaveBeenCalledWith(["user-123/my-file.png"]);
  });

  it("rejects paths containing path traversal (..)", async () => {
    const userId = "user-123";
    const paths = [
      "user-123/../other-user/file.png",
      "user-123/normal.png",
      "../user-123/traversal.png",
    ];

    await removeOwnedStoragePaths(mockSupabase as SupabaseClient, userId, paths);

    expect(removeMock).toHaveBeenCalledTimes(1);
    expect(removeMock).toHaveBeenCalledWith(["user-123/normal.png"]);
  });

  it("does not call remove if no paths match the userId prefix", async () => {
    const userId = "user-123";
    const paths = ["attacker/file.png", null, undefined, ""];

    await removeOwnedStoragePaths(mockSupabase as SupabaseClient, userId, paths);

    expect(removeMock).not.toHaveBeenCalled();
  });
});

describe("storageCleanup - extractMessageImageStoragePaths", () => {
  it("extracts and deduplicates attachment, svgAsset, layers[], and sourceAsset paths", () => {
    const paths = extractMessageImageStoragePaths({
      attachment: { storagePath: "u/c/gen-1.png" },
      svgAsset: { storagePath: "u/c/svg-1.svg" },
      sourceAsset: { storagePath: "u/c/src-1.png" },
      layers: [
        { storagePath: "u/c/layer-0.png" },
        { storagePath: "u/c/layer-1.png" },
        { storagePath: "u/c/gen-1.png" }, // duplicate
        null,
      ],
      generatedImages: [
        { storagePath: "u/c/chat-gen-1.png" },
        { storagePath: "u/c/gen-1.png" }, // duplicate
      ],
    });
    expect(paths).toEqual([
      "u/c/gen-1.png",
      "u/c/svg-1.svg",
      "u/c/src-1.png",
      "u/c/layer-0.png",
      "u/c/layer-1.png",
      "u/c/chat-gen-1.png",
    ]);
  });

  it("returns empty array for null/empty/non-object meta", () => {
    expect(extractMessageImageStoragePaths(null)).toEqual([]);
    expect(extractMessageImageStoragePaths(undefined)).toEqual([]);
    expect(extractMessageImageStoragePaths({})).toEqual([]);
  });
});

describe("storageCleanup - filterUnreferencedUserStoragePaths", () => {
  const makeMockSupabase = (
    handler: (offset: number) => Promise<{ data: unknown; error: unknown }>,
    notSpy: (...args: unknown[]) => void = vi.fn()
  ) =>
    ({
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            not: (...args: unknown[]) => {
              notSpy(...args);
              return {
                or: vi.fn().mockReturnValue({
                  order: vi.fn().mockReturnValue({
                    range: vi.fn().mockImplementation((start: number) => handler(start)),
                  }),
                }),
              };
            },
          }),
        }),
      }),
    }) as unknown as SupabaseClient;

  it("applies .not('meta', 'is', null) before .or(), keeps referenced paths, and returns only unreferenced ones", async () => {
    const notSpy = vi.fn();
    const supabase = makeMockSupabase(
      async () => ({
        data: [
          {
            meta: {
              generatedImages: [{ storagePath: "u1/c2/shared.png" }],
            },
          },
        ],
        error: null,
      }),
      notSpy
    );

    const unreferenced = await filterUnreferencedUserStoragePaths(supabase, "u1", [
      "u1/c2/shared.png",
      "u1/c1/orphan.png",
    ]);
    expect(notSpy).toHaveBeenCalledWith("meta", "is", null);
    expect(unreferenced).toEqual(["u1/c1/orphan.png"]);
  });

  it("fails closed (returns []) when scan query returns an error (including 57014 statement timeout)", async () => {
    const supabase = makeMockSupabase(async () => ({
      data: null,
      error: { code: "57014", message: "canceling statement due to statement timeout" },
    }));

    const unreferenced = await filterUnreferencedUserStoragePaths(supabase, "u1", [
      "u1/c1/maybe-shared.png",
    ]);
    expect(unreferenced).toEqual([]);
  });
});
