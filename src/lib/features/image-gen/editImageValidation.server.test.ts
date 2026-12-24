import { describe, it, expect, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ForbiddenError } from "@/lib/utils/errors";
import { editImageMultiSchema, resolveParentEditDepth } from "./editImageValidation.server";

const CONV_ID = "11111111-1111-4111-8111-111111111111";

describe("editImageValidation.server (NP-06, NP-08, TC-PARITY-16)", () => {
  it("NP-06: blocks base + mask + 13 refs (> 14) while allowing 12 refs", () => {
    const ok = editImageMultiSchema.safeParse({
      conversationId: CONV_ID,
      prompt: "edit",
      baseImageStoragePath: "u/c/base.png",
      maskStoragePath: "u/c/mask.png",
      options: {
        referenceImagePaths: Array.from({ length: 12 }, (_, i) => `u/c/ref-${i}.png`),
      },
    });
    expect(ok.success).toBe(true);

    const tooMany = editImageMultiSchema.safeParse({
      conversationId: CONV_ID,
      prompt: "edit",
      baseImageStoragePath: "u/c/base.png",
      maskStoragePath: "u/c/mask.png",
      options: {
        referenceImagePaths: Array.from({ length: 13 }, (_, i) => `u/c/ref-${i}.png`),
      },
    });
    expect(tooMany.success).toBe(false);
  });

  it("TC-PARITY-16 & NP-08: rejects cross-conversation parentMessageId (403) and computes parentDepth + 1", async () => {
    const maybeSingle = vi
      .fn()
      .mockResolvedValueOnce({
        data: { id: "m1", conversation_id: "other-conv", meta: { editDepth: 2 } },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { id: "m1", conversation_id: CONV_ID, meta: { editDepth: 2 } },
        error: null,
      });
    const supabase = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({ maybeSingle }),
        }),
      }),
    } as unknown as SupabaseClient;

    await expect(
      resolveParentEditDepth(supabase, CONV_ID, "22222222-2222-4222-8222-222222222222", undefined)
    ).rejects.toThrow(ForbiddenError);

    await expect(
      resolveParentEditDepth(supabase, CONV_ID, "22222222-2222-4222-8222-222222222222", undefined)
    ).resolves.toBe(3);
  });

  it("rejects uncensored models qwen-image-3-uncensored, chroma, and lustify-v8 in editImageMultiSchema", () => {
    for (const model of ["qwen-image-3-uncensored", "chroma", "lustify-v8"] as const) {
      expect(
        editImageMultiSchema.safeParse({
          conversationId: CONV_ID,
          prompt: "edit",
          baseImageStoragePath: "u/c/base.png",
          maskStoragePath: "u/c/mask.png",
          options: { model },
        }).success
      ).toBe(false);
    }
  });
});
