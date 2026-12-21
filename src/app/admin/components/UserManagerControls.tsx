"use client";

import { Search } from "lucide-react";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import type { UserSortOption } from "@/lib/features/admin/adminValidators";
import type { Profile } from "./UserDetailModal";
import type { UserRankOption } from "./UserTableRow";

export type RankFilter = "all" | Profile["rank"];
export type StatusFilter = "all" | "active" | "blocked";

export interface UserSortOptionItem {
  value: UserSortOption;
  labelKey: "adminSortNewest" | "adminSortOldest" | "adminSortEmailAsc" | "adminSortRank";
}

interface UserFilterToolbarProps {
  searchInput: string;
  onSearchInputChange: (value: string) => void;
  rankFilter: RankFilter;
  onRankFilterChange: (value: RankFilter) => void;
  statusFilter: StatusFilter;
  onStatusFilterChange: (value: StatusFilter) => void;
  sortOption: UserSortOption;
  onSortOptionChange: (value: UserSortOption) => void;
  rankOptions: readonly UserRankOption[];
  sortOptions: readonly UserSortOptionItem[];
}

export function UserManagerSkeleton() {
  const { t } = useLanguage();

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

export function UserFilterToolbar({
  searchInput,
  onSearchInputChange,
  rankFilter,
  onRankFilterChange,
  statusFilter,
  onStatusFilterChange,
  sortOption,
  onSortOptionChange,
  rankOptions,
  sortOptions,
}: UserFilterToolbarProps) {
  const { t } = useLanguage();

  const filterSelects = [
    {
      label: t("userRank"),
      value: rankFilter,
      onChange: (v: string) => onRankFilterChange(v as RankFilter),
      items: [
        { value: "all", label: t("adminFilterAllRanks") },
        ...rankOptions.map((o) => ({ value: o.value, label: t(o.labelKey) })),
      ],
    },
    {
      label: t("userStatus"),
      value: statusFilter,
      onChange: (v: string) => onStatusFilterChange(v as StatusFilter),
      items: [
        { value: "all", label: t("adminFilterAllStatus") },
        { value: "active", label: t("userActive") },
        { value: "blocked", label: t("userBlocked") },
      ],
    },
    {
      label: t("adminSortLabel"),
      value: sortOption,
      onChange: (v: string) => onSortOptionChange(v as UserSortOption),
      items: sortOptions.map((o) => ({ value: o.value, label: t(o.labelKey) })),
    },
  ];

  return (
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
          onChange={(e) => onSearchInputChange(e.target.value)}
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
  );
}
