import { renderHook, act } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { thresholdImageDataToBinary, useMaskCanvas } from "./useMaskCanvas";

describe("useMaskCanvas", () => {
  it("tracks strokes, undo/redo, invert, and clear deterministically", () => {
    const { result } = renderHook(() => useMaskCanvas());

    expect(result.current.hasMask).toBe(false);
    expect(result.current.canUndo).toBe(false);

    act(() => {
      result.current.addStroke(
        [
          { x: 0.2, y: 0.2 },
          { x: 0.4, y: 0.4 },
        ],
        400
      );
    });
    expect(result.current.hasMask).toBe(true);
    expect(result.current.canUndo).toBe(true);
    expect(result.current.snapshot.strokes).toHaveLength(1);

    act(() => {
      result.current.invertMask();
    });
    expect(result.current.snapshot.inverted).toBe(true);

    act(() => {
      result.current.undo();
    });
    expect(result.current.snapshot.inverted).toBe(false);
    expect(result.current.canRedo).toBe(true);

    act(() => {
      result.current.redo();
    });
    expect(result.current.snapshot.inverted).toBe(true);

    act(() => {
      result.current.clearMask();
    });
    expect(result.current.hasMask).toBe(false);
    expect(result.current.snapshot.strokes).toHaveLength(0);
  });

  it("thresholds RGBA pixel values strictly to binary 0/255 with opaque alpha", () => {
    const pixels = new Uint8ClampedArray([
      10,
      10,
      10,
      128, // < 128 -> 0,0,0,255
      200,
      190,
      180,
      90, // >= 128 -> 255,255,255,255
    ]);
    thresholdImageDataToBinary(pixels);
    expect(Array.from(pixels)).toEqual([0, 0, 0, 255, 255, 255, 255, 255]);
  });

  it("TC-PARITY: keeps hasMarkupStroke=false when inverted=true with 0 strokes and turns true only after brush stroke", () => {
    const { result } = renderHook(() => useMaskCanvas());
    act(() => {
      result.current.invertMask();
    });
    expect(result.current.hasMask).toBe(true);
    expect(result.current.hasMarkupStroke).toBe(false);

    act(() => {
      result.current.addStroke([{ x: 0.5, y: 0.5 }], 400);
    });
    expect(result.current.hasMarkupStroke).toBe(true);
  });
});
