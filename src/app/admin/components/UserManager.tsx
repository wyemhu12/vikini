"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  Users,
  AlertCircle,
  Search,
  CheckSquare,
  Square,
  RotateCcw,
  UserPlus,
  Trash2,
  Clock,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";
import { toast } from "@/lib/store/toastStore";
import { confirm } from "@/lib/store/confirmStore";
import { logger } from "@/lib/utils/logger";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import type { UserSortOption } from "@/lib/features/admin/adminValidators";
import UserDetailModal, { type Profile, type UserDetailStats } from "./UserDetailModal";
import UserTableRow, { type UserRankOption } from "./UserTableRow";
import AddUserDialog from "./AddUserDialog";

type RankFilter = "all" | Profile["rank"];
type StatusFilter = "all" | "active" | "blocked";

const PAGE_SIZE = 25;
const RANK_OPTIONS: readonly UserRankOption[] = [
  { value: "not_whitelisted", labelKey: "userNotWhitelisted" },
  { value: "basic", labelKey: "userBasic" },
  { value: "pro", labelKey: "userPro" },
  { value: "admin", labelKey: "userAdmin" },
];
const BULK_RANK_OPTIONS = RANK_OPTIONS.slice(0, 3);
const RANK_LABEL_MAP: Record<Profile["rank"], UserRankOption["labelKey"]> = {
  not_whitelisted: "userNotWhitelisted",
  basic: "userBasic",
  pro: "userPro",
  admin: "userAdmin",
};
const SORT_OPTIONS: ReadonlyArray<{
  value: UserSortOption;
  labelKey: "adminSortNewest" | "adminSortOldest" | "adminSortEmailAsc" | "adminSortRank";
}> = [
  { value: "newest", labelKey: "adminSortNewest" },
  { value: "oldest", labelKey: "adminSortOldest" },
  { value: "email_asc", labelKey: "adminSortEmailAsc" },
  { value: "rank", labelKey: "adminSortRank" },
];

const CHECKBOX_BTN_CLASS =
  "inline-flex h-9 w-9 md:h-7 md:w-7 items-center justify-center text-(--muted) hover:text-(--text) transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none rounded cursor-pointer";
const REFRESH_BTN_CLASS =
  "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-(--raised) border border-(--line) text-(--muted) hover:text-(--text) hover:bg-(--raised-hover) transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)";
const BULK_BTN_CLASS =
  "px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none cursor-pointer";
const PAGER_BTN_CLASS =
  "inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-(--raised) border border-(--line) text-(--text) hover:bg-(--raised-hover) transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)";

interface UserManagerProps {
  currentUserId: string;
  initialRankFilter?: RankFilter;
  pendingCount?: number;
  onUsersMutated?: () => void;
}

interface UsersResponse {
  data?: {
    users?: Profile[];
    pagination?: { total: number; limit: number; offset: number; hasMore: boolean };
  };
  users?: Profile[];
  pagination?: { total: number; limit: number; offset: number; hasMore: boolean };
}

async function adminUsersRequest(
  method: "PATCH" | "DELETE",
  payload: Record<string, unknown>,
  fallbackMsg: string
): Promise<void> {
  const res = await fetch("/api/admin/users", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (res.ok) return;
  const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } | string };
  throw new Error(typeof json.error === "string" ? json.error : json.error?.message || fallbackMsg);
}

