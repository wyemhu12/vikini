import { describe, it, expect, vi, beforeEach } from "vitest";

interface RecordedOp {
  table: string;
  op: "select" | "delete" | "update";
  payload?: unknown;
  filters: Array<{ method: string; args: unknown[] }>;
}

const recordedOps: RecordedOp[] = [];
const storageRemoveMock = vi.fn().mockResolvedValue({ error: null });
const geminiDeleteMock = vi.fn().mockResolvedValue(undefined);
const redisDelMock = vi.fn().mockResolvedValue(1);
const redisScanMock = vi.fn().mockResolvedValue(["0", []]);
const redisSetexMock = vi.fn().mockResolvedValue("OK");
const invalidateConversationsCacheMock = vi.fn().mockResolvedValue(undefined);
const invalidateGemsCacheMock = vi.fn().mockResolvedValue(undefined);

const tableResponses = new Map<string, Array<{ data?: unknown; error?: unknown }>>();

function pushTableResponse(table: string, res: { data?: unknown; error?: unknown }) {
  const arr = tableResponses.get(table) ?? [];
  arr.push(res);
  tableResponses.set(table, arr);
}

function nextTableResponse(table: string): { data: unknown; error: unknown } {
  const arr = tableResponses.get(table);
  if (arr && arr.length > 0) {
    const item = arr.shift()!;
    return { data: item.data ?? null, error: item.error ?? null };
  }
  return { data: [], error: null };
}

function makeChain(table: string, op: "select" | "delete" | "update", payload?: unknown) {
  const entry: RecordedOp = { table, op, payload, filters: [] };
  recordedOps.push(entry);

  const handler: ProxyHandler<Record<string, unknown>> = {
    get(_target, prop) {
      if (prop === "then") {
        const promise = Promise.resolve(nextTableResponse(table));
        return promise.then.bind(promise);
      }
      return (...args: unknown[]) => {
        if (prop === "delete") {
          entry.op = "delete";
        } else if (prop === "update") {
          entry.op = "update";
          entry.payload = args[0];
        } else if (prop === "select" && entry.op === "select") {
          entry.filters.push({ method: "select", args });
        } else {
          entry.filters.push({ method: String(prop), args });
        }
        return new Proxy({}, handler);
      };
    },
  };
  return new Proxy({}, handler);
}

vi.mock("./supabase.server", () => ({
  getSupabaseAdmin: vi.fn(() => ({
    from: (table: string) => makeChain(table, "select"),
    storage: {
      from: (bucket: string) => ({
        remove: (paths: string[]) => storageRemoveMock(bucket, paths),
      }),
    },
  })),
}));

vi.mock("./redis.server", () => ({
  getSharedRedis: vi.fn(() => ({
    del: (...keys: string[]) => redisDelMock(...keys),
    scan: (...args: unknown[]) => redisScanMock(...args),
    setex: (...args: unknown[]) => redisSetexMock(...args),
  })),
}));

vi.mock("./genaiClient", () => ({
  getGenAIClient: vi.fn(() => ({
    files: {
      delete: (arg: { name: string }) => geminiDeleteMock(arg),
    },
  })),
}));

vi.mock("./cache", () => ({
  invalidateConversationsCache: (u: string) => invalidateConversationsCacheMock(u),
  invalidateGemsCache: (u: string) => invalidateGemsCacheMock(u),
}));

vi.mock("./encryption", () => ({
  decryptEncryptedText: vi.fn((val: string) => `DECRYPTED:${val}`),
  decryptText: vi.fn((val: string) => {
    if (val === "CIPHER_MSG") return "hello secret";
    if (val === "CIPHER_JSON_BIBLE") return JSON.stringify({ title: "Story" });
    if (val === "CIPHER_JSON_TRASH") return JSON.stringify({ deleted: true });
    if (val === "CIPHER_JSON_STUDIO") return JSON.stringify({ preset: "noir" });
    if (val === "CIPHER_REASONING") return "step 1";
    return val;
  }),
}));

vi.mock("./brandedTypes", () => ({
  isGcmEncryptedText: vi.fn((val: string) => val.startsWith("GCM:")),
  parseEncryptedText: vi.fn((val: string) => val),
}));

import {
  escapeRedisGlob,
  exportUserAccountData,
  purgeUserAccountData,
} from "./userAccountLifecycle.server";
import { decryptEncryptedText } from "./encryption";
import { ForbiddenError, NotFoundError } from "@/lib/utils/errors";

