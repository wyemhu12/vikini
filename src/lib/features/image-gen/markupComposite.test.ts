import { describe, it, expect, vi, afterEach } from "vitest";
import { VisualMarkupExportError, compositeVisualMarkupPng } from "./markupComposite";

describe("markupComposite (TC-PARITY Feature 4)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("composites strokes and eraser onto separate strokeCanvas before baseCanvas and closes bitmap", async () => {
    const closeSpy = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }), {
          status: 200,
        })
      )
    );
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn().mockResolvedValue({ width: 800, height: 600, close: closeSpy })
    );

    const strokeOps: string[] = [];
    const baseOps: string[] = [];

    const makeCtx = (log: string[]) => ({
      clearRect: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      arc: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      drawImage: vi.fn((src: unknown) => {
        log.push(src === strokeCanvasMock ? "draw-stroke-canvas" : "draw-bitmap");
      }),
      set globalCompositeOperation(val: string) {
        log.push(`gco:${val}`);
      },
      lineCap: "round",
      lineJoin: "round",
      lineWidth: 10,
      strokeStyle: "",
      fillStyle: "",
    });

    let strokeCanvasMock: HTMLCanvasElement | null = null;
    const strokeCtx = makeCtx(strokeOps);
    const baseCtx = makeCtx(baseOps);
    let createdCount = 0;

    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      if (tag !== "canvas") return document.createElement(tag);
      createdCount += 1;
      if (createdCount === 1) {
        strokeCanvasMock = {
          width: 0,
          height: 0,
          getContext: () => strokeCtx,
        } as unknown as HTMLCanvasElement;
        return strokeCanvasMock;
      }
      return {
        width: 0,
        height: 0,
        getContext: () => baseCtx,
        toBlob: (cb: (b: Blob | null) => void) =>
          cb(new Blob([new Uint8Array([9, 8, 7])], { type: "image/png" })),
      } as unknown as HTMLCanvasElement;
    });

    const out = await compositeVisualMarkupPng({
      imageUrl: "https://cdn.example/photo.png",
      snapshot: {
        strokes: [
          {
            mode: "brush",
            brushRadiusRatio: 0.03,
            points: [
              { x: 0.2, y: 0.3 },
              { x: 0.4, y: 0.5 },
            ],
          },
          { mode: "eraser", brushRadiusRatio: 0.02, points: [{ x: 0.3, y: 0.4 }] },
        ],
      },
    });

    expect(out.type).toBe("image/png");
    expect(out.name).toMatch(/^visual-markup-\d+\.png$/);
    expect(strokeOps).toEqual(["gco:source-over", "gco:destination-out"]);
    expect(baseOps).toEqual(["draw-bitmap", "draw-stroke-canvas"]);
    expect(closeSpy).toHaveBeenCalledOnce();
  });

  it("throws VisualMarkupExportError when snapshot has zero strokes or fetch fails", async () => {
    await expect(
      compositeVisualMarkupPng({
        imageUrl: "https://cdn.example/photo.png",
        snapshot: { strokes: [] },
      })
    ).rejects.toBeInstanceOf(VisualMarkupExportError);

    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response(null, { status: 404 })));
    await expect(
      compositeVisualMarkupPng({
        imageUrl: "https://cdn.example/missing.png",
        snapshot: {
          strokes: [{ mode: "brush", brushRadiusRatio: 0.02, points: [{ x: 0.1, y: 0.1 }] }],
        },
      })
    ).rejects.toBeInstanceOf(VisualMarkupExportError);
  });
});
