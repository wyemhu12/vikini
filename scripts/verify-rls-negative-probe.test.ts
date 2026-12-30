import { describe, it, expect } from "vitest";
import { RPC_PROBES, TABLE_PROBES, isAccessDeniedResponse } from "./verify-rls-negative-probe";

describe("verify-rls-negative-probe", () => {
  it("imports cleanly without env vars and covers all 25 public tables and 9 SECURITY DEFINER RPCs", () => {
    const tables = new Set(TABLE_PROBES.map((t) => t.table));
    const rpcs = new Set(RPC_PROBES.map((r) => r.name));
    expect(TABLE_PROBES).toHaveLength(25);
    expect(tables.size).toBe(25);
    expect(RPC_PROBES).toHaveLength(9);
    expect(rpcs.size).toBe(9);
    const rpcByName = new Map(RPC_PROBES.map((r) => [r.name, r.body]));
    expect(rpcByName.get("match_project_knowledge")).toHaveProperty("p_user_id");
    expect(rpcByName.get("get_project_storage_bytes")).toHaveProperty("p_user_id");
  });

  it("maps deleteFilter to real PK columns for all 7 non-id tables", () => {
    const byTable = new Map(TABLE_PROBES.map((t) => [t.table, t.deleteFilter]));
    expect(byTable.get("rank_configs")).toContain("rank=eq.");
    expect(byTable.get("daily_message_counts")).toContain("user_id=eq.");
    expect(byTable.get("daily_research_counts")).toContain("user_id=eq.");
    expect(byTable.get("daily_live_usage")).toContain("user_id=eq.");
    expect(byTable.get("user_byok_keys")).toContain("provider=eq.");
    expect(byTable.get("user_prompt_studio_settings")).toContain("user_id=eq.");
    expect(byTable.get("novelcrafter_stories")).toContain("conversation_id=eq.");
    for (const [table, filter] of byTable.entries()) {
      expect(filter.length, `deleteFilter empty for ${table}`).toBeGreaterThan(0);
    }
  });

  it("classifies 401/403/42501 as denied and rejects 200/400/500 responses", () => {
    expect(isAccessDeniedResponse(401)).toBe(true);
    expect(isAccessDeniedResponse(403)).toBe(true);
    expect(isAccessDeniedResponse(400, "42501")).toBe(true);
    expect(isAccessDeniedResponse(200)).toBe(false);
    expect(isAccessDeniedResponse(400, "PGRST204")).toBe(false);
    expect(isAccessDeniedResponse(404, "PGRST202")).toBe(false);
    expect(isAccessDeniedResponse(500)).toBe(false);
  });
});
