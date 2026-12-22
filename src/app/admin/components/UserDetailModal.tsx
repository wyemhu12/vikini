"use client";

import { Loader2, KeyRound, Cpu, Lock, Unlock, Trash2, ScrollText } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";
import type { TranslationKey } from "@/lib/utils/translations";
import { formatDate } from "@/lib/utils/dateFormat";

export interface Profile {
  id: string;
  email: string;
  rank: "not_whitelisted" | "basic" | "pro" | "admin";
  is_blocked: boolean;
  created_at: string;
}

export interface UserDetailAuditLog {
  id: string;
  action: string;
  admin_email: string | null;
  admin_id?: string;
  created_at: string;
}

export interface UserDetailStats {
  conversations: number;
  messages: number;
  defaultModel?: string | null;
  byokProviders?: string[];
  todayMessages?: number;
  todayLiveSeconds?: {
    dictation: number;
    live1: number;
    liveDuplex: number;
    total: number;
  };
  recentAuditLogs?: UserDetailAuditLog[];
}

interface UserDetailModalProps {
  user: Profile | null;
  stats: UserDetailStats | null;
  loading: boolean;
  isSelf?: boolean;
  isUpdating?: boolean;
  onClose: () => void;
  onRankChange?: (id: string, rank: Profile["rank"], email: string) => void;
  onToggleBlock?: (user: Profile) => void;
  onRemoveUser?: (user: Profile) => void;
}

const RANK_LABEL_KEYS: Record<Profile["rank"], TranslationKey> = {
  not_whitelisted: "userNotWhitelisted",
  basic: "userBasic",
  pro: "userPro",
  admin: "userAdmin",
};

const AUDIT_ACTION_KEYS: Record<string, TranslationKey> = {
  CREATE_USER: "adminAuditActionCreateUser",
  UPDATE_USER_RANK: "adminAuditActionUpdateUserRank",
  BLOCK_USER: "adminAuditActionBlockUser",
  UNBLOCK_USER: "adminAuditActionUnblockUser",
  DELETE_USER: "adminAuditActionDeleteUser",
  BULK_UPDATE_USERS: "adminAuditActionBulkUpdateUsers",
  BULK_DELETE_USERS: "adminAuditActionBulkDeleteUsers",
};

const ALL_RANKS: readonly Profile["rank"][] = ["not_whitelisted", "basic", "pro", "admin"];

