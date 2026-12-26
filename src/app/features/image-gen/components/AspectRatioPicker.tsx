// /app/features/image-gen/components/AspectRatioPicker.tsx
"use client";

import React, { useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils/cn";

export interface AspectRatioPickerProps {
  value: string;
  onChange: (ratio: string) => void;
  /** Ratios always visible. */
  ratios: readonly string[];
  /** Less common ratios, collapsed behind a toggle. */
  extendedRatios?: readonly string[];
  /** Ratios disabled (greyed out) for the active model/mode. */
  disabledRatios?: readonly string[];
  /** Explanatory tooltip shown for disabled ratios. */
  disabledReason?: string;
  /** Optional label for the "auto" option. */
  autoLabel?: string;
  /** Accessible name of the radiogroup. */
  label: string;
  extendedLabel: string;
}

const LONG_EDGE = 22;
const MIN_EDGE = 6;

/** Pixel size of the little frame that previews a ratio such as "16:9". */
export function ratioBox(ratio: string): { width: number; height: number } {
  if (ratio === "auto") return { width: 16, height: 16 };
  const [w, h] = ratio.split(":").map((n) => Number.parseFloat(n) || 1);
  if (w >= h) {
    return { width: LONG_EDGE, height: Math.max(MIN_EDGE, Math.round((LONG_EDGE * h) / w)) };
  }
  return { width: Math.max(MIN_EDGE, Math.round((LONG_EDGE * w) / h)), height: LONG_EDGE };
}

/** Aspect-ratio cards as a radiogroup with roving focus (Vikini 3.0 phase 4B, canvas ImageStudio). */
export function AspectRatioPicker({
  value,
  onChange,
  ratios,
  extendedRatios = [],
  disabledRatios = [],
  disabledReason,
  autoLabel,
  label,
  extendedLabel,
}: AspectRatioPickerProps) {
  const [expandedByUser, setExpandedByUser] = useState(false);
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});

  const expanded = expandedByUser || extendedRatios.includes(value);
  const visible = expanded ? [...ratios, ...extendedRatios] : [...ratios];
  const enabledVisible = visible.filter((r) => !disabledRatios.includes(r));
  const focusable = enabledVisible.includes(value) ? value : (enabledVisible[0] ?? visible[0]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const forward = e.key === "ArrowRight" || e.key === "ArrowDown";
    const backward = e.key === "ArrowLeft" || e.key === "ArrowUp";
    if (!forward && !backward) return;
    if (enabledVisible.length === 0) return;
    e.preventDefault();
    const current = Math.max(0, enabledVisible.indexOf(focusable));
    const next =
      enabledVisible[
        (current + (forward ? 1 : -1) + enabledVisible.length) % enabledVisible.length
      ];
    onChange(next);
    refs.current[next]?.focus();
  };

  return (
    <div className="space-y-2">
      <div
        role="radiogroup"
        aria-label={label}
        onKeyDown={handleKeyDown}
        className={cn(
          "grid gap-1.5",
          ratios.includes("auto")
            ? "grid-cols-[minmax(3.85rem,1.35fr)_repeat(4,minmax(0,1fr))]"
            : "grid-cols-5"
        )}
      >
        {visible.map((ratio) => {
          const isDisabled = disabledRatios.includes(ratio);
          const checked = ratio === value && !isDisabled;
          const displayLabel = ratio === "auto" ? (autoLabel ?? "Auto") : ratio;
          return (
            <button
              key={ratio}
              ref={(el) => {
                refs.current[ratio] = el;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-disabled={isDisabled || undefined}
              disabled={isDisabled}
              title={isDisabled ? disabledReason : undefined}
              tabIndex={ratio === focusable ? 0 : -1}
              onClick={() => {
                if (!isDisabled) onChange(ratio);
              }}
              className={cn(
                "flex h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-[10px] border text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                isDisabled
                  ? "cursor-not-allowed border-(--line)/50 bg-(--raised)/40 text-(--faint) opacity-50"
                  : checked
                    ? "border-(--accent) bg-(--soft) font-semibold text-(--accent)"
                    : "border-(--line) font-medium text-(--muted) hover:border-(--accent) hover:text-(--text)"
              )}
            >
              {ratio === "auto" ? (
                <Sparkles aria-hidden="true" className="h-4 w-4" />
              ) : (
                <span
                  aria-hidden="true"
                  className="rounded-[3px] border-[1.5px] border-current"
                  style={ratioBox(ratio)}
                />
              )}
              <span className="truncate max-w-full px-0.5">{displayLabel}</span>
            </button>
          );
        })}
      </div>
      {extendedRatios.length > 0 && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpandedByUser((v) => !v)}
          className="text-xs font-medium text-(--accent) transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) rounded"
        >
          {expanded ? "▾" : "▸"} {extendedLabel} ({extendedRatios.length})
        </button>
      )}
    </div>
  );
}
