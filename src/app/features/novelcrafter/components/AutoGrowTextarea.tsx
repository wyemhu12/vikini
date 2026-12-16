// /app/features/novelcrafter/components/AutoGrowTextarea.tsx
"use client";

import React, { useCallback, useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils/cn";

export interface AutoGrowTextareaProps {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  disabled?: boolean;
  dataTestId?: string;
}

export function normalizeSingleLineBeatInput(raw: string): string {
  return raw.replace(/\r?\n+/g, " ");
}

/** Auto-growing single-line textarea for scene beats: soft-wraps visually, collapses pasted newlines to spaces, commits on Enter. */
export default function AutoGrowTextarea({
  value,
  onChange,
  onBlur,
  placeholder,
  ariaLabel,
  className,
  disabled = false,
  dataTestId,
}: AutoGrowTextareaProps) {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  const syncHeight = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    if (el.scrollHeight > 0) {
      el.style.height = `${el.scrollHeight}px`;
    }
  }, []);

  useLayoutEffect(() => {
    syncHeight();
  }, [value, syncHeight]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      disabled={disabled}
      placeholder={placeholder}
      aria-label={ariaLabel}
      data-testid={dataTestId}
      onChange={(e) => {
        onChange(normalizeSingleLineBeatInput(e.target.value));
      }}
      onPaste={(e) => {
        const pasted = e.clipboardData?.getData("text");
        if (!pasted || !/[\r\n]/.test(pasted)) return;
        e.preventDefault();
        const el = e.currentTarget;
        const start = el.selectionStart ?? value.length;
        const end = el.selectionEnd ?? value.length;
        const cleanPaste = normalizeSingleLineBeatInput(pasted);
        const nextVal = value.slice(0, start) + cleanPaste + value.slice(end);
        onChange(nextVal);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      onBlur={onBlur}
      className={cn(
        "w-full min-w-0 resize-none overflow-hidden bg-transparent leading-relaxed focus-visible:outline-none",
        className
      )}
    />
  );
}
