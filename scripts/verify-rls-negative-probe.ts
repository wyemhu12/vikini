/**
 * verify-rls-negative-probe.ts
 *
 * Negative Probe script covering all 26 active public tables (GET / POST / DELETE)
 * and all 10 SECURITY DEFINER RPCs.
 * Asserts anonymous requests are rejected with HTTP 401/403 or PostgreSQL code 42501.
 */
import path from "node:path";
import { pathToFileURL } from "node:url";

export interface TableProbeTarget {
  table: string;
  deleteFilter: string;
}

export interface RpcProbeTarget {
  name: string;
  body: Record<string, unknown>;
}

export interface ProbeResult {
  target: string;
  method: "GET" | "POST" | "DELETE" | "RPC";
  status: number;
  code?: string;
  message?: string;
  passed: boolean;
}

const ZERO_UUID = "00000000-0000-0000-0000-000000000000";

export const TABLE_PROBES: readonly TableProbeTarget[] = [
  { table: "admin_audit_logs", deleteFilter: `id=eq.${ZERO_UUID}` },
  { table: "conversations", deleteFilter: `id=eq.${ZERO_UUID}` },
  {
    table: "daily_ai_telemetry_rollups",
    deleteFilter: "date=eq.1970-01-01&feature=eq.__nonexistent_probe__&model=eq.__probe__",
  },
  {
    table: "daily_live_usage",
    deleteFilter: "user_id=eq.__nonexistent_probe__&date=eq.1970-01-01",
  },
  {
    table: "daily_message_counts",
    deleteFilter: "user_id=eq.__nonexistent_probe__&date=eq.1970-01-01",
  },
  {
    table: "daily_research_counts",
    deleteFilter: "user_id=eq.__nonexistent_probe__&date=eq.1970-01-01",
  },
  { table: "files", deleteFilter: `id=eq.${ZERO_UUID}` },
  { table: "gem_runs", deleteFilter: `id=eq.${ZERO_UUID}` },
  { table: "gem_versions", deleteFilter: `id=eq.${ZERO_UUID}` },
  { table: "gems", deleteFilter: `id=eq.${ZERO_UUID}` },
  { table: "knowledge_chunks", deleteFilter: `id=eq.${ZERO_UUID}` },
  { table: "knowledge_documents", deleteFilter: `id=eq.${ZERO_UUID}` },
  { table: "messages", deleteFilter: `id=eq.${ZERO_UUID}` },
  { table: "novelcrafter_chapters", deleteFilter: `id=eq.${ZERO_UUID}` },
  { table: "novelcrafter_codex_entries", deleteFilter: `id=eq.${ZERO_UUID}` },
  { table: "novelcrafter_history_cards", deleteFilter: `id=eq.${ZERO_UUID}` },
  { table: "novelcrafter_snapshots", deleteFilter: `id=eq.${ZERO_UUID}` },
  { table: "novelcrafter_stories", deleteFilter: `conversation_id=eq.${ZERO_UUID}` },
  { table: "novelcrafter_trash_items", deleteFilter: `id=eq.${ZERO_UUID}` },
  { table: "personas", deleteFilter: `id=eq.${ZERO_UUID}` },
  { table: "profiles", deleteFilter: `id=eq.${ZERO_UUID}` },
  { table: "projects", deleteFilter: `id=eq.${ZERO_UUID}` },
  { table: "rank_configs", deleteFilter: "rank=eq.__nonexistent_probe__" },
  { table: "research_tasks", deleteFilter: `id=eq.${ZERO_UUID}` },
  { table: "user_byok_keys", deleteFilter: "user_id=eq.__nonexistent_probe__&provider=eq.gemini" },
  { table: "user_prompt_studio_settings", deleteFilter: "user_id=eq.__nonexistent_probe__" },
];

