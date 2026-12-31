"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { ScrollText, AlertCircle, Info, RotateCcw, Search, Code2, Loader2 } from "lucide-react";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";
import type { TranslationKey } from "@/lib/utils/translations";
import { formatDate } from "@/lib/utils/dateFormat";
import { logger } from "@/lib/utils/logger";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ADMIN_AUDIT_ACTIONS } from "@/lib/features/admin/adminValidators";

interface AuditLog {
  id: string;
  action: string;
  admin_id: string;
  admin_email: string | null;
  target_id: string | null;
  target_email: string | null;
  ip_address?: string | null;
  user_agent?: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

interface AuditLogResponse {
  data?: {
    logs?: AuditLog[];
    tableExists?: boolean;
    pagination?: { total: number; limit: number; offset: number; hasMore: boolean };
  };
  logs?: AuditLog[];
  tableExists?: boolean;
  pagination?: { total: number; limit: number; offset: number; hasMore: boolean };
}

const PAGE_SIZE = 30;

const ACTION_META: Record<string, { labelKey: TranslationKey; color: string }> = {
  CREATE_USER: { labelKey: "adminAuditActionCreateUser", color: "text-(--success)" },
  UPDATE_USER_RANK: { labelKey: "adminAuditActionUpdateUserRank", color: "text-(--accent)" },
  BLOCK_USER: { labelKey: "adminAuditActionBlockUser", color: "text-(--danger)" },
  UNBLOCK_USER: { labelKey: "adminAuditActionUnblockUser", color: "text-(--success)" },
  DELETE_USER: { labelKey: "adminAuditActionDeleteUser", color: "text-(--danger)" },
  BULK_UPDATE_USERS: { labelKey: "adminAuditActionBulkUpdateUsers", color: "text-(--accent)" },
  BULK_DELETE_USERS: { labelKey: "adminAuditActionBulkDeleteUsers", color: "text-(--danger)" },
  UPDATE_RANK_CONFIG: { labelKey: "adminAuditActionUpdateRankConfig", color: "text-(--accent)" },
  CREATE_GEM: { labelKey: "adminAuditActionCreateGem", color: "text-(--warning)" },
  UPDATE_GEM: { labelKey: "adminAuditActionUpdateGem", color: "text-(--warning)" },
  DELETE_GEM: { labelKey: "adminAuditActionDeleteGem", color: "text-(--danger)" },
  CREATE_PERSONA: { labelKey: "adminAuditActionCreatePersona", color: "text-(--warning)" },
  UPDATE_PERSONA: { labelKey: "adminAuditActionUpdatePersona", color: "text-(--warning)" },
  DELETE_PERSONA: { labelKey: "adminAuditActionDeletePersona", color: "text-(--danger)" },
};

function buildDetailChips(
  details: Record<string, unknown>,
  t: (key: TranslationKey) => string
): string[] {
  const chips: string[] = [];
  if (typeof details.count === "number") {
    chips.push(t("adminAuditDetailCount").replace("{count}", String(details.count)));
  }
  if (typeof details.rank === "string") {
    chips.push(t("adminAuditDetailRank").replace("{rank}", details.rank));
  }
  if (typeof details.previousRank === "string") {
    chips.push(t("adminAuditDetailPrevRank").replace("{rank}", details.previousRank));
  }
  if (typeof details.is_blocked === "boolean") {
    chips.push(
      t("adminAuditDetailBlocked").replace(
        "{state}",
        details.is_blocked ? t("userBlocked") : t("userActive")
      )
    );
  }
  if (typeof details.name === "string") {
    chips.push(t("adminAuditDetailName").replace("{name}", details.name));
  }
  if (Array.isArray(details.ranks) && details.ranks.length > 0) {
    chips.push(t("adminAuditDetailRanks").replace("{ranks}", details.ranks.map(String).join(", ")));
  }
  const updates = details.updates;
  if (updates && typeof updates === "object" && !Array.isArray(updates)) {
    const upd = updates as Record<string, unknown>;
    if (typeof upd.rank === "string") {
      chips.push(t("adminAuditDetailRank").replace("{rank}", upd.rank));
    }
    if (typeof upd.is_blocked === "boolean") {
      chips.push(
        t("adminAuditDetailBlocked").replace(
          "{state}",
          upd.is_blocked ? t("userBlocked") : t("userActive")
        )
      );
    }
  }
  const before = details.before;
  const after = details.after;
  if (
    before &&
    typeof before === "object" &&
    !Array.isArray(before) &&
    after &&
    typeof after === "object" &&
    !Array.isArray(after)
  ) {
    const bRec = before as Record<string, unknown>;
    const aRec = after as Record<string, unknown>;
    for (const key of ["rank", "is_blocked", "name", "version"]) {
      if (key in bRec && key in aRec && JSON.stringify(bRec[key]) !== JSON.stringify(aRec[key])) {
        chips.push(`${key}: ${String(bRec[key] ?? "—")} → ${String(aRec[key] ?? "—")}`);
      }
    }
  } else if (before && typeof before === "object" && !Array.isArray(before) && after === null) {
    chips.push(t("adminAuditDetailDeleted"));
  }
  return chips;
}

export default function AuditLogViewer() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [tableExists, setTableExists] = useState(true);

  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [actionFilter, setActionFilter] = useState<string>("all");
  const [expandedJsonIds, setExpandedJsonIds] = useState<Set<string>>(new Set());

