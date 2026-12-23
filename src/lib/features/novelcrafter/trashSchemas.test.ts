// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createDefaultStoryState } from "./storySchemas";
import { computeTrashRemainingDays, TrashActionRequestSchema } from "./trashSchemas";

const VALID_UUID = "123e4567-e89b-12d3-a456-426614174000";
const VALID_TRASH_ID = "223e4567-e89b-12d3-a456-426614174000";

describe("trashSchemas (Phase 8B)", () => {
  it("validates discriminated trash and restore requests and rejects invalid payloads", () => {
    const ch = createDefaultStoryState("Chương 1").chapters[0];
    expect(
      TrashActionRequestSchema.safeParse({
        action: "trash",
        conversationId: VALID_UUID,
        itemType: "chapter",
        item: ch,
      }).success
    ).toBe(true);

    expect(
      TrashActionRequestSchema.safeParse({
        action: "trash",
        conversationId: VALID_UUID,
        itemType: "codex",
        item: {
          id: "c-1",
          category: "character",
          name: "Linh",
          role: "Lead",
          summary: "",
          description: "",
          visibleToAI: true,
        },
      }).success
    ).toBe(true);

    expect(
      TrashActionRequestSchema.safeParse({
        action: "restore",
        conversationId: VALID_UUID,
        trashItemId: VALID_TRASH_ID,
      }).success
    ).toBe(true);

    expect(
      TrashActionRequestSchema.safeParse({
        action: "restore",
        conversationId: "not-a-uuid",
        trashItemId: VALID_TRASH_ID,
      }).success
    ).toBe(false);
  });

  it("computes remaining days clamped within [0, 30]", () => {
    const now = Date.parse("2026-12-23T00:00:00Z");
    expect(computeTrashRemainingDays("2026-12-22T23:59:59Z", now)).toBe(0);
    expect(computeTrashRemainingDays("2026-12-23T12:00:00Z", now)).toBe(1);
    expect(computeTrashRemainingDays("2027-01-22T00:00:00Z", now)).toBe(30);
    expect(computeTrashRemainingDays("2027-03-01T00:00:00Z", now)).toBe(30);
    expect(computeTrashRemainingDays("invalid-date", now)).toBe(0);
  });
});