export default function UserDetailModal({
  user,
  stats,
  loading,
  isSelf = false,
  isUpdating = false,
  onClose,
  onRankChange,
  onToggleBlock,
  onRemoveUser,
}: UserDetailModalProps) {
  const { t, language } = useLanguage();
  const locale = language === "vi" ? "vi-VN" : "en-GB";
  const todayLiveMinutes = Math.round(((stats?.todayLiveSeconds?.total ?? 0) / 60) * 10) / 10;

  return (
    <Sheet
      open={Boolean(user)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        side="responsive"
        size="full"
        className="bg-(--surface) text-(--text) overflow-hidden"
      >
        <SheetHeader className="pr-12">
          <SheetTitle className="text-base">{t("adminUserDetail")}</SheetTitle>
          <SheetDescription className="break-all text-(--muted)">
            {user?.email ?? ""}
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Identity & Status */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-lg bg-(--raised) border border-(--line)">
              <div className="text-xs text-(--muted) mb-1">{t("userRank")}</div>
              <div className="text-sm font-medium text-(--text)">
                {user ? t(RANK_LABEL_KEYS[user.rank]) : "-"}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-(--raised) border border-(--line)">
              <div className="text-xs text-(--muted) mb-1">{t("userStatus")}</div>
              <span
                className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
                  user?.is_blocked
                    ? "bg-(--danger)/15 text-(--danger) border border-(--danger)/30"
                    : "bg-(--success)/15 text-(--success) border border-(--success)/30"
                }`}
              >
                {user?.is_blocked ? t("userBlocked") : t("userActive")}
              </span>
            </div>
          </div>

          {/* All-time totals */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-lg bg-(--raised) border border-(--line)">
              <div className="text-xs text-(--muted) mb-1">{t("adminUserConvs")}</div>
              <div className="text-lg font-semibold text-(--text)">
                {loading ? (
                  <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />
                ) : (
                  (stats?.conversations ?? "-")
                )}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-(--raised) border border-(--line)">
              <div className="text-xs text-(--muted) mb-1">{t("adminUserMsgs")}</div>
              <div className="text-lg font-semibold text-(--text)">
                {loading ? (
                  <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />
                ) : (
                  (stats?.messages ?? "-")
                )}
              </div>
            </div>
          </div>

          {/* Today's usage */}
          <div className="p-3 rounded-lg bg-(--raised) border border-(--line) space-y-2">
            <div className="text-xs font-semibold text-(--muted)">{t("adminUserTodayUsage")}</div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="text-xs text-(--muted)">{t("adminUserTodayMessages")}</div>
                <div className="text-sm font-semibold text-(--text)">
                  {loading ? "-" : (stats?.todayMessages ?? 0)}
                </div>
              </div>
              <div>
                <div className="text-xs text-(--muted)">{t("adminUserTodayLive")}</div>
                <div className="text-sm font-semibold text-(--text)">
                  {loading
                    ? "-"
                    : t("adminStatsLiveMinutes").replace("{minutes}", String(todayLiveMinutes))}
                </div>
              </div>
            </div>
          </div>

          {/* Model & BYOK */}
          <div className="grid grid-cols-1 gap-3">
            <div className="p-3 rounded-lg bg-(--raised) border border-(--line) flex items-start gap-2.5">
              <Cpu aria-hidden="true" className="w-4 h-4 text-(--accent) mt-0.5 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs text-(--muted)">{t("adminUserDefaultModel")}</div>
                <div className="text-sm font-medium text-(--text) break-all">
                  {loading ? "-" : stats?.defaultModel || t("adminUserDefaultModelSystem")}
                </div>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-(--raised) border border-(--line) flex items-start gap-2.5">
              <KeyRound aria-hidden="true" className="w-4 h-4 text-(--accent) mt-0.5 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs text-(--muted)">{t("adminUserByokTitle")}</div>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {loading ? (
                    <span className="text-sm text-(--muted)">-</span>
                  ) : stats?.byokProviders && stats.byokProviders.length > 0 ? (
                    stats.byokProviders.map((provider) => (
                      <span
                        key={provider}
                        className="px-2 py-0.5 rounded-full text-xs font-medium bg-(--soft) text-(--accent) border border-(--accent)/30"
                      >
                        {provider}
                      </span>
                    ))
                  ) : (
                    <span className="text-sm text-(--muted)">{t("adminUserByokNone")}</span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Joined date */}
          <div className="p-3 rounded-lg bg-(--raised) border border-(--line)">
            <div className="text-xs text-(--muted) mb-1">{t("adminUserJoined")}</div>
            <div className="text-sm font-medium text-(--text)">
              {user ? formatDate(user.created_at, locale) : "-"}
            </div>
          </div>

          {/* Recent audit logs */}
          <div className="p-3 rounded-lg bg-(--raised) border border-(--line) space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-(--muted)">
              <ScrollText aria-hidden="true" className="w-3.5 h-3.5" />
              {t("adminUserRecentAudit")}
            </div>
            {loading ? (
              <div className="py-2 flex items-center justify-center">
                <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin text-(--muted)" />
              </div>
            ) : !stats?.recentAuditLogs || stats.recentAuditLogs.length === 0 ? (
              <p className="text-xs text-(--muted)">{t("adminUserNoRecentAudit")}</p>
            ) : (
              <ul className="space-y-2">
                {stats.recentAuditLogs.map((log) => (
                  <li
                    key={log.id}
                    className="p-2 rounded-md bg-(--surface) border border-(--line) text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-(--text)">
                        {AUDIT_ACTION_KEYS[log.action]
                          ? t(AUDIT_ACTION_KEYS[log.action])
                          : log.action}
                      </span>
                      <span className="text-(--muted) shrink-0">
                        {formatDate(log.created_at, locale)}
                      </span>
                    </div>
                    <div className="text-(--muted) mt-0.5 truncate">
                      {t("adminAuditBy")}: {log.admin_email || log.admin_id || "-"}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Quick Actions */}
          {user && !isSelf && (onRankChange || onToggleBlock || onRemoveUser) && (
            <div className="p-3 rounded-lg bg-(--raised) border border-(--line) space-y-3">
              <div className="text-xs font-semibold text-(--muted)">
                {t("adminUserQuickActions")}
              </div>
              {onRankChange && (
                <Select
                  value={user.rank}
                  disabled={isUpdating}
                  onValueChange={(v) => onRankChange(user.id, v as Profile["rank"], user.email)}
                >
                  <SelectTrigger className="w-full" aria-label={`${t("userRank")}: ${user.email}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ALL_RANKS.map((r) => (
                      <SelectItem key={r} value={r}>
                        {t(RANK_LABEL_KEYS[r])}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              <div className="flex flex-wrap gap-2">
                {onToggleBlock && (
                  <button
                    type="button"
                    disabled={isUpdating}
                    onClick={() => onToggleBlock(user)}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border transition-colors disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) ${
                      user.is_blocked
                        ? "bg-(--success)/10 text-(--success) border-(--success)/30 hover:bg-(--success)/20"
                        : "bg-(--danger)/10 text-(--danger) border-(--danger)/30 hover:bg-(--danger)/20"
                    }`}
                  >
                    {user.is_blocked ? (
                      <Unlock aria-hidden="true" className="w-4 h-4" />
                    ) : (
                      <Lock aria-hidden="true" className="w-4 h-4" />
                    )}
                    {user.is_blocked ? t("userUnblock") : t("userBlock")}
                  </button>
                )}
                {onRemoveUser && (
                  <button
                    type="button"
                    disabled={isUpdating}
                    onClick={() => onRemoveUser(user)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border border-(--line) bg-(--surface) text-(--muted) hover:text-(--danger) hover:bg-(--danger)/10 hover:border-(--danger)/30 transition-colors disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                  >
                    <Trash2 aria-hidden="true" className="w-4 h-4" />
                    {t("adminUserRemove")}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
