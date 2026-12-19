"use client";

import {
  Loader2,
  ShieldAlert,
  CheckSquare,
  Square,
  Trash2,
  Lock,
  Unlock,
  CheckCircle2,
} from "lucide-react";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";
import type { TranslationKey } from "@/lib/utils/translations";
import { formatDate } from "@/lib/utils/dateFormat";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import type { Profile } from "./UserDetailModal";

export interface UserRankOption {
  readonly value: Profile["rank"];
  readonly labelKey: TranslationKey;
}

export interface UserTableRowProps {
  user: Profile;
  isSelf: boolean;
  isSelected: boolean;
  isUpdating: boolean;
  checkboxButtonClass: string;
  rankOptions: readonly UserRankOption[];
  onToggleSelect: (id: string) => void;
  onOpenDetail: (user: Profile) => void;
  onRankChange: (id: string, rank: Profile["rank"], email: string) => void;
  onToggleBlock: (user: Profile) => void;
  onRemoveUser: (user: Profile) => void;
}

const RANK_BADGE_CLASSES: Record<Profile["rank"], string> = {
  admin: "bg-(--warning)/15 text-(--warning) border border-(--warning)/30",
  pro: "bg-(--soft) text-(--accent) border border-(--accent)/30",
  basic: "bg-(--success)/15 text-(--success) border border-(--success)/30",
  not_whitelisted: "bg-(--raised) text-(--muted) border border-(--line)",
};

function getEmailInitial(email: string): string {
  const ch = email.trim().charAt(0);
  return ch ? ch.toUpperCase() : "?";
}

export default function UserTableRow({
  user,
  isSelf,
  isSelected,
  isUpdating,
  checkboxButtonClass,
  rankOptions,
  onToggleSelect,
  onOpenDetail,
  onRankChange,
  onToggleBlock,
  onRemoveUser,
}: UserTableRowProps) {
  const { t, language } = useLanguage();
  const isPending = user.rank === "not_whitelisted";

  return (
    <tr
      className={`border-b border-(--line) transition-colors hover:bg-(--raised-hover) ${isSelf ? "bg-(--soft)/30" : ""}`}
    >
      <td className="py-3 px-2 align-middle">
        {!isSelf && (
          <button
            type="button"
            onClick={() => onToggleSelect(user.id)}
            aria-label={`${t("adminSelectUser")}: ${user.email}`}
            aria-pressed={isSelected}
            className={checkboxButtonClass}
          >
            {isSelected ? (
              <CheckSquare aria-hidden="true" className="w-4 h-4 text-(--accent)" />
            ) : (
              <Square aria-hidden="true" className="w-4 h-4" />
            )}
          </button>
        )}
      </td>

      <td className="py-3 px-3 text-sm text-(--text) align-middle">
        <button
          type="button"
          onClick={() => onOpenDetail(user)}
          className="flex items-center gap-2.5 hover:text-(--accent) transition-colors text-left focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none rounded cursor-pointer max-w-xs"
        >
          <span
            aria-hidden="true"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-(--soft) text-(--accent) text-xs font-semibold border border-(--accent)/20"
          >
            {getEmailInitial(user.email)}
          </span>
          <span className="truncate font-medium">{user.email}</span>
          {isSelf && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-(--soft) text-(--accent) border border-(--accent)/30 shrink-0">
              <ShieldAlert aria-hidden="true" className="w-3 h-3" />
              {t("adminSelfLabel")}
            </span>
          )}
        </button>
      </td>

      <td className="py-3 px-3 align-middle">
        <div className="flex flex-col gap-1.5">
          <Select
            value={user.rank}
            onValueChange={(v) => onRankChange(user.id, v as Profile["rank"], user.email)}
            disabled={isSelf || isUpdating}
          >
            <SelectTrigger
              className={`w-36 h-auto py-1.5 text-xs font-medium ${RANK_BADGE_CLASSES[user.rank]}`}
              aria-label={`${t("userRank")}: ${user.email}`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {rankOptions.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {t(opt.labelKey)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {isPending && !isSelf && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={isUpdating}
                onClick={() => onRankChange(user.id, "basic", user.email)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-(--success)/15 text-(--success) hover:bg-(--success)/25 border border-(--success)/30 transition-colors disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
              >
                <CheckCircle2 aria-hidden="true" className="w-3 h-3" />
                {t("adminQuickApproveBasic")}
              </button>
              <button
                type="button"
                disabled={isUpdating}
                onClick={() => onRankChange(user.id, "pro", user.email)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-(--soft) text-(--accent) hover:bg-(--raised-hover) border border-(--accent)/30 transition-colors disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
              >
                {t("adminQuickApprovePro")}
              </button>
            </div>
          )}
        </div>
      </td>

      <td className="py-3 px-3 align-middle">
        <span
          className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap ${
            user.is_blocked
              ? "bg-(--danger)/10 text-(--danger) border border-(--danger)/30"
              : "bg-(--success)/10 text-(--success) border border-(--success)/30"
          }`}
        >
          {user.is_blocked ? t("userBlocked") : t("userActive")}
        </span>
      </td>

      <td className="py-3 px-3 text-sm text-(--muted) whitespace-nowrap align-middle">
        {formatDate(user.created_at, language === "vi" ? "vi-VN" : "en-GB")}
      </td>

      <td className="py-3 px-3 text-right align-middle">
        <div className="inline-flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => onToggleBlock(user)}
            disabled={isSelf || isUpdating}
            aria-label={`${user.is_blocked ? t("userUnblock") : t("userBlock")}: ${user.email}`}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none cursor-pointer whitespace-nowrap ${
              user.is_blocked
                ? "bg-(--success)/10 text-(--success) hover:bg-(--success)/20 border border-(--success)/30"
                : "bg-(--danger)/10 text-(--danger) hover:bg-(--danger)/20 border border-(--danger)/30"
            }`}
          >
            {isUpdating ? (
              <Loader2 aria-hidden="true" className="w-3.5 h-3.5 animate-spin" />
            ) : user.is_blocked ? (
              <Unlock aria-hidden="true" className="w-3.5 h-3.5" />
            ) : (
              <Lock aria-hidden="true" className="w-3.5 h-3.5" />
            )}
            <span>{user.is_blocked ? t("userUnblock") : t("userBlock")}</span>
          </button>

          <button
            type="button"
            onClick={() => onRemoveUser(user)}
            disabled={isSelf || isUpdating}
            aria-label={`${t("adminUserRemove")}: ${user.email}`}
            title={t("adminUserRemove")}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-(--line) bg-(--raised) text-(--muted) hover:text-(--danger) hover:bg-(--danger)/10 hover:border-(--danger)/30 transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none cursor-pointer"
          >
            <Trash2 aria-hidden="true" className="w-4 h-4" />
          </button>
        </div>
      </td>
    </tr>
  );
}
