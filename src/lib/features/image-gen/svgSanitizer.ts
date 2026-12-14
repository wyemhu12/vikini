/**
 * Anti-bypass SVG sanitizer, read-only layer tree extractor, and CSP-safe data URI encoder.
 * Neutralizes script tags, SMIL animation attributes/tags, foreignObject/iframe/embed,
 * external <use>, entity-encoded/control-char javascript: URIs, and CSS @import/url() leaks.
 */

export const MAX_SVG_READ_BYTES = 5 * 1024 * 1024;

export interface SvgLayerTreeNode {
  id: string;
  label: string;
  tagName: "g" | "text";
  childCount: number;
}

export interface SanitizedSvgResult {
  sanitizedSvg: string;
  dataUri: string;
  sizeBytes: number;
  layerTree: SvgLayerTreeNode[];
}

const DANGEROUS_TAG_NAMES = [
  "script",
  "foreignObject",
  "iframe",
  "object",
  "embed",
  "applet",
  "audio",
  "video",
  "link",
  "meta",
  "base",
  "animate",
  "set",
  "animateTransform",
  "animateMotion",
  "mpath",
  "handler",
  "listener",
].join("|");

const DANGEROUS_PAIRED_TAG_RE = new RegExp(
  `<(${DANGEROUS_TAG_NAMES})\\b[^>]*>[\\s\\S]*?<\\/\\1\\s*>`,
  "gi"
);
const DANGEROUS_SELF_OR_UNCLOSED_RE = new RegExp(
  `<\\/?(${DANGEROUS_TAG_NAMES})\\b[^>]*\\/?>`,
  "gi"
);

const NAMED_ENTITIES: Record<string, string> = {
  colon: ":",
  tab: "\t",
  newline: "\n",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

function decodeXmlHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);?/gi, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&#([0-9]+);?/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&(colon|tab|newline|amp|lt|gt|quot|apos);/gi, (m, name: string) => {
      return NAMED_ENTITIES[name.toLowerCase()] ?? m;
    });
}

function normalizeUrlForCheck(rawValue: string): string {
  const decoded = decodeXmlHtmlEntities(rawValue);
  // eslint-disable-next-line no-control-regex
  return decoded.replace(/[\u0000-\u0020\u007f]+/g, "").toLowerCase();
}

function isDangerousUri(rawValue: string): boolean {
  const normalized = normalizeUrlForCheck(rawValue);
  if (!normalized) return false;
  if (
    normalized.startsWith("javascript:") ||
    normalized.startsWith("vbscript:") ||
    normalized.startsWith("data:text/html") ||
    normalized.startsWith("data:image/svg+xml") ||
    normalized.startsWith("data:application/")
  ) {
    return true;
  }
  return false;
}

function sanitizeHrefAttributesInTag(tagName: string, attrsText: string): string {
  const lowerTag = tagName.toLowerCase();
  return attrsText.replace(
    /\s+(?:xlink:)?href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    (fullMatch, dq: string | undefined, sq: string | undefined, uq: string | undefined) => {
      const val = (dq ?? sq ?? uq ?? "").trim();
      if (isDangerousUri(val)) return "";
      if (lowerTag === "use") {
        return /^#[A-Za-z_][\w.-]*$/.test(val) ? fullMatch : "";
      }
      if (lowerTag === "image" || lowerTag === "feimage") {
        const isSafeRasterData = /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(val);
        const isLocalRef = /^#[A-Za-z_][\w.-]*$/.test(val);
        return isSafeRasterData || isLocalRef ? fullMatch : "";
      }
      const norm = normalizeUrlForCheck(val);
      if (norm.startsWith("http:") || norm.startsWith("https:") || norm.startsWith("//")) {
        return "";
      }
      return fullMatch;
    }
  );
}

function sanitizeCssText(css: string): string {
  const decodedCss = css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\\([0-9a-f]{1,6})\s?/gi, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    });

  return decodedCss
    .replace(/@import\b[^;]*(?:;|$)/gi, "")
    .replace(/expression\s*\([^)]*\)/gi, "")
    .replace(/(?:behavior|-moz-binding)\s*:[^;]*(?:;|$)/gi, "")
    .replace(/url\s*\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi, (_m, dq, sq, uq) => {
      const target = String(dq ?? sq ?? uq ?? "").trim();
      if (/^#[A-Za-z_][\w.-]*$/.test(target)) {
        return `url(${target})`;
      }
      return "none";
    });
}

