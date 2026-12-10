import { describe, it, expect } from "vitest";
import { ImageGenFactory } from "./ImageGenFactory";
import { GeminiNativeImageProvider } from "../providers/GeminiNativeImageProvider";

describe("ImageGenFactory (TC-IMG-03, TC-NB3-18)", () => {
  it("should return a GeminiNativeImageProvider instance for 'gemini'", () => {
    const provider = ImageGenFactory.getProvider("gemini");
    expect(provider).toBeInstanceOf(GeminiNativeImageProvider);
    expect(provider.id).toBe("gemini-native");
  });

  it("should return a GeminiNativeImageProvider instance for 'gemini-native' alias", () => {
    const provider = ImageGenFactory.getProvider("gemini-native");
    expect(provider).toBeInstanceOf(GeminiNativeImageProvider);
    expect(provider.id).toBe("gemini-native");
  });

  it("should preserve singleton identity across multiple getProvider calls for the same key", () => {
    const provider1 = ImageGenFactory.getProvider("gemini");
    const provider2 = ImageGenFactory.getProvider("gemini");
    expect(provider1).toBe(provider2);
  });

  it("TC-NB3-18: rejects removed legacy providers 'openai' and 'replicate'", () => {
    expect(() => ImageGenFactory.getProvider("openai")).toThrow(
      "Image Provider 'openai' not supported"
    );
    expect(() => ImageGenFactory.getProvider("replicate")).toThrow(
      "Image Provider 'replicate' not supported"
    );
    expect(() => ImageGenFactory.getProvider("unsupported")).toThrow(
      "Image Provider 'unsupported' not supported"
    );
  });
});
