"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Paintbrush, Eraser, Undo2, Redo2, RefreshCw, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import {
  drawMaskSnapshotToContext,
  type MaskPoint,
  type MaskStateSnapshot,
} from "./hooks/useMaskCanvas";

export interface MaskCanvasOverlayProps {
  imageUrl: string;
  alt: string;
  tool: "brush" | "eraser";
  onToolChange: (tool: "brush" | "eraser") => void;
  brushSizePx: number;
  onBrushSizeChange: (size: number) => void;
  snapshot: MaskStateSnapshot;
  canUndo: boolean;
  canRedo: boolean;
  hasMask: boolean;
  onAddStroke: (points: MaskPoint[], canvasMinEdge: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onInvert: () => void;
  onClear: () => void;
  onDimensionsReady?: (dims: { width: number; height: number }) => void;
  variant?: "mask" | "markup";
  labels: {
    brush: string;
    eraser: string;
    brushSize: string;
    invert: string;
    undo: string;
    redo: string;
    clear: string;
    hint: string;
  };
}

/**
 * Interactive brush/eraser mask overlay rendered directly over the base image on the stage.
 */
export function MaskCanvasOverlay({
  imageUrl,
  alt,
  tool,
  onToolChange,
  brushSizePx,
  onBrushSizeChange,
  snapshot,
  canUndo,
  canRedo,
  hasMask,
  onAddStroke,
  onUndo,
  onRedo,
  onInvert,
  onClear,
  onDimensionsReady,
  variant = "mask",
  labels,
}: MaskCanvasOverlayProps) {
  const imgRef = useRef<HTMLImageElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [activePoints, setActivePoints] = useState<MaskPoint[] | null>(null);

  const syncCanvasSizeAndRedraw = useCallback(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;
    const w = Math.max(1, img.clientWidth);
    const h = Math.max(1, img.clientHeight);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const previewSnapshot: MaskStateSnapshot = activePoints
      ? {
          ...snapshot,
          strokes: [
            ...snapshot.strokes,
            {
              points: activePoints,
              brushRadiusRatio: Math.max(0.005, brushSizePx / Math.max(1, Math.min(w, h)) / 2),
              mode: tool,
            },
          ],
        }
      : snapshot;
    drawMaskSnapshotToContext(ctx, w, h, previewSnapshot, false, variant);
  }, [activePoints, brushSizePx, snapshot, tool, variant]);

  useEffect(() => {
    syncCanvasSizeAndRedraw();
  }, [syncCanvasSizeAndRedraw]);

  const extractNormPoint = (e: React.PointerEvent<HTMLCanvasElement>): MaskPoint | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = extractNormPoint(e);
    if (pt) setActivePoints([pt]);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activePoints) return;
    const pt = extractNormPoint(e);
    if (pt) setActivePoints((prev) => (prev ? [...prev, pt] : [pt]));
  };

  const finishStroke = () => {
    if (!activePoints || activePoints.length === 0) return;
    const canvas = canvasRef.current;
    const minEdge = canvas ? Math.min(canvas.width, canvas.height) : 400;
    onAddStroke(activePoints, minEdge);
    setActivePoints(null);
  };

  return (
    <div className="flex flex-col items-center gap-3 w-full">
      {/* Compact Mask Toolbar */}
      <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-(--line) bg-(--surface) px-3 py-1.5 shadow-sm">
        <button
          type="button"
          onClick={() => onToolChange("brush")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
            tool === "brush"
              ? "bg-(--accent) text-(--on-accent)"
              : "text-(--muted) hover:text-(--text)"
          )}
        >
          <Paintbrush aria-hidden="true" className="h-3.5 w-3.5" />
          {labels.brush}
        </button>
        <button
          type="button"
          onClick={() => onToolChange("eraser")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
            tool === "eraser"
              ? "bg-(--accent) text-(--on-accent)"
              : "text-(--muted) hover:text-(--text)"
          )}
        >
          <Eraser aria-hidden="true" className="h-3.5 w-3.5" />
          {labels.eraser}
        </button>

        <label className="inline-flex items-center gap-2 px-2 text-xs text-(--muted)">
          <span>{labels.brushSize}</span>
          <input
            type="range"
            min={8}
            max={96}
            step={4}
            value={brushSizePx}
            onChange={(e) => onBrushSizeChange(Number(e.target.value))}
            aria-label={labels.brushSize}
            className="w-20 accent-(--accent)"
          />
        </label>

        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title={labels.undo}
          aria-label={labels.undo}
          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-(--muted) hover:bg-(--raised-hover) hover:text-(--text) disabled:opacity-40"
        >
          <Undo2 aria-hidden="true" className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          title={labels.redo}
          aria-label={labels.redo}
          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-(--muted) hover:bg-(--raised-hover) hover:text-(--text) disabled:opacity-40"
        >
          <Redo2 aria-hidden="true" className="h-3.5 w-3.5" />
        </button>
        {variant !== "markup" && (
          <button
            type="button"
            onClick={onInvert}
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-(--muted) hover:bg-(--raised-hover) hover:text-(--text)"
          >
            <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
            {labels.invert}
          </button>
        )}
        <button
          type="button"
          onClick={onClear}
          disabled={variant === "markup" ? snapshot.strokes.length === 0 : !hasMask}
          title={labels.clear}
          aria-label={labels.clear}
          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-(--danger) hover:bg-(--danger)/10 disabled:opacity-40"
        >
          <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Image + Aligned Drawing Canvas */}
      <div className="relative inline-block overflow-hidden rounded-xl border border-(--line) bg-(--raised)">
        <img
          ref={imgRef}
          src={imageUrl}
          alt={alt}
          onLoad={(e) => {
            const target = e.currentTarget;
            if (target.naturalWidth > 0 && target.naturalHeight > 0) {
              onDimensionsReady?.({ width: target.naturalWidth, height: target.naturalHeight });
            }
            syncCanvasSizeAndRedraw();
          }}
          className="block max-h-[60dvh] max-w-full object-contain select-none pointer-events-none"
          draggable={false}
        />
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          className="absolute inset-0 h-full w-full cursor-crosshair touch-none"
        />
      </div>
      <p className="text-xs text-(--muted)">{labels.hint}</p>
    </div>
  );
}