export const RPC_PROBES: readonly RpcProbeTarget[] = [
  {
    name: "increment_daily_message_count",
    body: { p_user_id: "__rls_probe__", p_date: "1970-01-01" },
  },
  {
    name: "increment_daily_research_count",
    body: { p_user_id: "__rls_probe__", p_date: "1970-01-01" },
  },
  {
    name: "match_project_knowledge",
    body: {
      p_project_id: ZERO_UUID,
      p_user_id: "__rls_probe__",
      query_embedding: JSON.stringify(new Array(3072).fill(0)),
      match_threshold: 0.5,
      match_count: 5,
    },
  },
  {
    name: "get_project_storage_bytes",
    body: { p_project_id: ZERO_UUID, p_user_id: "__rls_probe__" },
  },
  {
    name: "try_consume_daily_message_quota",
    body: { p_user_id: "__rls_probe__", p_date: "1970-01-01", p_limit: 1 },
  },
  {
    name: "release_daily_message_quota",
    body: { p_user_id: "__rls_probe__", p_date: "1970-01-01" },
  },
  {
    name: "increment_daily_live_usage",
    body: { p_user_id: "__rls_probe__", p_date: "1970-01-01", p_mode: "dictation", p_seconds: 1 },
  },
  {
    name: "nc_save_story_atomic",
    body: {
      p_conversation_id: ZERO_UUID,
      p_user_id: "__rls_probe__",
      p_story: {},
      p_chapters: [],
      p_codex: [],
      p_snapshots: [],
      p_history: [],
      p_expected_version: 1,
    },
  },
  {
    name: "nc_patch_chapter_atomic",
    body: {
      p_conversation_id: ZERO_UUID,
      p_user_id: "__rls_probe__",
      p_client_chapter_id: "ch-1",
      p_expected_chapter_version: 1,
      p_chapter: {},
      p_snapshots: null,
    },
  },
  {
    name: "record_ai_telemetry_rollup",
    body: {
      p_date: "1970-01-01",
      p_feature: "__rls_probe__",
      p_model: "__rls_probe__",
      p_provider: "probe",
      p_input_tokens: 0,
      p_output_tokens: 0,
      p_cached_input_tokens: 0,
      p_estimated_cost_usd: 0,
      p_duration_ms: 0,
      p_ttft_ms: 0,
      p_has_ttft: false,
      p_is_error: false,
    },
  },
];

export function isAccessDeniedResponse(status: number, code?: string): boolean {
  return status === 401 || status === 403 || code === "42501";
}

async function runHttpProbe(
  url: string,
  method: "GET" | "POST" | "DELETE",
  key: string,
  target: string,
  label: ProbeResult["method"],
  body?: Record<string, unknown>
): Promise<ProbeResult> {
  try {
    const res = await fetch(url, {
      method,
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    const data = (await res.json().catch(() => ({}))) as { code?: string; message?: string };
    return {
      target,
      method: label,
      status: res.status,
      code: data.code,
      message: data.message,
      passed: isAccessDeniedResponse(res.status, data.code),
    };
  } catch (error: unknown) {
    return {
      target,
      method: label,
      status: 0,
      message: error instanceof Error ? error.message : "Unknown error",
      passed: false,
    };
  }
}

export async function main(): Promise<void> {
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "http://127.0.0.1:54321";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;

  if (!anonKey) {
    console.error("[-] ERROR: NEXT_PUBLIC_SUPABASE_ANON_KEY or SUPABASE_ANON_KEY is required.");
    console.error("[-] Provide it via environment variable to run this live probe.");
    process.exit(1);
  }

  console.warn(`[+] Starting RLS Negative Probe on: ${supabaseUrl}`);
  const results: ProbeResult[] = [];

  for (const target of TABLE_PROBES) {
    results.push(
      await runHttpProbe(
        `${supabaseUrl}/rest/v1/${target.table}?select=*&limit=1`,
        "GET",
        anonKey,
        target.table,
        "GET"
      )
    );
    results.push(
      await runHttpProbe(
        `${supabaseUrl}/rest/v1/${target.table}`,
        "POST",
        anonKey,
        target.table,
        "POST",
        {}
      )
    );
    results.push(
      await runHttpProbe(
        `${supabaseUrl}/rest/v1/${target.table}?${target.deleteFilter}`,
        "DELETE",
        anonKey,
        target.table,
        "DELETE"
      )
    );
  }

  for (const rpc of RPC_PROBES) {
    results.push(
      await runHttpProbe(
        `${supabaseUrl}/rest/v1/rpc/${rpc.name}`,
        "POST",
        anonKey,
        rpc.name,
        "RPC",
        rpc.body
      )
    );
  }

  console.warn("\n==================== RLS PROBE SUMMARY ====================");
  let allPassed = true;
  for (const r of results) {
    const statusIcon = r.passed ? "[PASS]" : "[FAIL]";
    console.warn(
      `${statusIcon} ${r.method} ${r.target} (HTTP ${r.status}, code: ${r.code || "N/A"})`
    );
    if (!r.passed) {
      allPassed = false;
      console.error(`       Message: ${r.message}`);
    }
  }
  console.warn("===========================================================\n");

  if (!allPassed) {
    console.error("[-] Verification failed: One or more targets did NOT deny anonymous access.");
    process.exit(1);
  }

  console.warn(
    `[+] All ${TABLE_PROBES.length} tables (GET/POST/DELETE) and ${RPC_PROBES.length} RPCs denied anonymous access.`
  );
}

const isMain =
  typeof process.argv[1] === "string" &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  main().catch((err: unknown) => {
    console.error("Fatal probe error:", err);
    process.exit(1);
  });
}
