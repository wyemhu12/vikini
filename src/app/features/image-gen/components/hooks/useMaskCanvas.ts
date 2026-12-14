"use client";

import { useCallback, useMemo, useState } from "react";
import { compositeVisualMarkupPng } from "@/lib/features/image-gen/markupComposite";

export interface MaskPoint {
  x: number; // Normalized 0..1 relative to stage width
  y: number; // Normalized 0..1 relative to stage height
}

export interface MaskStroke {
  points: MaskPoint[];
  brushRadiusRatio: number; // Relative to min(width, height)
  mode: "brush" | "eraser";
}

export interface MaskStateSnapshot {
  strokes: MaskStroke[];
  inverted: boolean;
}

const MAX_HISTORY_STEPS = 40;

export function drawMaskSnapshotToContext(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  snapshot: MaskStateSnapshot,
  forExport: boolean,
  variant: "mask" | "markup" = "mask"
): void {
  const minEdge = Math.max(1, Math.min(width, height));
  ctx.clearRect(0, 0, width, height);

  if (forExport) {
    ctx.fillStyle = snapshot.inverted ? "#ffffff" : "#000000";
    ctx.fillRect(0, 0, width, height);
  } else if (variant !== "markup" && snapshot.inverted) {
    ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
    ctx.fillRect(0, 0, width, height);
  }

  for (const stroke of snapshot.strokes) {
    if (stroke.points.length === 0) continue;
    const isReveal =
      variant === "markup"
        ? stroke.mode === "brush"
        : (stroke.mode === "brush") !== snapshot.inverted;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(2, stroke.brushRadiusRatio * minEdge * 2);

    if (forExport) {
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = isReveal ? "#ffffff" : "#000000";
      ctx.fillStyle = isReveal ? "#ffffff" : "#000000";
    } else if (isReveal) {
      ctx.globalCompositeOperation = "source-over";
      const previewInk =
        variant === "markup" ? "rgba(255, 23, 68, 0.7)" : "rgba(255, 255, 255, 0.55)";
      ctx.strokeStyle = previewInk;
      ctx.fillStyle = previewInk;
    } else {
      ctx.globalCompositeOperation = "destination-out";
      ctx.strokeStyle = "rgba(0, 0, 0, 1)";
      ctx.fillStyle = "rgba(0, 0, 0, 1)";
    }

    const first = stroke.points[0];
    if (stroke.points.length === 1) {
      ctx.beginPath();
      ctx.arc(first.x * width, first.y * height, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(first.x * width, first.y * height);
      for (let i = 1; i < stroke.points.length; i++) {
        ctx.lineTo(stroke.points[i].x * width, stroke.points[i].y * height);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
}

/**
 * Thresholds an ImageData buffer in-place to strict lossless binary black/white (0 or 255).
 */
export function thresholdImageDataToBinary(data: Uint8ClampedArray): void {
  for (let i = 0; i < data.length; i += 4) {
    const lum = data[i];
    const binary = lum >= 128 ? 255 : 0;
    data[i] = binary;
    data[i + 1] = binary;
    data[i + 2] = binary;
    data[i + 3] = 255;
  }
}

export function useMaskCanvas() {
  const [tool, setTool] = useState<"brush" | "eraser">("brush");
  const [brushSizePx, setBrushSizePx] = useState(28);
  const [history, setHistory] = useState<MaskStateSnapshot[]>([{ strokes: [], inverted: false }]);
  const [historyIndex, setHistoryIndex] = useState(0);

  const current = useMemo(
    () => history[historyIndex] ?? { strokes: [], inverted: false },
    [history, historyIndex]
  );
  const canUndo = historyIndex > 0;
  const canRedo = historyIndex < history.length - 1;
  const hasMarkupStroke = current.strokes.length > 0;
  const hasMask = hasMarkupStroke || current.inverted;

  const pushSnapshot = useCallback(
    (next: MaskStateSnapshot) => {
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIndex + 1);
        const updated = [...sliced, next];
        if (updated.length > MAX_HISTORY_STEPS) updated.shift();
        setHistoryIndex(updated.length - 1);
        return updated;
      });
    },
    [historyIndex]
  );

  const addStroke = useCallback(
    (points: MaskPoint[], canvasMinEdge: number) => {
      if (points.length === 0) return;
      const stroke: MaskStroke = {
        points,
        brushRadiusRatio: Math.max(0.005, brushSizePx / Math.max(1, canvasMinEdge) / 2),
        mode: tool,
      };
      pushSnapshot({
        strokes: [...current.strokes, stroke],
        inverted: current.inverted,
      });
    },
    [brushSizePx, current.inverted, current.strokes, pushSnapshot, tool]
  );

  const undo = useCallback(() => {
    setHistoryIndex((idx) => Math.max(0, idx - 1));
  }, []);

  const redo = useCallback(() => {
    setHistoryIndex((idx) => Math.min(history.length - 1, idx + 1));
  }, [history.length]);

  const invertMask = useCallback(() => {
    pushSnapshot({ strokes: current.strokes, inverted: !current.inverted });
  }, [current.inverted, current.strokes, pushSnapshot]);

  const clearMask = useCallback(() => {
    if (!hasMask) return;
    pushSnapshot({ strokes: [], inverted: false });
  }, [hasMask, pushSnapshot]);

  const exportBinaryMaskFile = useCallback(
    async (targetWidth: number, targetHeight: number): Promise<File | null> => {
      if (!hasMask || targetWidth <= 0 || targetHeight <= 0) return null;
      const offscreen = document.createElement("canvas");
      offscreen.width = targetWidth;
      offscreen.height = targetHeight;
      const ctx = offscreen.getContext("2d");
      if (!ctx) return null;

      drawMaskSnapshotToContext(ctx, targetWidth, targetHeight, current, true);
      const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
      thresholdImageDataToBinary(imageData.data);
      ctx.putImageData(imageData, 0, 0);

      const blob = await new Promise<Blob | null>((resolve) =>
        offscreen.toBlob((b) => resolve(b), "image/png")
      );
      if (!blob) return null;
      return new File([blob], `mask-${Date.now()}.png`, { type: "image/png" });
    },
    [current, hasMask]
  );

  const exportVisualMarkupFile = useCallback(
    (imageUrl: string): Promise<File> => compositeVisualMarkupPng({ imageUrl, snapshot: current }),
    [current]
  );

  return {
    tool,
    setTool,
    brushSizePx,
    setBrushSizePx,
    snapshot: current,
    canUndo,
    canRedo,
    hasMask,
    hasMarkupStroke,
    addStroke,
    undo,
    redo,
    invertMask,
    clearMask,
    exportBinaryMaskFile,
    exportVisualMarkupFile,
  };
}
