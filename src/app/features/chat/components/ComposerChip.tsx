// /app/features/chat/components/ComposerChip.tsx
"use client";

import React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils/cn";

export interface ComposerChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: LucideIcon;
  /** Toggle state. Only toggles pass it, so menu triggers never expose aria-pressed. */
  pressed?: boolean;
  /** Menu trigger that currently holds a value (e.g. a Gem is applied). */
  active?: boolean;
}

/** Pill-shaped composer control shared by toggles and menu triggers (Vikini 3.0, H2). */
export const ComposerChip = React.forwardRef<HTMLButtonElement, ComposerChipProps>(
  ({ icon: Icon, pressed, active = false, className, children, type = "button", ...rest }, ref) => (
    <button
      ref={ref}
      type={type}
      aria-pressed={pressed}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 sm:px-3 text-13 font-medium whitespace-nowrap transition-[background-color,color,border-color,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) disabled:cursor-not-allowed disabled:opacity-45",
        pressed
          ? "border-(--accent)/35 bg-(--soft) text-(--text)"
          : active
            ? "border-(--line) bg-(--soft) text-(--text) hover:bg-(--raised-hover)"
            : "border-(--line) text-(--muted) hover:bg-(--raised-hover) hover:text-(--text)",
        className
      )}
      {...rest}
    >
      {Icon && <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />}
      {children}
    </button>
  )
);
ComposerChip.displayName = "ComposerChip";
