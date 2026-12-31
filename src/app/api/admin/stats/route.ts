// Admin API route - System statistics and enriched per-user details
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { requireAdminUser } from "@/lib/features/auth/requireApprovedUser";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { runWithRequestContext } from "@/lib/core/requestContext.server";
import { AppError, DatabaseError, ValidationError } from "@/lib/utils/errors";
import { success, errorFromAppError, error, rateLimitError } from "@/lib/utils/apiResponse";
import { logger } from "@/lib/utils/logger";
import { isValidAdminUserId } from "@/lib/features/admin/adminValidators";

const statsLogger = logger.withContext("admin/stats");

const PAGE_SIZE = 1000;
const MAX_PAGES = 10;
const TREND_DAYS = 7;

interface ByokKeyRow {
  user_id: string;
}

interface LiveUsageRow {
  dictation_seconds: number | null;
  live_1_seconds: number | null;
  live_duplex_seconds: number | null;
}

interface AuditLogRow {
  id: string;
  action: string;
  admin_id: string;
  admin_email: string | null;
  target_id: string | null;
  target_email: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

function isMissingTableError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return err.code === "42P01" || (err.message ?? "").includes("does not exist");
}

function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

async function fetchBoundedPages<T>(
  fetchPage: (
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  label: string
): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;
    const { data, error: dbError } = await fetchPage(from, to);
    if (dbError) {
      throw new DatabaseError(`Failed to fetch ${label}: ${dbError.message}`);
    }
    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  return rows;
}

async function handleUserDetailStats(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  userIdParam: string
) {
  const trimmed = userIdParam.trim();
  if (!isValidAdminUserId(trimmed)) {
    throw new ValidationError("Invalid userId format");
  }

  let canonicalEmail = trimmed.toLowerCase();
  let profileId: string | null = null;
  let defaultModel: string | null = null;

  if (!canonicalEmail.includes("@")) {
    const { data: profileRow, error: profileErr } = await supabase
      .from("profiles")
      .select("id, email, default_model")
      .eq("id", trimmed)
      .maybeSingle();
    if (profileErr) {
      throw new DatabaseError(`Failed to resolve user email: ${profileErr.message}`);
    }
    if (profileRow) {
      profileId = typeof profileRow.id === "string" ? profileRow.id : null;
      if (profileRow.email) {
        canonicalEmail = String(profileRow.email).trim().toLowerCase();
      }
      defaultModel = typeof profileRow.default_model === "string" ? profileRow.default_model : null;
    }
  } else {
    const { data: profileRow, error: profileErr } = await supabase
      .from("profiles")
      .select("id, email, default_model")
      .eq("email", canonicalEmail)
      .maybeSingle();
    if (profileErr) {
      throw new DatabaseError(`Failed to resolve user profile: ${profileErr.message}`);
    }
    if (profileRow) {
      profileId = typeof profileRow.id === "string" ? profileRow.id : null;
      defaultModel = typeof profileRow.default_model === "string" ? profileRow.default_model : null;
    }
  }

  const todayDateStr = formatUtcDate(new Date());

  const auditByEmailPromise = supabase
    .from("admin_audit_logs")
    .select("*")
    .eq("target_email", canonicalEmail)
    .order("created_at", { ascending: false })
    .limit(10);

  const shouldQueryById = profileId !== null && profileId !== canonicalEmail;
  const auditByIdPromise = shouldQueryById
    ? supabase
        .from("admin_audit_logs")
        .select("*")
        .eq("target_id", profileId)
        .order("created_at", { ascending: false })
        .limit(10)
    : Promise.resolve({ data: [] as AuditLogRow[], error: null });

  const [convRes, msgRes, byokRes, dailyMsgRes, dailyLiveRes, auditByEmailRes, auditByIdRes] =
    await Promise.all([
      supabase
        .from("conversations")
        .select("*", { count: "exact", head: true })
        .eq("user_id", canonicalEmail),
      supabase
        .from("messages")
        .select("id, conversations!messages_conversation_id_fkey!inner(user_id)", {
          count: "exact",
          head: true,
        })
        .eq("conversations.user_id", canonicalEmail),
      supabase.from("user_byok_keys").select("provider").eq("user_id", canonicalEmail),
      supabase
        .from("daily_message_counts")
        .select("count")
        .eq("user_id", canonicalEmail)
        .eq("date", todayDateStr)
        .maybeSingle(),
      supabase
        .from("daily_live_usage")
        .select("dictation_seconds, live_1_seconds, live_duplex_seconds")
        .eq("user_id", canonicalEmail)
        .eq("date", todayDateStr)
        .maybeSingle(),
      auditByEmailPromise,
      auditByIdPromise,
    ]);

  if (convRes.error) {
    throw new DatabaseError(`Failed to fetch user conversation stats: ${convRes.error.message}`);
  }
  if (msgRes.error) {
    throw new DatabaseError(`Failed to fetch user message stats: ${msgRes.error.message}`);
  }
  if (byokRes.error) {
    throw new DatabaseError(`Failed to fetch user BYOK providers: ${byokRes.error.message}`);
  }
  if (dailyMsgRes.error) {
    throw new DatabaseError(`Failed to fetch user daily messages: ${dailyMsgRes.error.message}`);
  }
  if (dailyLiveRes.error) {
    throw new DatabaseError(`Failed to fetch user daily live usage: ${dailyLiveRes.error.message}`);
  }
  if (auditByEmailRes.error && !isMissingTableError(auditByEmailRes.error)) {
    throw new DatabaseError(`Failed to fetch user audit logs: ${auditByEmailRes.error.message}`);
  }
  if (auditByIdRes.error && !isMissingTableError(auditByIdRes.error)) {
    throw new DatabaseError(`Failed to fetch user audit logs: ${auditByIdRes.error.message}`);
  }

  const byokProviders = Array.isArray(byokRes.data)
    ? Array.from(
        new Set(
          byokRes.data
            .map((r) => (typeof r.provider === "string" ? r.provider : ""))
            .filter(Boolean)
        )
      )
    : [];

  const liveRow = (dailyLiveRes.data as LiveUsageRow | null) ?? null;
  const dictation = Number(liveRow?.dictation_seconds ?? 0) || 0;
  const live1 = Number(liveRow?.live_1_seconds ?? 0) || 0;
  const liveDuplex = Number(liveRow?.live_duplex_seconds ?? 0) || 0;

  const auditMap = new Map<string, AuditLogRow>();
  const rawAuditRows = [
    ...((!auditByEmailRes.error && Array.isArray(auditByEmailRes.data)
      ? auditByEmailRes.data
      : []) as AuditLogRow[]),
    ...((!auditByIdRes.error && Array.isArray(auditByIdRes.data)
      ? auditByIdRes.data
      : []) as AuditLogRow[]),
  ];
  for (const row of rawAuditRows) {
    if (row?.id && !auditMap.has(row.id)) {
      auditMap.set(row.id, row);
    }
  }
  const recentAuditLogs = Array.from(auditMap.values())
    .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""))
    .slice(0, 10);

  return success({
    conversations: convRes.count || 0,
    messages: msgRes.count || 0,
    defaultModel,
    byokProviders,
    todayMessages: Number((dailyMsgRes.data as { count?: number } | null)?.count ?? 0) || 0,
    todayLiveSeconds: {
      dictation,
      live1,
      liveDuplex,
      total: dictation + live1 + liveDuplex,
    },
    recentAuditLogs,
  });
}