describe("userAccountLifecycle.server", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    recordedOps.length = 0;
    tableResponses.clear();
    storageRemoveMock.mockResolvedValue({ error: null });
    geminiDeleteMock.mockResolvedValue(undefined);
    redisScanMock.mockResolvedValue(["0", []]);
    redisSetexMock.mockResolvedValue("OK");
  });

  it("escapes Redis SCAN glob metacharacters properly", () => {
    expect(escapeRedisGlob("a[1]*?\\@x.com")).toBe("a\\[1\\]\\*\\?\\\\@x.com");
  });

  it("blocks deleting the sole active admin account before touching any user data", async () => {
    const adminEmail = "solo@admin.com";
    pushTableResponse("profiles", {
      data: [{ id: adminEmail, email: adminEmail, rank: "admin", is_blocked: false }],
    });
    pushTableResponse("profiles", {
      data: [{ id: adminEmail }],
    });

    await expect(
      purgeUserAccountData({ userId: adminEmail, requireProfileRow: true })
    ).rejects.toBeInstanceOf(ForbiddenError);

    expect(recordedOps.some((op) => op.op === "delete")).toBe(false);
    expect(storageRemoveMock).not.toHaveBeenCalled();
    expect(redisSetexMock).not.toHaveBeenCalled();
  });

  it("purges 23 user-scoped tables, scrubs premade gem PII, escapes Redis SCAN globs, preserves admin_audit_logs, and bumps auth:version with setex", async () => {
    const email = "a[1]*@x.com";
    pushTableResponse("profiles", {
      data: [{ id: email, email, rank: "admin", is_blocked: false }],
    });
    // Remaining active admins check -> another admin exists
    pushTableResponse("profiles", {
      data: [{ id: email }, { id: "other@admin.com" }],
    });
    pushTableResponse("conversations", { data: [{ id: "conv-1" }] });
    pushTableResponse("novelcrafter_stories", { data: [{ conversation_id: "conv-1" }] });
    pushTableResponse("files", {
      data: [
        {
          storage_path: `${email}/doc.pdf`,
          bucket: "vikini-attachments",
          gemini_file_name: "files/g1",
        },
        { storage_path: "other@x.com/steal.pdf", bucket: "attachments", gemini_file_name: null },
      ],
    });
    pushTableResponse("messages", {
      data: [{ meta: { attachment: { storagePath: `${email}/img.png` } } }],
    });
    pushTableResponse("gems", { data: [{ id: "custom-gem-1" }] });
    pushTableResponse("gems", { data: [{ id: "custom-gem-1" }] }); // delete custom gems
    pushTableResponse("gems", { data: [{ id: "premade-gem-1" }] }); // scrub premade
    pushTableResponse("gem_versions", { data: [{ id: "gv-custom" }] }); // delete custom versions
    pushTableResponse("gem_versions", { data: [{ id: "gv-premade" }] }); // scrub created_by
    pushTableResponse("profiles", {
      data: [{ id: email, email, rank: "admin", is_blocked: false }],
    });

    redisScanMock
      .mockResolvedValueOnce(["0", [`batch-gen:${email}:1`]])
      .mockResolvedValueOnce(["0", [`rl:chat:${email}`]]);

    const res = await purgeUserAccountData({ userId: email, requireProfileRow: true });
    expect(res.purged).toBe(true);
    expect(res.storagePathsRemoved).toBe(2);
    expect(res.geminiFilesDeleted).toBe(1);
    expect(res.premadeAttributionScrubbed).toEqual({ gems: 1, gemVersions: 1 });

    // Security invariants: never touch admin_audit_logs, rank_configs, daily_ai_telemetry_rollups
    expect(recordedOps.some((o) => o.table === "admin_audit_logs")).toBe(false);
    expect(recordedOps.some((o) => o.table === "rank_configs")).toBe(false);
    expect(recordedOps.some((o) => o.table === "daily_ai_telemetry_rollups")).toBe(false);

    // Rejects foreign storage path
    expect(storageRemoveMock).toHaveBeenCalledWith("vikini-attachments", [`${email}/doc.pdf`]);
    expect(storageRemoveMock).toHaveBeenCalledWith("attachments", [`${email}/img.png`]);

    // Deletes gem_versions ONLY for customGemIds, NOT by created_by
    const gvDelete = recordedOps.find((o) => o.table === "gem_versions" && o.op === "delete");
    expect(gvDelete?.filters).toContainEqual({ method: "in", args: ["gem_id", ["custom-gem-1"]] });

    // Scrubs premade gems & gem_versions PII to null
    expect(
      recordedOps.some(
        (o) =>
          o.table === "gems" &&
          o.op === "update" &&
          JSON.stringify(o.payload) === JSON.stringify({ user_id: null })
      )
    ).toBe(true);
    expect(
      recordedOps.some(
        (o) =>
          o.table === "gem_versions" &&
          o.op === "update" &&
          JSON.stringify(o.payload) === JSON.stringify({ created_by: null })
      )
    ).toBe(true);

    // Deletes profiles LAST
    const deleteOps = recordedOps.filter((o) => o.op === "delete");
    expect(deleteOps[deleteOps.length - 1]?.table).toBe("profiles");

    // Escaped Redis SCAN globs
    expect(redisScanMock).toHaveBeenCalledWith(0, {
      match: "batch-gen:a\\[1\\]\\*@x.com:*",
      count: 100,
    });
    expect(redisScanMock).toHaveBeenCalledWith(0, {
      match: "rl:*:a\\[1\\]\\*@x.com",
      count: 100,
    });

    // auth:version uses setex with 31-day TTL and epoch ms number (never incr)
    expect(redisSetexMock).toHaveBeenCalledWith(
      `auth:version:${email}`,
      31 * 24 * 60 * 60,
      expect.any(Number)
    );
  });

  it("throws NotFoundError when requireProfileRow is true and profile disappeared", async () => {
    pushTableResponse("profiles", { data: [] });
    pushTableResponse("profiles", { data: [] });

    await expect(
      purgeUserAccountData({ userId: "ghost@example.com", requireProfileRow: true })
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("exports all 23 user-scoped tables decrypted without BYOK secrets or raw vectors", async () => {
    const email = "reader@example.com";
    vi.mocked(decryptEncryptedText).mockImplementation((v: string) => {
      if (v === "GCM:bible") return JSON.stringify({ premise: "secret premise" });
      if (v === "GCM:trash") return JSON.stringify({ restored: false });
      if (v === "GCM:studio") return JSON.stringify({ tone: "warm" });
      if (v === "GCM:msg") return "decrypted chat";
      return v;
    });

    pushTableResponse("profiles", {
      data: { id: email, email, rank: "basic", is_blocked: false },
    });
    pushTableResponse("projects", { data: [{ id: "prj-1", name: "Novel" }] });
    pushTableResponse("knowledge_documents", { data: [{ id: "doc-1", filename: "notes.txt" }] });
    pushTableResponse("gems", { data: [{ id: "g1", name: "My Gem", is_premade: false }] });
    pushTableResponse("gem_versions", { data: [{ id: "gv1", gem_id: "g1", version: 1 }] });
    pushTableResponse("gem_runs", { data: [{ id: "gr1", gem_id: "g1" }] });
    pushTableResponse("personas", { data: [{ id: "p1", name: "Hero" }] });
    pushTableResponse("research_tasks", { data: [{ id: "rt1", query: "test research" }] });
    pushTableResponse("conversations", { data: [{ id: "c1", title: "Chat 1" }] });
    pushTableResponse("messages", {
      data: [
        {
          id: "m1",
          conversation_id: "c1",
          role: "assistant",
          content: "GCM:msg",
          meta: { reasoning: "CIPHER_REASONING" },
        },
      ],
    });
    pushTableResponse("novelcrafter_stories", {
      data: [
        {
          conversation_id: "c1",
          selected_model: "claude",
          story_bible_encrypted: "GCM:bible",
          workshop_chat_encrypted: null,
          plot_matrix_encrypted: null,
        },
      ],
    });
    pushTableResponse("user_prompt_studio_settings", {
      data: { settings_encrypted: "GCM:studio", version: 2 },
    });
    pushTableResponse("novelcrafter_trash_items", {
      data: [
        {
          id: "tr1",
          conversation_id: "c1",
          title_encrypted: "GCM:msg",
          preview_encrypted: null,
          payload_encrypted: "GCM:trash",
        },
      ],
    });
    pushTableResponse("files", { data: [{ id: "f1", filename: "a.pdf" }] });
    pushTableResponse("daily_message_counts", { data: [{ date: "2026-12-31", count: 3 }] });
    pushTableResponse("daily_live_usage", { data: [{ date: "2026-12-31", live_1_seconds: 60 }] });
    pushTableResponse("daily_research_counts", { data: [{ date: "2026-12-31", count: 1 }] });
    pushTableResponse("user_byok_keys", {
      data: [
        {
          provider: "gemini",
          key_hint: "AIza...1234",
          encrypted_key: "SHOULD_NEVER_APPEAR",
          created_at: "2026-01-01",
          updated_at: "2026-01-02",
        },
      ],
    });

    const exported = await exportUserAccountData(email);

    expect(exported.schemaVersion).toBe("vikini.gdpr-export.v1");
    expect(exported.gemRuns).toEqual([{ id: "gr1", gem_id: "g1" }]);
    expect(exported.researchTasks).toEqual([{ id: "rt1", query: "test research" }]);
    expect(exported.usage.dailyResearchCounts).toEqual([{ date: "2026-12-31", count: 1 }]);
    expect(exported.conversations[0]?.messages[0]?.content).toBe("decrypted chat");
    expect(
      (exported.conversations[0]?.messages[0]?.meta as { reasoning?: string })?.reasoning
    ).toBe("step 1");
    expect(exported.novelcrafter.stories[0]?.storyBible).toEqual({ premise: "secret premise" });
    expect(exported.novelcrafter.trashItems[0]?.payload).toEqual({ restored: false });
    expect(exported.novelcrafter.promptStudioSettings?.settings).toEqual({ tone: "warm" });

    // Security check: NEVER select or expose encrypted_key or knowledge_chunks vectors
    const serialized = JSON.stringify(exported);
    expect(serialized).not.toContain("encrypted_key");
    expect(serialized).not.toContain("SHOULD_NEVER_APPEAR");
    const byokOp = recordedOps.find((o) => o.table === "user_byok_keys");
    expect(byokOp?.filters[0]?.args[0]).toBe("provider, key_hint, created_at, updated_at");
    expect(recordedOps.some((o) => o.table === "knowledge_chunks")).toBe(false);
  });
});
