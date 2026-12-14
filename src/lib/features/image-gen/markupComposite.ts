export class VisualMarkupExportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VisualMarkupExportError";
  }
}

export interface MarkupStrokeInput {
  points: ReadonlyArray<{ x: number; y: number }>;
  brushRadiusRatio: number;
  mode: "brush" | "eraser";
}

export interface MarkupSnapshotInput {
  strokes: ReadonlyArray<MarkupStrokeInput>;
}

function drawStrokesToOverlayCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  strokes: ReadonlyArray<MarkupStrokeInput>
): void {
  const minEdge = Math.max(1, Math.min(width, height));
  ctx.clearRect(0, 0, width, height);

  for (const stroke of strokes) {
    if (stroke.points.length === 0) continue;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(3, stroke.brushRadiusRatio * minEdge * 2);

    if (stroke.mode === "eraser") {
      ctx.globalCompositeOperation = "destination-out";
      ctx.strokeStyle = "rgba(0, 0, 0, 1)";
      ctx.fillStyle = "rgba(0, 0, 0, 1)";
    } else {
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = "rgba(255, 23, 68, 0.85)";
      ctx.fillStyle = "rgba(255, 23, 68, 0.85)";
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
 * Composites user markup strokes (#ff1744) onto the native-resolution clean photo using
 * two isolated offscreen canvases so `destination-out` eraser strokes never punch transparent
 * holes in the underlying base photo.
 */
export async function compositeVisualMarkupPng(params: {
  imageUrl: string;
  snapshot: MarkupSnapshotInput;
}): Promise<File> {
  if (params.snapshot.strokes.length === 0) {
    throw new VisualMarkupExportError("Cannot export visual markup without at least one stroke");
  }
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") {
    throw new VisualMarkupExportError("Browser canvas APIs are unavailable");
  }

  let response: Response;
  try {
    response = await fetch(params.imageUrl);
  } catch (err: unknown) {
    throw new VisualMarkupExportError(
      err instanceof Error ? `Failed to load base image: ${err.message}` : "Failed to fetch image"
    );
  }
  if (!response.ok) {
    throw new VisualMarkupExportError(`Failed to fetch base image (HTTP ${response.status})`);
  }

  const sourceBlob = await response.blob();
  if (sourceBlob.size <= 0) {
    throw new VisualMarkupExportError("Loaded base image is empty");
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(sourceBlob);
  } catch {
    throw new VisualMarkupExportError("Failed to decode base image for markup compositing");
  }

  try {
    const width = Math.max(1, bitmap.width);
    const height = Math.max(1, bitmap.height);

    const strokeCanvas = document.createElement("canvas");
    strokeCanvas.width = width;
    strokeCanvas.height = height;
    const strokeCtx = strokeCanvas.getContext("2d");

    const baseCanvas = document.createElement("canvas");
    baseCanvas.width = width;
    baseCanvas.height = height;
    const baseCtx = baseCanvas.getContext("2d");

    if (!strokeCtx || !baseCtx) {
      throw new VisualMarkupExportError("Failed to obtain 2D canvas context");
    }

    drawStrokesToOverlayCanvas(strokeCtx, width, height, params.snapshot.strokes);

    baseCtx.clearRect(0, 0, width, height);
    baseCtx.drawImage(bitmap, 0, 0, width, height);
    baseCtx.drawImage(strokeCanvas, 0, 0);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      baseCanvas.toBlob((blob) => {
        if (blob && blob.size > 0) {
          resolve(blob);
        } else {
          reject(new VisualMarkupExportError("Failed to encode composited markup PNG"));
        }
      }, "image/png");
    });

    return new File([pngBlob], `visual-markup-${Date.now()}.png`, { type: "image/png" });
  } finally {
    bitmap.close?.();
  }
}