// GET: Fetch system statistics (or enriched user-specific stats with ?userId=xxx)
export async function GET(req: NextRequest) {
  return runWithRequestContext(req, async () => {
    try {
      const { userId } = await requireAdminUser({ req, route: "/api/admin/stats" });
      const rl = await consumeRateLimit(`admin-stats:${userId}`, { limit: 20, windowSeconds: 60 });
      if (!rl.allowed) {
        return rateLimitError("Too many admin stats requests. Please wait.", rl.retryAfterSeconds);
      }

      const supabase = getSupabaseAdmin();
      const userIdParam = req.nextUrl.searchParams.get("userId");

      if (userIdParam) {
        return await handleUserDetailStats(supabase, userIdParam);
      }

      // Global stats (head-only exact counts avoid PostgREST 1,000-row cap)
      const todayStart = new Date();
      todayStart.setUTCHours(0, 0, 0, 0);
      const todayIso = todayStart.toISOString();
      const todayDateStr = formatUtcDate(todayStart);

      const [
        profilesTotal,
        profilesBlocked,
        profilesAdmin,
        profilesPro,
        profilesBasic,
        profilesNotWhitelisted,
        totalConvs,
        todayConvs,
        todayMsgs,
      ] = await Promise.all([
        supabase.from("profiles").select("*", { count: "exact", head: true }),
        supabase
          .from("profiles")
          .select("*", { count: "exact", head: true })
          .eq("is_blocked", true),
        supabase.from("profiles").select("*", { count: "exact", head: true }).eq("rank", "admin"),
        supabase.from("profiles").select("*", { count: "exact", head: true }).eq("rank", "pro"),
        supabase.from("profiles").select("*", { count: "exact", head: true }).eq("rank", "basic"),
        supabase
          .from("profiles")
          .select("*", { count: "exact", head: true })
          .eq("rank", "not_whitelisted"),
        supabase.from("conversations").select("*", { count: "exact", head: true }),
        supabase
          .from("conversations")
          .select("*", { count: "exact", head: true })
          .gte("created_at", todayIso),
        supabase
          .from("messages")
          .select("*", { count: "exact", head: true })
          .gte("created_at", todayIso),
      ]);

      const coreResults = [
        profilesTotal,
        profilesBlocked,
        profilesAdmin,
        profilesPro,
        profilesBasic,
        profilesNotWhitelisted,
        totalConvs,
        todayConvs,
        todayMsgs,
      ];
      for (const result of coreResults) {
        if (result.error) {
          throw new DatabaseError(`Failed to fetch stats: ${result.error.message}`);
        }
      }

      // Bounded pagination for BYOK user count (never selects encrypted_key or key_hint)
      // and today's Live Voice usage aggregation
      const [byokRows, liveRows] = await Promise.all([
        fetchBoundedPages<ByokKeyRow>(
          (from, to) =>
            supabase
              .from("user_byok_keys")
              .select("user_id")
              .order("user_id", { ascending: true })
              .order("provider", { ascending: true })
              .range(from, to),
          "BYOK users"
        ),
        fetchBoundedPages<LiveUsageRow>(
          (from, to) =>
            supabase
              .from("daily_live_usage")
              .select("dictation_seconds, live_1_seconds, live_duplex_seconds")
              .eq("date", todayDateStr)
              .order("user_id", { ascending: true })
              .range(from, to),
          "daily live usage"
        ),
      ]);

      const byokUserSet = new Set<string>();
      for (const row of byokRows) {
        if (typeof row.user_id === "string" && row.user_id) {
          byokUserSet.add(row.user_id.toLowerCase());
        }
      }

      let dictationSeconds = 0;
      let live1Seconds = 0;
      let liveDuplexSeconds = 0;
      let liveActiveUsers = 0;
      for (const row of liveRows) {
        const d = Number(row.dictation_seconds ?? 0) || 0;
        const l1 = Number(row.live_1_seconds ?? 0) || 0;
        const ld = Number(row.live_duplex_seconds ?? 0) || 0;
        dictationSeconds += d;
        live1Seconds += l1;
        liveDuplexSeconds += ld;
        if (d + l1 + ld > 0) liveActiveUsers += 1;
      }

      // 7-day UTC trend series using head-only exact counts (reuses todayConvs/todayMsgs)
      const dayRanges: Array<{ date: string; startIso: string; endIso: string; isToday: boolean }> =
        [];
      for (let offset = TREND_DAYS - 1; offset >= 0; offset--) {
        const start = new Date(todayStart.getTime() - offset * 86_400_000);
        const end = new Date(start.getTime() + 86_400_000);
        dayRanges.push({
          date: formatUtcDate(start),
          startIso: start.toISOString(),
          endIso: end.toISOString(),
          isToday: offset === 0,
        });
      }

      const dailySeries = await Promise.all(
        dayRanges.map(async ({ date, startIso, endIso, isToday }) => {
          const [convRes, msgRes, newUserRes] = await Promise.all([
            isToday
              ? Promise.resolve({ count: todayConvs.count || 0, error: null })
              : supabase
                  .from("conversations")
                  .select("*", { count: "exact", head: true })
                  .gte("created_at", startIso)
                  .lt("created_at", endIso),
            isToday
              ? Promise.resolve({ count: todayMsgs.count || 0, error: null })
              : supabase
                  .from("messages")
                  .select("*", { count: "exact", head: true })
                  .gte("created_at", startIso)
                  .lt("created_at", endIso),
            supabase
              .from("profiles")
              .select("*", { count: "exact", head: true })
              .gte("created_at", startIso)
              .lt("created_at", endIso),
          ]);

          if (convRes.error || msgRes.error || newUserRes.error) {
            const msg =
              convRes.error?.message || msgRes.error?.message || newUserRes.error?.message || "";
            throw new DatabaseError(`Failed to fetch daily trend stats: ${msg}`);
          }

          return {
            date,
            conversations: convRes.count || 0,
            messages: msgRes.count || 0,
            newUsers: newUserRes.count || 0,
          };
        })
      );

      const totalUsers = profilesTotal.count || 0;
      const blockedUsers = profilesBlocked.count || 0;

      // D9-F01: Observability-only aggregate AI telemetry rollups queried AFTER dailySeries
      // so existing mock queue indices (0..30) in stats/route.test.ts remain intact.
      const aiTelemetryToday = {
        requestCount: 0,
        errorCount: 0,
        inputTokens: 0,
        outputTokens: 0,
        cachedInputTokens: 0,
        estimatedCostUsd: 0,
        avgTtftMs: null as number | null,
        byFeature: {} as Record<string, { requests: number; tokens: number; costUsd: number }>,
        byModel: {} as Record<string, { requests: number; tokens: number; costUsd: number }>,
      };
      const telemetryRes = (await supabase
        .from("daily_ai_telemetry_rollups")
        .select(
          "feature, model, request_count, error_count, input_tokens, output_tokens, cached_input_tokens, estimated_cost_usd, total_ttft_ms, ttft_sample_count"
        )
        .eq("date", todayDateStr)) as {
        data?: Array<Record<string, unknown>> | null;
        error?: { code?: string; message?: string } | null;
      };
      if (telemetryRes && !telemetryRes.error && Array.isArray(telemetryRes.data)) {
        let totalTtftMs = 0;
        let ttftSamples = 0;
        for (const row of telemetryRes.data) {
          const reqCount = Number(row.request_count ?? 0) || 0;
          const errCount = Number(row.error_count ?? 0) || 0;
          const inTok = Number(row.input_tokens ?? 0) || 0;
          const outTok = Number(row.output_tokens ?? 0) || 0;
          const cachedTok = Number(row.cached_input_tokens ?? 0) || 0;
          const costUsd = Number(row.estimated_cost_usd ?? 0) || 0;
          const feature = typeof row.feature === "string" ? row.feature : "unknown";
          const model = typeof row.model === "string" ? row.model : "unknown";

          aiTelemetryToday.requestCount += reqCount;
          aiTelemetryToday.errorCount += errCount;
          aiTelemetryToday.inputTokens += inTok;
          aiTelemetryToday.outputTokens += outTok;
          aiTelemetryToday.cachedInputTokens += cachedTok;
          aiTelemetryToday.estimatedCostUsd += costUsd;
          totalTtftMs += Number(row.total_ttft_ms ?? 0) || 0;
          ttftSamples += Number(row.ttft_sample_count ?? 0) || 0;

          const featAgg = aiTelemetryToday.byFeature[feature] ?? {
            requests: 0,
            tokens: 0,
            costUsd: 0,
          };
          featAgg.requests += reqCount;
          featAgg.tokens += inTok + outTok;
          featAgg.costUsd += costUsd;
          aiTelemetryToday.byFeature[feature] = featAgg;

          const modelAgg = aiTelemetryToday.byModel[model] ?? {
            requests: 0,
            tokens: 0,
            costUsd: 0,
          };
          modelAgg.requests += reqCount;
          modelAgg.tokens += inTok + outTok;
          modelAgg.costUsd += costUsd;
          aiTelemetryToday.byModel[model] = modelAgg;
        }
        aiTelemetryToday.estimatedCostUsd =
          Math.round(aiTelemetryToday.estimatedCostUsd * 1e8) / 1e8;
        aiTelemetryToday.avgTtftMs = ttftSamples > 0 ? Math.round(totalTtftMs / ttftSamples) : null;
      } else if (telemetryRes?.error && !isMissingTableError(telemetryRes.error)) {
        statsLogger.warn("Failed to query daily_ai_telemetry_rollups", {
          code: telemetryRes.error.code,
          message: telemetryRes.error.message,
        });
      }

      return success({
        users: {
          total: totalUsers,
          active: Math.max(0, totalUsers - blockedUsers),
          blocked: blockedUsers,
          byRank: {
            admin: profilesAdmin.count || 0,
            pro: profilesPro.count || 0,
            basic: profilesBasic.count || 0,
            not_whitelisted: profilesNotWhitelisted.count || 0,
          },
        },
        conversations: { total: totalConvs.count || 0, today: todayConvs.count || 0 },
        messages: { today: todayMsgs.count || 0 },
        byokUsers: byokUserSet.size,
        liveUsageToday: {
          dictationSeconds,
          live1Seconds,
          liveDuplexSeconds,
          totalSeconds: dictationSeconds + live1Seconds + liveDuplexSeconds,
          activeUsers: liveActiveUsers,
        },
        dailySeries,
        aiTelemetryToday,
      });
    } catch (err: unknown) {
      if (err instanceof AppError) return errorFromAppError(err);
      return error("Failed to fetch stats", 500);
    }
  });
}
