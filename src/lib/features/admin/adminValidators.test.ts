import { describe, expect, it } from "vitest";
import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_USER_RANKS,
  MAX_BULK_USER_IDS,
  createUserSchema,
  deleteUsersSchema,
  isValidAdminUserId,
  isValidAuditAction,
  isValidUserRank,
  isValidUserSort,
  isValidUserStatus,
  patchUsersSchema,
  sanitizePostgrestSearch,
} from "./adminValidators";

describe("adminValidators", () => {
  describe("isValidAdminUserId", () => {
    it("accepts emails and UUIDs", () => {
      expect(isValidAdminUserId("alice@example.com")).toBe(true);
      expect(isValidAdminUserId("  alice@example.com  ")).toBe(true);
      expect(isValidAdminUserId("11111111-2222-3333-4444-555555555555")).toBe(true);
    });

    it("rejects malformed ids and non-strings", () => {
      expect(isValidAdminUserId("not-an-id")).toBe(false);
      expect(isValidAdminUserId("legacy-uuid-1")).toBe(false);
      expect(isValidAdminUserId("")).toBe(false);
      expect(isValidAdminUserId(null)).toBe(false);
      expect(isValidAdminUserId(123)).toBe(false);
    });
  });

  describe("createUserSchema", () => {
    it("normalizes email and defaults rank to basic", () => {
      const parsed = createUserSchema.safeParse({ email: "  New@Example.COM " });
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data).toEqual({ email: "new@example.com", rank: "basic" });
      }
    });

    it("accepts basic, pro, and admin ranks", () => {
      for (const rank of ["basic", "pro", "admin"] as const) {
        const res = createUserSchema.safeParse({ email: "user@example.com", rank });
        expect(res.success).toBe(true);
      }
    });

    it("rejects not_whitelisted, invalid email, and extra keys (.strict())", () => {
      expect(
        createUserSchema.safeParse({ email: "u@example.com", rank: "not_whitelisted" }).success
      ).toBe(false);
      expect(createUserSchema.safeParse({ email: "bad-email", rank: "pro" }).success).toBe(false);
      expect(
        createUserSchema.safeParse({ email: "u@example.com", rank: "pro", extra: true }).success
      ).toBe(false);
    });
  });

  describe("patchUsersSchema", () => {
    it("accepts valid single and bulk payloads", () => {
      expect(patchUsersSchema.safeParse({ userId: "a@example.com", rank: "pro" }).success).toBe(
        true
      );
      expect(
        patchUsersSchema.safeParse({
          userIds: ["a@example.com", "b@example.com"],
          is_blocked: true,
        }).success
      ).toBe(true);
    });

    it("rejects ambiguous payloads containing both userId and userIds (.strict())", () => {
      expect(
        patchUsersSchema.safeParse({
          userId: "a@example.com",
          userIds: ["b@example.com"],
          rank: "pro",
        }).success
      ).toBe(false);
    });

    it("rejects missing updates, empty userIds, oversized bulk lists, and unknown fields", () => {
      expect(patchUsersSchema.safeParse({ userId: "a@example.com" }).success).toBe(false);
      expect(patchUsersSchema.safeParse({ userIds: [], is_blocked: true }).success).toBe(false);
      expect(
        patchUsersSchema.safeParse({
          userIds: Array.from({ length: MAX_BULK_USER_IDS + 1 }, (_, i) => `u${i}@example.com`),
          rank: "basic",
        }).success
      ).toBe(false);
      expect(
        patchUsersSchema.safeParse({ userId: "a@example.com", rank: "basic", foo: 1 }).success
      ).toBe(false);
    });
  });

  describe("deleteUsersSchema", () => {
    it("accepts single or bulk deletion", () => {
      expect(deleteUsersSchema.safeParse({ userId: "a@example.com" }).success).toBe(true);
      expect(
        deleteUsersSchema.safeParse({
          userIds: ["a@example.com", "11111111-2222-3333-4444-555555555555"],
        }).success
      ).toBe(true);
    });

    it("rejects ambiguous or malformed delete payloads", () => {
      expect(
        deleteUsersSchema.safeParse({ userId: "a@example.com", userIds: ["b@example.com"] }).success
      ).toBe(false);
      expect(deleteUsersSchema.safeParse({ userIds: [] }).success).toBe(false);
      expect(deleteUsersSchema.safeParse({ userId: "a@example.com", extra: true }).success).toBe(
        false
      );
    });
  });

  describe("sanitizePostgrestSearch", () => {
    it("strips PostgREST filter delimiters including quotes and escapes LIKE wildcards (NP-03)", () => {
      const malicious = 'alice@a.com",action.eq.BLOCK_USER)*\\_%';
      const cleaned = sanitizePostgrestSearch(malicious);
      expect(cleaned).not.toContain(",");
      expect(cleaned).not.toContain("(");
      expect(cleaned).not.toContain(")");
      expect(cleaned).not.toContain('"');
      expect(cleaned).not.toContain("*");
      expect(cleaned).toBe(String.raw`alice@a.comaction.eq.BLOCK\_USER\_\%`);
    });

    it("caps search string length at 100 characters", () => {
      expect(sanitizePostgrestSearch("a".repeat(150)).length).toBe(100);
    });
  });

  describe("enum guards", () => {
    it("validates ranks, sorts, statuses, and audit actions", () => {
      for (const rank of ADMIN_USER_RANKS) {
        expect(isValidUserRank(rank)).toBe(true);
      }
      expect(isValidUserRank("superadmin")).toBe(false);
      expect(isValidUserSort("newest")).toBe(true);
      expect(isValidUserSort("rank")).toBe(true);
      expect(isValidUserSort("random")).toBe(false);
      expect(isValidUserStatus("active")).toBe(true);
      expect(isValidUserStatus("blocked")).toBe(true);
      expect(isValidUserStatus("pending")).toBe(false);
      for (const action of ADMIN_AUDIT_ACTIONS) {
        expect(isValidAuditAction(action)).toBe(true);
      }
      expect(isValidAuditAction("UNKNOWN_ACTION")).toBe(false);
    });
  });
});