export default function UserManager({
  currentUserId,
  initialRankFilter = "all",
  pendingCount = 0,
  onUsersMutated,
}: UserManagerProps) {
  const [users, setUsers] = useState<Profile[]>([]);
  const [totalUsers, setTotalUsers] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updating, setUpdating] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [rankFilter, setRankFilter] = useState<RankFilter>(initialRankFilter);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortOption, setSortOption] = useState<UserSortOption>("newest");
  const [offset, setOffset] = useState(0);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkRankValue, setBulkRankValue] = useState("");
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);

  const [detailUser, setDetailUser] = useState<Profile | null>(null);
  const [detailStats, setDetailStats] = useState<UserDetailStats | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const { t } = useLanguage();
  const tRef = useRef(t);
  const detailAbortRef = useRef<AbortController | null>(null);
  const detailReqIdRef = useRef(0);
  const isBulkBusyRef = useRef(false);

  useEffect(() => {
    tRef.current = t;
  }, [t]);

  useEffect(() => {
    setRankFilter(initialRankFilter);
    setOffset(0);
    setSelectedIds(new Set());
  }, [initialRankFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearchQuery(searchInput.trim());
      setOffset(0);
      setSelectedIds(new Set());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    return () => {
      detailAbortRef.current?.abort();
      detailAbortRef.current = null;
    };
  }, []);

  const fetchUsers = useCallback(
    async (targetOffset: number = offset) => {
      try {
        setLoading(true);
        setError("");
        const params = new URLSearchParams({
          limit: String(PAGE_SIZE),
          offset: String(targetOffset),
          sort: sortOption,
        });
        if (searchQuery) params.set("q", searchQuery);
        if (rankFilter !== "all") params.set("rank", rankFilter);
        if (statusFilter !== "all") params.set("status", statusFilter);

        const res = await fetch(`/api/admin/users?${params.toString()}`, { cache: "no-store" });
        if (!res.ok) throw new Error(tRef.current("adminLoadFailed"));

        const json = (await res.json()) as UsersResponse;
        const payload = json.data ?? json;
        const list = payload.users ?? [];
        const total = payload.pagination?.total ?? list.length;

        // Auto-step back when deleting the final rows on page N > 1
        if (list.length === 0 && targetOffset > 0) {
          const fallbackOffset = total > 0 ? Math.floor((total - 1) / PAGE_SIZE) * PAGE_SIZE : 0;
          if (fallbackOffset !== targetOffset) {
            setOffset(fallbackOffset);
            return;
          }
        }
        setUsers(list);
        setTotalUsers(total);
        setHasMore(Boolean(payload.pagination?.hasMore));
      } catch (err: unknown) {
        logger.error("[UserManager] Failed to load users:", err);
        setError(err instanceof Error ? err.message : tRef.current("adminLoadFailed"));
      } finally {
        setLoading(false);
      }
    },
    [offset, rankFilter, searchQuery, sortOption, statusFilter]
  );

  useEffect(() => {
    void fetchUsers(offset);
  }, [fetchUsers, offset]);

  const normalizedCurrentId = currentUserId.trim().toLowerCase();
  const isSelf = (userId: string) => {
    const m = users.find((u) => u.id === userId);
    if (!m) return userId.trim().toLowerCase() === normalizedCurrentId;
    return (
      m.id.trim().toLowerCase() === normalizedCurrentId ||
      m.email.trim().toLowerCase() === normalizedCurrentId
    );
  };
  const resetSelection = () => setSelectedIds(new Set());

  const closeUserDetail = useCallback(() => {
    detailReqIdRef.current += 1;
    detailAbortRef.current?.abort();
    detailAbortRef.current = null;
    setDetailUser(null);
    setDetailStats(null);
    setDetailLoading(false);
  }, []);

  const openUserDetail = useCallback(async (user: Profile) => {
    detailAbortRef.current?.abort();
    const controller = new AbortController();
    detailAbortRef.current = controller;
    const reqId = ++detailReqIdRef.current;
    setDetailUser(user);
    setDetailStats(null);
    setDetailLoading(true);
    try {
      const res = await fetch(
        `/api/admin/stats?userId=${encodeURIComponent(user.email || user.id)}`,
        { signal: controller.signal, cache: "no-store" }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { data?: UserDetailStats } & Partial<UserDetailStats>;
      if (detailReqIdRef.current !== reqId || controller.signal.aborted) return;
      setDetailStats(
        json.data ?? { conversations: json.conversations ?? 0, messages: json.messages ?? 0 }
      );
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") return;
      if (detailReqIdRef.current !== reqId || controller.signal.aborted) return;
      logger.error("[UserManager] Failed to load user detail stats:", err);
      toast.error(tRef.current("adminUserDetailFailed"));
    } finally {
      if (detailReqIdRef.current === reqId) setDetailLoading(false);
    }
  }, []);

  const afterMutation = async (removedIds?: string[]) => {
    resetSelection();
    if (removedIds && detailUser && removedIds.includes(detailUser.id)) closeUserDetail();
    onUsersMutated?.();
    await fetchUsers(offset);
  };

  const runSingleMutation = async (
    userId: string,
    method: "PATCH" | "DELETE",
    payload: Record<string, unknown>,
    successKey: "adminUserUpdated" | "adminUserRemoveSuccess",
    failKey: "adminUserUpdateFailed" | "adminUserRemoveFailed",
    onSuccessLocal?: () => void
  ) => {
    try {
      setUpdating(userId);
      await adminUsersRequest(method, payload, t(failKey));
      toast.success(t(successKey));
      onSuccessLocal?.();
      await afterMutation(method === "DELETE" ? [userId] : undefined);
    } catch (err: unknown) {
      logger.error("[UserManager] User action failed:", err);
      toast.error(err instanceof Error ? err.message : t(failKey));
    } finally {
      setUpdating(null);
    }
  };

  const handleRankChange = async (userId: string, newRank: Profile["rank"]) => {
    if (isSelf(userId)) return;
    const ok = await confirm({
      title: t("adminRankChangeConfirm"),
      description: t("adminRankChangeDesc"),
      variant: "danger",
      confirmLabel: t("adminConfirmAction"),
      cancelLabel: t("cancel"),
    });
    if (!ok) return;
    await runSingleMutation(
      userId,
      "PATCH",
      { userId, rank: newRank },
      "adminUserUpdated",
      "adminUserUpdateFailed",
      () => {
        if (detailUser?.id === userId) setDetailUser((p) => (p ? { ...p, rank: newRank } : null));
      }
    );
  };

  const handleToggleBlock = async (user: Profile) => {
    if (isSelf(user.id)) return;
    const nextBlocked = !user.is_blocked;
    const title = (nextBlocked ? t("adminUserBlockTitle") : t("adminUserUnblockTitle")).replace(
      "{email}",
      user.email
    );
    const ok = await confirm({
      title,
      description: nextBlocked ? t("adminUserBlockDesc") : t("adminUserUnblockDesc"),
      variant: nextBlocked ? "danger" : "default",
      confirmLabel: nextBlocked ? t("userBlock") : t("userUnblock"),
      cancelLabel: t("cancel"),
    });
    if (!ok) return;
    await runSingleMutation(
      user.id,
      "PATCH",
      { userId: user.id, is_blocked: nextBlocked },
      "adminUserUpdated",
      "adminUserUpdateFailed",
      () => {
        if (detailUser?.id === user.id)
          setDetailUser((p) => (p ? { ...p, is_blocked: nextBlocked } : null));
      }
    );
  };

  const handleRemoveUser = async (user: Profile) => {
    if (isSelf(user.id)) return;
    const ok = await confirm({
      title: t("adminUserRemoveTitle").replace("{email}", user.email),
      description: t("adminUserRemoveDesc"),
      variant: "danger",
      confirmLabel: t("adminUserRemove"),
      cancelLabel: t("cancel"),
    });
    if (!ok) return;
    await runSingleMutation(
      user.id,
      "DELETE",
      { userId: user.id },
      "adminUserRemoveSuccess",
      "adminUserRemoveFailed"
    );
  };

  const runBulkAction = async (opts: {
    method: "PATCH" | "DELETE";
    title: string;
    description: string;
    variant: "default" | "danger";
    confirmLabel: string;
    payloadExtra: Record<string, unknown>;
    successKey: "adminBulkSuccess" | "adminUserRemoveSuccess";
    failKey: "adminUsersUpdateFailed" | "adminUserRemoveFailed";
  }) => {
    if (isBulkBusyRef.current) return;
    const userIds = Array.from(selectedIds).filter((id) => !isSelf(id));
    if (userIds.length === 0) return;
    const ok = await confirm({
      title: opts.title,
      description: opts.description,
      variant: opts.variant,
      confirmLabel: opts.confirmLabel,
      cancelLabel: t("cancel"),
    });
    if (!ok) {
      setBulkRankValue("");
      return;
    }
    isBulkBusyRef.current = true;
    setUpdating("bulk");
    try {
      await adminUsersRequest(opts.method, { userIds, ...opts.payloadExtra }, t(opts.failKey));
      toast.success(t(opts.successKey));
      setBulkRankValue("");
      await afterMutation(opts.method === "DELETE" ? userIds : undefined);
    } catch (err: unknown) {
      logger.error("[UserManager] Bulk action failed:", err);
      toast.error(err instanceof Error ? err.message : t(opts.failKey));
      setBulkRankValue("");
    } finally {
      isBulkBusyRef.current = false;
      setUpdating(null);
    }
  };

  const handleBulkPatch = (updates: { rank?: Profile["rank"]; is_blocked?: boolean }) => {
    const count = String(Array.from(selectedIds).filter((id) => !isSelf(id)).length);
    const title =
      updates.rank !== undefined
        ? t("adminBulkRankTitle").replace("{count}", count)
        : updates.is_blocked
          ? t("adminBulkBlockTitle").replace("{count}", count)
          : t("adminBulkUnblockTitle").replace("{count}", count);
    const description =
      updates.rank !== undefined
        ? t("adminBulkRankDesc").replace("{rank}", t(RANK_LABEL_MAP[updates.rank]))
        : updates.is_blocked
          ? t("adminBulkBlockDesc")
          : t("adminBulkUnblockDesc");
    void runBulkAction({
      method: "PATCH",
      title,
      description,
      variant: updates.is_blocked === false ? "default" : "danger",
      confirmLabel: t("adminConfirmAction"),
      payloadExtra: updates,
      successKey: "adminBulkSuccess",
      failKey: "adminUsersUpdateFailed",
    });
  };

  const handleBulkRemove = () => {
    const count = String(Array.from(selectedIds).filter((id) => !isSelf(id)).length);
    void runBulkAction({
      method: "DELETE",
      title: t("adminBulkRemoveTitle").replace("{count}", count),
      description: t("adminBulkRemoveDesc"),
      variant: "danger",
      confirmLabel: t("adminBulkRemove"),
      payloadExtra: {},
      successKey: "adminUserRemoveSuccess",
      failKey: "adminUserRemoveFailed",
    });
  };

  const selectableUsers = users.filter((u) => !isSelf(u.id));
  const allSelectableSelected =
    selectableUsers.length > 0 && selectableUsers.every((u) => selectedIds.has(u.id));
  const toggleSelect = (id: string) => {
    if (isSelf(id)) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const toggleSelectAll = () =>
    setSelectedIds(allSelectableSelected ? new Set() : new Set(selectableUsers.map((u) => u.id)));

  const applyFilter =
    <T,>(setter: (v: T) => void) =>
    (v: T) => {
      setter(v);
      setOffset(0);
      resetSelection();
    };

  const hasActiveFilters = Boolean(searchQuery) || rankFilter !== "all" || statusFilter !== "all";
  const clearFilters = () => {
    setSearchInput("");
    setSearchQuery("");
    setRankFilter("all");
    setStatusFilter("all");
    setOffset(0);
    resetSelection();
  };
  const rangeFrom = totalUsers === 0 ? 0 : offset + 1;
  const rangeTo = Math.min(totalUsers, offset + users.length);

  const filterSelects = [
    {
      label: t("userRank"),
      value: rankFilter,
      onChange: (v: string) => applyFilter(setRankFilter)(v as RankFilter),
      items: [
        { value: "all", label: t("adminFilterAllRanks") },
        ...RANK_OPTIONS.map((o) => ({ value: o.value, label: t(o.labelKey) })),
      ],
    },
    {
      label: t("userStatus"),
      value: statusFilter,
      onChange: (v: string) => applyFilter(setStatusFilter)(v as StatusFilter),
      items: [
        { value: "all", label: t("adminFilterAllStatus") },
        { value: "active", label: t("userActive") },
        { value: "blocked", label: t("userBlocked") },
      ],
    },
    {
      label: t("adminSortLabel"),
      value: sortOption,
      onChange: (v: string) => applyFilter(setSortOption)(v as UserSortOption),
      items: SORT_OPTIONS.map((o) => ({ value: o.value, label: t(o.labelKey) })),
    },
  ];

  if (loading && users.length === 0 && !error) {
    return (
      <div role="status" className="space-y-4 py-2">
        <span className="sr-only">{t("userLoadingUsers")}</span>
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-9 w-28 rounded-lg" />
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <Skeleton className="h-10 flex-1" />
          <Skeleton className="h-10 w-full sm:w-40" />
          <Skeleton className="h-10 w-full sm:w-40" />
        </div>
        {Array.from({ length: 5 }).map((_, idx) => (
          <Skeleton key={idx} className="h-12 w-full rounded-lg" />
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
        <button type="button" onClick={() => void fetchUsers(offset)} className={REFRESH_BTN_CLASS}>
          <RotateCcw aria-hidden="true" className="w-4 h-4" />
          {t("tryAgain")}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Users aria-hidden="true" className="w-5 h-5 text-(--accent)" />
          <h2 className="text-xl font-semibold text-(--text)">{t("userManagement")}</h2>
          <span className="text-sm text-(--muted)">
            ({totalUsers} {t("userUsers")})
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchUsers(offset)}
            className={REFRESH_BTN_CLASS}
          >
            <RotateCcw aria-hidden="true" className="w-4 h-4" />
            {t("adminRefresh")}
          </button>
          <button
            type="button"
            onClick={() => setIsAddDialogOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium bg-(--accent) text-(--on-accent) hover:brightness-110 transition-[filter] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
          >
            <UserPlus aria-hidden="true" className="w-4 h-4" />
            {t("adminAddUserButton")}
          </button>
        </div>
      </div>

      {pendingCount > 0 && rankFilter !== "not_whitelisted" && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-(--warning)/10 border border-(--warning)/30">
          <div className="flex items-start gap-2.5 min-w-0">
            <Clock aria-hidden="true" className="w-5 h-5 text-(--warning) shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-(--warning)">
                {t("adminPendingBannerTitle").replace("{count}", String(pendingCount))}
              </p>
              <p className="text-xs text-(--muted)">{t("adminPendingBannerDesc")}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setRankFilter("not_whitelisted");
              setOffset(0);
              resetSelection();
            }}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-(--warning)/20 text-(--warning) border border-(--warning)/30 hover:bg-(--warning)/30 transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
          >
            {t("adminPendingViewAction")}
          </button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
        <div className="relative flex-1 min-w-0 sm:min-w-52">
          <Search
            aria-hidden="true"
            className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-(--faint)"
          />
          <input
            type="text"
            aria-label={t("adminSearchPlaceholder")}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={t("adminSearchPlaceholder")}
            className="w-full pl-9 pr-3 py-2 bg-(--raised) border border-(--line) rounded-lg text-sm text-(--text) placeholder:text-(--faint) focus:border-(--accent)/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) transition-colors"
          />
        </div>
        {filterSelects.map((fs) => (
          <Select key={fs.label} value={fs.value} onValueChange={fs.onChange}>
            <SelectTrigger className="w-full sm:w-40" aria-label={fs.label}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {fs.items.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ))}
      </div>

      {selectedIds.size > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-xl bg-(--soft) border border-(--accent)/25">
          <span className="text-sm font-medium text-(--accent)">
            {selectedIds.size} {t("adminBulkSelected")}
          </span>
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            <Select
              value={bulkRankValue}
              disabled={updating === "bulk"}
              onValueChange={(v) => {
                setBulkRankValue("");
                handleBulkPatch({ rank: v as Profile["rank"] });
              }}
            >
              <SelectTrigger className="w-40 h-auto py-1.5" aria-label={t("adminBulkSetRank")}>
                <SelectValue placeholder={t("adminBulkSetRank")} />
              </SelectTrigger>
              <SelectContent>
                {BULK_RANK_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {t(opt.labelKey)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <button
              type="button"
              onClick={() => handleBulkPatch({ is_blocked: true })}
              disabled={updating === "bulk"}
              className={`${BULK_BTN_CLASS} bg-(--danger)/15 text-(--danger) hover:bg-(--danger)/25 border-(--danger)/30`}
            >
              {t("adminBulkBlock")}
            </button>
            <button
              type="button"
              onClick={() => handleBulkPatch({ is_blocked: false })}
              disabled={updating === "bulk"}
              className={`${BULK_BTN_CLASS} bg-(--success)/15 text-(--success) hover:bg-(--success)/25 border-(--success)/30`}
            >
              {t("adminBulkUnblock")}
            </button>
            <button
              type="button"
              onClick={handleBulkRemove}
              disabled={updating === "bulk"}
              className={`${BULK_BTN_CLASS} inline-flex items-center gap-1 bg-(--raised) text-(--text) hover:text-(--danger) hover:bg-(--danger)/10 border-(--line) hover:border-(--danger)/30`}
            >
              <Trash2 aria-hidden="true" className="w-3.5 h-3.5" />
              {t("adminBulkRemove")}
            </button>
          </div>
        </div>
      )}

      {users.length === 0 ? (
        <EmptyState
          icon={<Users className="w-6 h-6" />}
          title={t("adminUsersEmptyTitle")}
          description={t("adminUsersEmptyDesc")}
          action={
            hasActiveFilters
              ? { label: t("adminClearFilters"), onClick: clearFilters }
              : { label: t("adminAddUserButton"), onClick: () => setIsAddDialogOpen(true) }
          }
        />
      ) : (
        <>
          <div
            className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) rounded-lg border border-(--line)"
            tabIndex={0}
            role="region"
            aria-label={t("userManagement")}
          >
            <table className="w-full">
              <thead className="bg-(--raised)">
                <tr className="border-b border-(--line)">
                  <th className="py-3 px-2 w-10">
                    <button
                      type="button"
                      onClick={toggleSelectAll}
                      aria-label={t("adminSelectAllUsers")}
                      aria-pressed={allSelectableSelected}
                      className={CHECKBOX_BTN_CLASS}
                    >
                      {allSelectableSelected ? (
                        <CheckSquare aria-hidden="true" className="w-4 h-4 text-(--accent)" />
                      ) : (
                        <Square aria-hidden="true" className="w-4 h-4" />
                      )}
                    </button>
                  </th>
                  <th className="text-left py-3 px-3 text-xs font-semibold text-(--muted)">
                    {t("userEmail")}
                  </th>
                  <th className="text-left py-3 px-3 text-xs font-semibold text-(--muted)">
                    {t("userRank")}
                  </th>
                  <th className="text-left py-3 px-3 text-xs font-semibold text-(--muted)">
                    {t("userStatus")}
                  </th>
                  <th className="text-left py-3 px-3 text-xs font-semibold text-(--muted)">
                    {t("userCreated")}
                  </th>
                  <th className="text-right py-3 px-3 text-xs font-semibold text-(--muted)">
                    {t("userActions")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <UserTableRow
                    key={user.id}
                    user={user}
                    isSelf={isSelf(user.id)}
                    isSelected={selectedIds.has(user.id)}
                    isUpdating={updating === user.id}
                    checkboxButtonClass={CHECKBOX_BTN_CLASS}
                    rankOptions={RANK_OPTIONS}
                    onToggleSelect={toggleSelect}
                    onOpenDetail={(u) => void openUserDetail(u)}
                    onRankChange={(id, r) => void handleRankChange(id, r)}
                    onToggleBlock={(u) => void handleToggleBlock(u)}
                    onRemoveUser={(u) => void handleRemoveUser(u)}
                  />
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs text-(--muted)">
              {t("adminPaginationSummary")
                .replace("{from}", String(rangeFrom))
                .replace("{to}", String(rangeTo))
                .replace("{total}", String(totalUsers))}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={offset === 0 || loading}
                onClick={() => {
                  resetSelection();
                  setOffset((prev) => Math.max(0, prev - PAGE_SIZE));
                }}
                className={PAGER_BTN_CLASS}
              >
                <ChevronLeft aria-hidden="true" className="w-4 h-4" />
                {t("adminPaginationPrev")}
              </button>
              <button
                type="button"
                disabled={!hasMore || loading}
                onClick={() => {
                  resetSelection();
                  setOffset((prev) => prev + PAGE_SIZE);
                }}
                className={PAGER_BTN_CLASS}
              >
                {t("adminPaginationNext")}
                <ChevronRight aria-hidden="true" className="w-4 h-4" />
              </button>
            </div>
          </div>
        </>
      )}

      <AddUserDialog
        open={isAddDialogOpen}
        onOpenChange={setIsAddDialogOpen}
        onCreated={async () => {
          setOffset(0);
          resetSelection();
          onUsersMutated?.();
          await fetchUsers(0);
        }}
      />
      <UserDetailModal
        user={detailUser}
        stats={detailStats}
        loading={detailLoading}
        isSelf={detailUser ? isSelf(detailUser.id) : false}
        isUpdating={detailUser ? updating === detailUser.id : false}
        onClose={closeUserDetail}
        onRankChange={(id, r) => void handleRankChange(id, r)}
        onToggleBlock={(u) => void handleToggleBlock(u)}
        onRemoveUser={(u) => void handleRemoveUser(u)}
      />
    </div>
  );
}
