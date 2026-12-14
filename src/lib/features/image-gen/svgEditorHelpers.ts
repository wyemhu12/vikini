import { sanitizeSvgMarkup } from "./svgSanitizer";

export interface EditableSvgNode {
  nodeKey: string;
  id: string;
  label: string;
  tagName: "g" | "text";
  childCount: number;
  initialVisible: boolean;
  initialText?: string;
}

export interface SvgEditState {
  hiddenGroupKeys: ReadonlySet<string>;
  textOverrides: Readonly<Record<string, string>>;
}

export interface AppliedSvgEditResult {
  sanitizedSvg: string;
  dataUri: string;
  sizeBytes: number;
  parseError?: boolean;
}

function readElementLabel(el: Element, tagName: "g" | "text", fallbackId: string): string {
  const custom =
    el.getAttribute("inkscape:label") ||
    el.getAttribute("data-name") ||
    el.getAttribute("aria-label") ||
    "";
  if (custom.trim()) return custom.trim();
  if (tagName === "text") {
    const textVal = readTextNodeContent(el).trim();
    if (textVal) return textVal.slice(0, 48);
  }
  return fallbackId;
}

function readTextNodeContent(textEl: Element): string {
  const tspans = Array.from(textEl.querySelectorAll(":scope > tspan"));
  if (tspans.length > 0) {
    return tspans.map((t) => t.textContent ?? "").join("\n");
  }
  return textEl.textContent ?? "";
}

function applyTextOverrideToElement(textEl: Element, override: string): void {
  const tspans = Array.from(textEl.querySelectorAll(":scope > tspan"));
  if (tspans.length === 0) {
    textEl.textContent = override;
    return;
  }
  const lines = override.split("\n");
  if (tspans.length === 1) {
    tspans[0].textContent = lines.join(" ");
    return;
  }
  const lastIdx = tspans.length - 1;
  for (let i = 0; i < tspans.length; i++) {
    if (i < lastIdx) {
      tspans[i].textContent = lines[i] ?? "";
    } else {
      tspans[i].textContent = lines.slice(lastIdx).join(" ");
    }
  }
}

function parseSvgDocument(rawSvg: string): Document | null {
  if (typeof DOMParser === "undefined") return null;
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawSvg, "image/svg+xml");
  if (doc.querySelector("parsererror")) {
    return null;
  }
  const root = doc.documentElement;
  if (!root || root.tagName.toLowerCase() !== "svg") {
    return null;
  }
  return doc;
}

export function extractEditableSvgNodes(sanitizedSvg: string): EditableSvgNode[] {
  const doc = parseSvgDocument(sanitizedSvg);
  if (!doc) return [];

  const elements = Array.from(doc.querySelectorAll("g, text")).slice(0, 64);
  let gIdx = 0;
  let textIdx = 0;

  return elements.map((el) => {
    const tagName = el.tagName.toLowerCase() as "g" | "text";
    const nodeKey = tagName === "g" ? `g-${gIdx++}` : `text-${textIdx++}`;
    const id = el.getAttribute("id")?.trim() || nodeKey;
    const displayAttr = (el.getAttribute("display") || "").trim().toLowerCase();
    const initialVisible = displayAttr !== "none";
    const initialText = tagName === "text" ? readTextNodeContent(el) : undefined;

    return {
      nodeKey,
      id,
      label: readElementLabel(el, tagName, id),
      tagName,
      childCount: el.children.length,
      initialVisible,
      initialText,
    };
  });
}

export function applySvgEdits(rawSvg: string, state: SvgEditState): AppliedSvgEditResult {
  let cleanBase: string;
  try {
    cleanBase = sanitizeSvgMarkup(rawSvg).sanitizedSvg;
  } catch {
    return { sanitizedSvg: rawSvg, dataUri: "", sizeBytes: 0, parseError: true };
  }

  const hasChanges = state.hiddenGroupKeys.size > 0 || Object.keys(state.textOverrides).length > 0;
  if (!hasChanges) {
    const res = sanitizeSvgMarkup(cleanBase);
    return { sanitizedSvg: res.sanitizedSvg, dataUri: res.dataUri, sizeBytes: res.sizeBytes };
  }

  const doc = parseSvgDocument(cleanBase);
  if (!doc || typeof XMLSerializer === "undefined") {
    const fallback = sanitizeSvgMarkup(cleanBase);
    return {
      sanitizedSvg: fallback.sanitizedSvg,
      dataUri: fallback.dataUri,
      sizeBytes: fallback.sizeBytes,
      parseError: !doc,
    };
  }

  const elements = Array.from(doc.querySelectorAll("g, text")).slice(0, 64);
  let gIdx = 0;
  let textIdx = 0;

  for (const el of elements) {
    const tagName = el.tagName.toLowerCase();
    if (tagName === "g") {
      const key = `g-${gIdx++}`;
      if (state.hiddenGroupKeys.has(key)) {
        el.setAttribute("display", "none");
      }
    } else if (tagName === "text") {
      const key = `text-${textIdx++}`;
      if (Object.hasOwn(state.textOverrides, key)) {
        applyTextOverrideToElement(el, state.textOverrides[key]);
      }
    }
  }

  const serialized = new XMLSerializer().serializeToString(doc.documentElement);
  const finalClean = sanitizeSvgMarkup(serialized);
  return {
    sanitizedSvg: finalClean.sanitizedSvg,
    dataUri: finalClean.dataUri,
    sizeBytes: finalClean.sizeBytes,
  };
}

export function triggerSvgBlobDownload(sanitizedSvg: string, filename = "vikini-edited.svg"): void {
  if (typeof Blob === "undefined" || typeof URL === "undefined") return;
  const blob = new Blob([sanitizedSvg], { type: "image/svg+xml;charset=utf-8" });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.rel = "noopener noreferrer";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 1000);
}
