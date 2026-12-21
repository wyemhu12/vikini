"use client";

import { Trash2 } from "lucide-react";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import type { Profile } from "./UserDetailModal";
import type { UserRankOption } from "./UserTableRow";

const BULK_BTN_CLASS =
  "px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none cursor-pointer";

interface UserBulkActionsBarProps {
  selectedCount: number;
  bulkRankValue: string;
  bulkRankOptions: readonly UserRankOption[];
  isBusy: boolean;
  onBulkRankSelect: (rank: Profile["rank"]) => void;
  onBulkBlock: () => void;
  onBulkUnblock: () => void;
  onBulkRemove: () => void;
}

export default function UserBulkActionsBar({
  selectedCount,
  bulkRankValue,
  bulkRankOptions,
  isBusy,
  onBulkRankSelect,
  onBulkBlock,
  onBulkUnblock,
  onBulkRemove,
}: UserBulkActionsBarProps) {
  const { t } = useLanguage();

  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-xl bg-(--soft) border border-(--accent)/25">
      <span className="text-sm font-medium text-(--accent)">
        {selectedCount} {t("adminBulkSelected")}
      </span>
      <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
        <Select
          value={bulkRankValue}
          disabled={isBusy}
          onValueChange={(v) => onBulkRankSelect(v as Profile["rank"])}
        >
          <SelectTrigger className="w-40 h-auto py-1.5" aria-label={t("adminBulkSetRank")}>
            <SelectValue placeholder={t("adminBulkSetRank")} />
          </SelectTrigger>
          <SelectContent>
            {bulkRankOptions.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {t(opt.labelKey)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <button
          type="button"
          onClick={onBulkBlock}
          disabled={isBusy}
          className={`${BULK_BTN_CLASS} bg-(--danger)/15 text-(--danger) hover:bg-(--danger)/25 border-(--danger)/30`}
        >
          {t("adminBulkBlock")}
        </button>
        <button
          type="button"
          onClick={onBulkUnblock}
          disabled={isBusy}
          className={`${BULK_BTN_CLASS} bg-(--success)/15 text-(--success) hover:bg-(--success)/25 border-(--success)/30`}
        >
          {t("adminBulkUnblock")}
        </button>
        <button
          type="button"
          onClick={onBulkRemove}
          disabled={isBusy}
          className={`${BULK_BTN_CLASS} inline-flex items-center gap-1 bg-(--raised) text-(--text) hover:text-(--danger) hover:bg-(--danger)/10 border-(--line) hover:border-(--danger)/30`}
        >
          <Trash2 aria-hidden="true" className="w-3.5 h-3.5" />
          {t("adminBulkRemove")}
        </button>
      </div>
    </div>
  );
}
