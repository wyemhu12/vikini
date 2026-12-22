"use client";

import React, { useCallback, useRef, useState } from "react";
import { MoveHorizontal } from "lucide-react";
import { cn } from "@/lib/utils/cn";

export interface SplitCompareSliderProps {
  beforeUrl: string;
  afterUrl: string;
  beforeLabel: string;
  afterLabel: string;
  alt: string;
  hasAlpha?: boolean;
  className?: string;
}

/**
 * Interactive before/after comparison slider (supports pointer drag and ArrowLeft/ArrowRight keys).
 */
export function SplitCompareSlider({
  beforeUrl,
  afterUrl,
  beforeLabel,
  afterLabel,
  alt,
  hasAlpha = false,
  className,
}: SplitCompareSliderProps) {
  const [percent, setPercent] = useState(50);
  const containerRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  const updateFromClientX = useCallback((clientX: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const raw = ((clientX - rect.left) / rect.width) * 100;
    setPercent(Math.max(0, Math.min(100, Math.round(raw))));
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    updateFromClientX(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    e.currentTarget.releasePointerCapture(e.pointerId);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      e.stopPropagation();
      setPercent((p) => Math.max(0, p - 5));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      e.stopPropagation();
      setPercent((p) => Math.min(100, p + 5));
    } else if (e.key === "Home") {
      e.preventDefault();
      e.stopPropagation();
      setPercent(0);
    } else if (e.key === "End") {
      e.preventDefault();
      e.stopPropagation();
      setPercent(100);
    }
  };

  return (
    <div
      ref={containerRef}
      role="slider"
      tabIndex={0}
      aria-label={`${beforeLabel} / ${afterLabel}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      className={cn(
        "relative select-none overflow-hidden rounded-xl border border-(--line) cursor-ew-resize touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
        hasAlpha ? "bg-checkerboard" : "bg-(--raised)",
        className
      )}
    >
      <img
        src={afterUrl}
        alt={alt}
        className="block max-h-[65dvh] w-full object-contain pointer-events-none"
        draggable={false}
      />

      <div
        className="absolute inset-0 overflow-hidden pointer-events-none"
        style={{ clipPath: `inset(0 ${100 - percent}% 0 0)` }}
      >
        <img
          src={beforeUrl}
          alt={beforeLabel}
          className="block h-full w-full object-contain"
          draggable={false}
        />
      </div>

      {/* Divider handle */}
      <div
        aria-hidden="true"
        className="absolute inset-y-0 w-0.5 bg-(--accent) pointer-events-none"
        style={{ left: `${percent}%` }}
      >
        <span className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full border border-(--line) bg-(--surface) text-(--text) shadow-md">
          <MoveHorizontal className="h-4 w-4 text-(--accent)" />
        </span>
      </div>

      <span className="pointer-events-none absolute top-2.5 left-2.5 rounded-full bg-(--overlay) px-2.5 py-0.5 text-xs font-medium text-(--on-overlay) backdrop-blur-sm">
        {beforeLabel}
      </span>
      <span className="pointer-events-none absolute top-2.5 right-2.5 rounded-full bg-(--overlay) px-2.5 py-0.5 text-xs font-medium text-(--on-overlay) backdrop-blur-sm">
        {afterLabel}
      </span>
    </div>
  );
}
