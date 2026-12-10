import { ImageGenProvider } from "./types";
import { GeminiNativeImageProvider } from "../providers/GeminiNativeImageProvider";

export class ImageGenFactory {
  private static providers: Record<string, ImageGenProvider> = {};

  static getProvider(id: "gemini" | "gemini-native" | string): ImageGenProvider {
    if (id !== "gemini" && id !== "gemini-native") {
      throw new Error(`Image Provider '${id}' not supported`);
    }
    if (!this.providers[id]) {
      this.providers[id] = new GeminiNativeImageProvider();
    }
    return this.providers[id];
  }
}