function stripDangerousTagMarkup(markup: string): string {
  let prev = "";
  let current = markup;
  let guard = 0;
  while (current !== prev && guard < 12) {
    prev = current;
    current = current
      .replace(DANGEROUS_PAIRED_TAG_RE, "")
      .replace(DANGEROUS_SELF_OR_UNCLOSED_RE, "");
    guard += 1;
  }
  return current;
}

function sanitizeOpenTags(markup: string): string {
  return markup.replace(
    /<([A-Za-z][\w:-]*)(\s+[^<>]*)?(\/?)>/g,
    (_full, tagName: string, attrs = "", selfClose: string) => {
      if (!attrs) return `<${tagName}${selfClose}>`;
      let cleanAttrs = attrs
        .replace(/\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
        .replace(
          /\s+(?:srcdoc|formaction|xlink:actuate|xlink:show)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,
          ""
        );
      cleanAttrs = sanitizeHrefAttributesInTag(tagName, cleanAttrs);
      cleanAttrs = cleanAttrs.replace(
        /\s+style\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
        (_sMatch: string, dq: string | undefined, sq: string | undefined) => {
          const cleanedCss = sanitizeCssText(dq ?? sq ?? "").trim();
          return cleanedCss ? ` style="${cleanedCss.replace(/"/g, "'")}"` : "";
        }
      );
      return `<${tagName}${cleanAttrs}${selfClose}>`;
    }
  );
}

export function extractSvgLayerTree(sanitizedSvg: string): SvgLayerTreeNode[] {
  const nodes: SvgLayerTreeNode[] = [];
  const groupOrTextRe = /<(g|text)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/gi;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = groupOrTextRe.exec(sanitizedSvg)) !== null) {
    const tagName = match[1].toLowerCase() as "g" | "text";
    const attrs = match[2] ?? "";
    const inner = match[3] ?? "";
    const idMatch = /\bid\s*=\s*(?:"([^"]+)"|'([^']+)')/i.exec(attrs);
    const labelMatch =
      /\b(?:inkscape:label|data-name|aria-label)\s*=\s*(?:"([^"]+)"|'([^']+)')/i.exec(attrs);

    const id = (idMatch?.[1] ?? idMatch?.[2] ?? `${tagName}-${idx + 1}`).trim();
    const rawText = tagName === "text" ? inner.replace(/<[^>]+>/g, "").trim() : "";
    const label = (
      labelMatch?.[1] ??
      labelMatch?.[2] ??
      (rawText ? rawText.slice(0, 48) : id)
    ).trim();

    const childTags = inner.match(/<[A-Za-z][\w:-]*\b/g)?.length ?? 0;
    nodes.push({ id, label, tagName, childCount: childTags });
    idx += 1;
    if (nodes.length >= 64) break;
  }

  return nodes;
}

const utf8Encoder = new TextEncoder();

function encodeUtf8ToBase64(text: string): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(text, "utf8").toString("base64");
  }
  const bytes = utf8Encoder.encode(text);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function sanitizeSvgMarkup(rawSvg: string): SanitizedSvgResult {
  if (typeof rawSvg !== "string" || !rawSvg.trim()) {
    throw new Error("Empty SVG content");
  }
  const inputBytes = utf8Encoder.encode(rawSvg).byteLength;
  if (inputBytes > MAX_SVG_READ_BYTES) {
    throw new Error("SVG exceeds 5 MB safety limit");
  }

  let working = rawSvg
    .replace(/<\?xml[\s\S]*?\?>/gi, "")
    .replace(/<!DOCTYPE[\s\S]*?>/gi, "")
    .replace(/<!ENTITY[\s\S]*?>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");

  const svgMatch = /<svg\b[^>]*>[\s\S]*<\/svg>/i.exec(working);
  if (!svgMatch) {
    throw new Error("Invalid SVG: missing <svg> root element");
  }
  working = svgMatch[0];
  working = stripDangerousTagMarkup(working);
  working = working.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (_m, css: string) => {
    const cleaned = sanitizeCssText(css).trim();
    return cleaned ? `<style>${cleaned}</style>` : "";
  });
  working = sanitizeOpenTags(working);
  working = stripDangerousTagMarkup(working);

  const sanitizedSvg = working.trim();
  const sizeBytes = utf8Encoder.encode(sanitizedSvg).byteLength;
  const dataUri = `data:image/svg+xml;base64,${encodeUtf8ToBase64(sanitizedSvg)}`;
  const layerTree = extractSvgLayerTree(sanitizedSvg);

  return { sanitizedSvg, dataUri, sizeBytes, layerTree };
}
