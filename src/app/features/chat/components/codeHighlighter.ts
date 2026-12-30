"use client";

import type rehypeHighlight from "rehype-highlight";

export type RehypeHighlightPlugin = typeof rehypeHighlight;

const FENCED_CODE_BLOCK_RE = /(?:^|\n)[ \t]*(?:`{3,}|~{3,})/;

let cachedPlugin: RehypeHighlightPlugin | null = null;
let inflightPromise: Promise<RehypeHighlightPlugin> | null = null;

/**
 * Cheap pre-check so plain prose messages never trigger downloading `rehype-highlight` / `lowlight`.
 */
export function hasHighlightableCodeBlock(content: string): boolean {
  if (!content || content.length < 6) return false;
  return FENCED_CODE_BLOCK_RE.test(content);
}

export function getCachedRehypeHighlight(): RehypeHighlightPlugin | null {
  return cachedPlugin;
}

/**
 * Lazily loads `rehype-highlight` once per session. Clears inflightPromise on failure so future renders retry.
 */
export function loadRehypeHighlight(): Promise<RehypeHighlightPlugin> {
  if (cachedPlugin) {
    return Promise.resolve(cachedPlugin);
  }
  if (!inflightPromise) {
    inflightPromise = import("rehype-highlight")
      .then((mod) => {
        cachedPlugin = mod.default;
        return mod.default;
      })
      .catch((err: unknown) => {
        inflightPromise = null;
        throw err;
      });
  }
  return inflightPromise;
}

export function _resetRehypeHighlightCacheForTests(): void {
  cachedPlugin = null;
  inflightPromise = null;
}
