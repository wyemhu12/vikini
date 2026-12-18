/**
 * Detects browser support for CSS `field-sizing: content` safely across SSR and jsdom/happy-dom.
 */
export function supportsFieldSizingContent(): boolean {
  return (
    typeof CSS !== "undefined" &&
    typeof CSS.supports === "function" &&
    CSS.supports("field-sizing", "content")
  );
}