  const { t, language } = useLanguage();
  const tRef = useRef(t);

  useEffect(() => {
    tRef.current = t;
  }, [t]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearchQuery(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchLogs = useCallback(
    async (offset: number, append: boolean) => {
      try {
        if (append) setLoadingMore(true);
        else setLoading(true);
        setError("");

        const params = new URLSearchParams({
          limit: String(PAGE_SIZE),
          offset: String(offset),
        });
        if (actionFilter !== "all") params.set("action", actionFilter);
        if (searchQuery) params.set("q", searchQuery);

        const res = await fetch(`/api/admin/audit-log?${params.toString()}`, {
          cache: "no-store",
        });
        if (!res.ok) throw new Error(tRef.current("adminAuditLoadFailed"));
        const json = (await res.json()) as AuditLogResponse;
        const data = json.data ?? json;
        const incoming = data.logs ?? [];

        setLogs((prev) => (append ? [...prev, ...incoming] : incoming));
        setTableExists(data.tableExists !== false);
        setTotal(data.pagination?.total ?? (append ? offset + incoming.length : incoming.length));
        setHasMore(Boolean(data.pagination?.hasMore));
      } catch (err: unknown) {
        logger.error("[AuditLogViewer] Failed to fetch audit logs:", err);
        setError(err instanceof Error ? err.message : tRef.current("adminAuditLoadFailed"));
      } finally {
        if (append) setLoadingMore(false);
        else setLoading(false);
      }
    },
    [actionFilter, searchQuery]
  );

  useEffect(() => {
    void fetchLogs(0, false);
  }, [fetchLogs]);

  const toggleRawJson = (id: string) => {
    setExpandedJsonIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const getActionLabel = (action: string) => {
    const entry = ACTION_META[action];
    if (entry) return { label: t(entry.labelKey), color: entry.color };
    return { label: action, color: "text-(--muted)" };
  };

  const hasFilters = Boolean(searchQuery) || actionFilter !== "all";

  if (loading) {
    return (
      <div role="status" className="space-y-3 py-2">
        <span className="sr-only">{t("adminAuditLoading")}</span>
        <Skeleton className="h-6 w-48" />
        {Array.from({ length: 4 }).map((_, idx) => (
          <Skeleton key={idx} className="h-20 w-full rounded-lg" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg bg-(--danger)/10 border border-(--danger)/30 text-(--danger)"
      >
        <div className="flex items-center gap-2">
          <AlertCircle aria-hidden="true" className="w-5 h-5 shrink-0" />
          <span className="text-sm font-medium">{error}</span>
        </div>
        <button
          type="button"
          onClick={() => void fetchLogs(0, false)}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium bg-(--raised) hover:bg-(--raised-hover) text-(--text) border border-(--line) transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
        >
          <RotateCcw aria-hidden="true" className="w-4 h-4" />
          {t("tryAgain")}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ScrollText aria-hidden="true" className="w-5 h-5 text-(--accent)" />
          <h2 className="text-xl font-semibold text-(--text)">{t("adminAuditLog")}</h2>
          <span className="text-sm text-(--muted)">({total})</span>
        </div>
        <button
          type="button"
          onClick={() => void fetchLogs(0, false)}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-(--raised) border border-(--line) text-(--muted) hover:text-(--text) hover:bg-(--raised-hover) transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
        >
          <RotateCcw aria-hidden="true" className="w-4 h-4" />
          {t("adminRefresh")}
        </button>
      </div>

      {/* Filter & Search toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <div className="relative flex-1 max-w-md">
          <Search
            aria-hidden="true"
            className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-(--faint)"
          />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            aria-label={t("adminAuditSearchPlaceholder")}
            placeholder={t("adminAuditSearchPlaceholder")}
            className="w-full pl-9 pr-3 py-2 bg-(--raised) border border-(--line) rounded-lg text-sm text-(--text) placeholder:text-(--faint) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
          />
        </div>

        <Select value={actionFilter} onValueChange={setActionFilter}>
          <SelectTrigger className="w-full sm:w-52" aria-label={t("adminAuditFilterAllActions")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("adminAuditFilterAllActions")}</SelectItem>
            {ADMIN_AUDIT_ACTIONS.map((act) => {
              const meta = ACTION_META[act];
              return (
                <SelectItem key={act} value={act}>
                  {meta ? t(meta.labelKey) : act}
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
      </div>

      {!tableExists && (
        <div className="flex items-start gap-3 p-4 rounded-lg bg-(--warning)/10 border border-(--warning)/20">
          <Info aria-hidden="true" className="w-5 h-5 text-(--warning) shrink-0 mt-0.5" />
          <div>
            <p className="text-sm text-(--warning) font-medium">{t("adminAuditMigrationNeeded")}</p>
            <p className="text-xs text-(--muted) mt-1">{t("adminAuditMigrationHint")}</p>
          </div>
        </div>
      )}

      {logs.length === 0 ? (
        <EmptyState
          icon={<ScrollText className="w-6 h-6" />}
          title={hasFilters ? t("adminAuditNoMatch") : t("adminAuditNoLogs")}
          action={
            hasFilters
              ? {
                  label: t("adminClearFilters"),
                  onClick: () => {
                    setSearchInput("");
                    setSearchQuery("");
                    setActionFilter("all");
                  },
                }
              : undefined
          }
        />
      ) : (
        <div className="space-y-2.5">
          {logs.map((log) => {
            const { label, color } = getActionLabel(log.action);
            const hasDetails = Boolean(log.details && Object.keys(log.details).length > 0);
            const chips = hasDetails ? buildDetailChips(log.details, t) : [];
            const isExpanded = expandedJsonIds.has(log.id);
            return (
              <div
                key={log.id}
                className="p-3.5 rounded-xl bg-(--raised) border border-(--line) hover:bg-(--raised-hover) transition-colors"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <span className={`text-sm font-semibold ${color}`}>{label}</span>
                  <span className="text-xs text-(--muted)">
                    {formatDate(log.created_at, language === "vi" ? "vi-VN" : "en-GB")}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-(--muted)">
                  <span>
                    {t("adminAuditBy")}:{" "}
                    <span className="text-(--text)">{log.admin_email || log.admin_id}</span>
                  </span>
                  {(log.target_email || log.target_id) && (
                    <span>
                      → <span className="text-(--text)">{log.target_email || log.target_id}</span>
                    </span>
                  )}
                  {log.ip_address && (
                    <span className="rounded bg-(--surface) border border-(--line) px-1.5 py-0.5 font-mono text-(--muted)">
                      {t("adminAuditDetailIp")}: {log.ip_address}
                    </span>
                  )}
                </div>

                {hasDetails && (
                  <div className="mt-2 space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {chips.map((chip, idx) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 rounded-md text-xs bg-(--surface) border border-(--line) text-(--muted)"
                        >
                          {chip}
                        </span>
                      ))}
                      <button
                        type="button"
                        onClick={() => toggleRawJson(log.id)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium text-(--accent) hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                      >
                        <Code2 aria-hidden="true" className="w-3 h-3" />
                        {isExpanded ? t("adminAuditHideRawJson") : t("adminAuditShowRawJson")}
                      </button>
                    </div>
                    {isExpanded && (
                      <div className="text-xs text-(--muted) font-mono bg-(--surface) border border-(--line) rounded-lg p-2.5 overflow-x-auto">
                        {JSON.stringify(log.details, null, 2)}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void fetchLogs(logs.length, true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-(--raised) border border-(--line) text-(--text) hover:bg-(--raised-hover) transition-colors disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
              >
                {loadingMore && <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />}
                {t("adminAuditLoadMore")}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
