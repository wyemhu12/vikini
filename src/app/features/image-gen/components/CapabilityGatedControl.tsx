"use client";

import React from "react";
import { Lock } from "lucide-react";
import { cn } from "@/lib/utils/cn";

export interface CapabilityGatedControlProps {
  disabled: boolean;
  reason?: string;
  lockLabel?: string;
  onUnlockClick?: () => void;
  className?: string;
  children: React.ReactNode;
}

/**
 * Wraps any studio control with an accessible greyed-out locked state and optional unlock CTA.
 */
export function CapabilityGatedControl({
  disabled,
  reason,
  lockLabel,
  onUnlockClick,
  className,
  children,
}: CapabilityGatedControlProps) {
  if (!disabled) {
    return <div className={className}>{children}</div>;
  }

  return (
    <div className={cn("relative group", className)} title={reason} aria-disabled="true">
      <div className="pointer-events-none select-none opacity-45 grayscale">{children}</div>
      {(reason || onUnlockClick) && (
        <div className="mt-1 flex items-center justify-between gap-2 text-xs text-(--faint)">
          <span className="inline-flex items-center gap-1 min-w-0 truncate">
            <Lock aria-hidden="true" className="h-3 w-3 shrink-0" />
            <span className="truncate">{reason}</span>
          </span>
          {onUnlockClick && lockLabel && (
            <button
              type="button"
              onClick={onUnlockClick}
              className="shrink-0 font-medium text-(--accent) hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) rounded"
            >
              {lockLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
