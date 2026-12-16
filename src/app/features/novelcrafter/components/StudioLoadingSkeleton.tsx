// /app/features/novelcrafter/components/StudioLoadingSkeleton.tsx
"use client";

import React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils/cn";
import { useLanguage } from "../../chat/hooks/useLanguage";

interface StudioLoadingSkeletonProps {
  variant?: "full" | "workspace";
  className?: string;
}

export default function StudioLoadingSkeleton({
  variant = "full",
  className,
}: StudioLoadingSkeletonProps) {
  const { t } = useLanguage();

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex flex-col bg-(--bg) text-(--text)",
        variant === "full" ? "h-dvh w-full" : "flex-1 min-h-0 w-full",
        className
      )}
    >
      <span className="sr-only">{t("loading")}</span>

      {variant === "full" && (
        <div className="shrink-0 h-14 border-b border-(--line) px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Skeleton className="h-8 w-8 rounded-lg" />
            <Skeleton className="h-6 w-44 rounded-md" />
          </div>
          <div className="hidden md:flex items-center gap-2">
            <Skeleton className="h-8 w-20 rounded-lg" />
            <Skeleton className="h-8 w-20 rounded-lg" />
            <Skeleton className="h-8 w-20 rounded-lg" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-28 rounded-lg" />
            <Skeleton className="h-8 w-8 rounded-lg" />
          </div>
        </div>
      )}

      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div className="hidden lg:flex flex-col w-64 shrink-0 border-r border-(--line) p-4 gap-3">
          <Skeleton className="h-5 w-32 rounded-md" />
          <Skeleton className="h-9 w-full rounded-lg" />
          <Skeleton className="h-9 w-full rounded-lg" />
          <Skeleton className="h-9 w-4/5 rounded-lg" />
        </div>

        <div className="flex-1 min-w-0 p-4 md:p-8 flex flex-col items-center gap-4">
          <div className="w-full max-w-2xl space-y-4">
            <Skeleton className="h-8 w-2/3 rounded-lg" />
            <Skeleton className="h-4 w-1/3 rounded-md" />
            <div className="space-y-3 pt-4">
              <Skeleton className="h-4 w-full rounded-md" />
              <Skeleton className="h-4 w-11/12 rounded-md" />
              <Skeleton className="h-4 w-full rounded-md" />
              <Skeleton className="h-4 w-4/5 rounded-md" />
              <Skeleton className="h-4 w-5/6 rounded-md" />
            </div>
          </div>
        </div>

        <div className="hidden xl:flex flex-col w-80 shrink-0 border-l border-(--line) p-4 gap-3">
          <Skeleton className="h-5 w-36 rounded-md" />
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}
