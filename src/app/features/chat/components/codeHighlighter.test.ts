import { beforeEach, describe, expect, it } from "vitest";
import {
  _resetRehypeHighlightCacheForTests,
  getCachedRehypeHighlight,
  hasHighlightableCodeBlock,
  loadRehypeHighlight,
} from "./codeHighlighter";

describe("codeHighlighter (D4-F04)", () => {
  beforeEach(() => {
    _resetRehypeHighlightCacheForTests();
  });

  it("detects fenced code blocks with backticks or tildes while ignoring plain prose", () => {
    expect(hasHighlightableCodeBlock("")).toBe(false);
    expect(hasHighlightableCodeBlock("Hello world")).toBe(false);
    expect(hasHighlightableCodeBlock("Inline `const x = 1` snippet")).toBe(false);
    expect(hasHighlightableCodeBlock("```ts\nconst x = 1;\n```")).toBe(true);
    expect(hasHighlightableCodeBlock("Intro\n  ~~~python\nprint(1)\n~~~")).toBe(true);
  });

  it("loads and caches rehype-highlight as a singleton plugin function", async () => {
    expect(getCachedRehypeHighlight()).toBeNull();
    const [first, second] = await Promise.all([loadRehypeHighlight(), loadRehypeHighlight()]);
    expect(typeof first).toBe("function");
    expect(first).toBe(second);
    expect(getCachedRehypeHighlight()).toBe(first);
  });
});
