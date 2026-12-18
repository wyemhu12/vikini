import { afterEach, describe, expect, it, vi } from "vitest";
import { supportsFieldSizingContent } from "./cssSupports";

describe("supportsFieldSizingContent", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns true when CSS.supports reports field-sizing: content is supported", () => {
    const supportsMock = vi.fn((prop: string, val?: string) => {
      return prop === "field-sizing" && val === "content";
    });
    vi.stubGlobal("CSS", { supports: supportsMock });

    expect(supportsFieldSizingContent()).toBe(true);
    expect(supportsMock).toHaveBeenCalledWith("field-sizing", "content");
  });

  it("returns false when CSS.supports returns false", () => {
    vi.stubGlobal("CSS", { supports: vi.fn(() => false) });

    expect(supportsFieldSizingContent()).toBe(false);
  });

  it("returns false safely when CSS global or CSS.supports is unavailable", () => {
    vi.stubGlobal("CSS", undefined);
    expect(supportsFieldSizingContent()).toBe(false);

    vi.stubGlobal("CSS", {});
    expect(supportsFieldSizingContent()).toBe(false);
  });
});
