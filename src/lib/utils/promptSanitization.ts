/**
 * Pure prompt & XML boundary sanitization helpers shared across core, features,
 * and chat-stream routes without introducing cross-feature imports (AF-06).
 */

/**
 * Strips ASCII control characters (0x00..0x08, 0x0B, 0x0C, 0x0E..0x1F, 0x7F)
 * while preserving `\n`, `\r`, and `\t`.
 */
export function stripControlChars(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
}

/**
 * Escapes XML text content delimiters (`&`, `<`, `>`).
 */
export function escapeXmlText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Escapes XML attribute value delimiters (`&`, `<`, `>`, `"`, `'`).
 */
export function escapeXmlAttribute(text: string): string {
  return escapeXmlText(text).replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/**
 * Neutralizes literal closing XML tags (`</tagName>`) case-insensitively,
 * including optional whitespace inside the closing tag, so untrusted content
 * cannot close an enclosing prompt instruction boundary early.
 */
export function neutralizeClosingXmlTag(text: string, tagName: string): string {
  const escapedTag = tagName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`<\\s*/\\s*${escapedTag}\\s*>`, "gi");
  return text.replace(pattern, (match) => match.replace("<", "&lt;").replace(">", "&gt;"));
}
