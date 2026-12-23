"use client";

import React, { useState } from "react";
import { Check, ChevronDown, Lock } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  ACTIVE_IMAGE_MODEL_IDS,
  canSelectImageModel,
  IMAGE_MODEL_CAPABILITIES,
  type ActiveImageModelId,
  type ImageAccessContext,
} from "@/lib/features/image-gen/modelCapabilities";
import { cn } from "@/lib/utils/cn";
import { useLanguage } from "../hooks/useLanguage";

export interface ChatImageModelSelectorProps {
  value: ActiveImageModelId;
  onChange: (modelId: ActiveImageModelId) => void;
  accessCtx: ImageAccessContext;
  disabled?: boolean;
  expandDown?: boolean;
}

export function ChatImageModelSelector({
  value,
  onChange,
  accessCtx,
  disabled = false,
  expandDown = false,
}: ChatImageModelSelectorProps) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const currentSpec = IMAGE_MODEL_CAPABILITIES[value];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={t("chatImageModelSelectLabel")}
          className="inline-flex h-8 max-w-[11rem] items-center gap-1 rounded-full border border-(--line) bg-(--surface) px-2.5 text-xs font-medium text-(--text) transition-colors hover:border-(--accent) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) disabled:opacity-50"
        >
          <span className="truncate">{currentSpec.displayName}</span>
          <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-(--muted)" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side={expandDown ? "bottom" : "top"}
        className="w-72 max-w-[calc(100vw-2rem)] max-h-[60dvh] overflow-y-auto p-1.5"
      >
        <div className="px-2 py-1.5 text-xs font-semibold text-(--muted)">
          {t("chatImageModelSelectLabel")}
        </div>
        <div className="space-y-1">
          {ACTIVE_IMAGE_MODEL_IDS.map((modelId) => {
            const spec = IMAGE_MODEL_CAPABILITIES[modelId];
            const unlocked = canSelectImageModel(modelId, accessCtx);
            const selected = value === modelId;
            const lockedReason = spec.requiresProRankOnly
              ? t("studioLockedProAdminOnlyReason")
              : t("studioLockedNb3Reason");

            return (
              <button
                key={modelId}
                type="button"
                disabled={!unlocked}
                title={!unlocked ? lockedReason : undefined}
                aria-pressed={selected}
                onClick={() => {
                  if (!unlocked) return;
                  onChange(modelId);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                  !unlocked
                    ? "cursor-not-allowed text-(--faint) opacity-55"
                    : selected
                      ? "bg-(--soft) font-semibold text-(--accent)"
                      : "text-(--text) hover:bg-(--raised-hover)"
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate">{spec.displayName}</span>
                  {spec.descriptionKey && (
                    <span className="block truncate font-normal text-(--muted)">
                      {t(spec.descriptionKey)}
                    </span>
                  )}
                </span>
                {!unlocked ? (
                  <Lock aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                ) : selected ? (
                  <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                ) : null}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
