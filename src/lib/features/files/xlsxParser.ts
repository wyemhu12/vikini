// src/lib/features/files/xlsxParser.ts
/**
 * Bounded Pure-JS OOXML (.xlsx) Extractor
 *
 * Replaces unmaintained `exceljs@4.4.0` (CVE-2026-78207, CVE-2026-128336..128343)
 * using `jszip` + `validateZipArchiveSafety` with hard memory, time, sheet, row,
 * column, and per-entry decompression caps, linear-time quote-aware XML scanning,
 * and `Map`-only lookups immune to Object.prototype pollution.
 */

import JSZip from "jszip";
import { normalizeZipEntryPath, validateZipArchiveSafety } from "@/lib/core/zipSafety";
import { logger } from "@/lib/utils/logger";

const xlsxLogger = logger.withContext("xlsxParser");

export const XLSX_MAX_SHEETS = 20;
export const XLSX_MAX_ROWS_PER_SHEET = 2000;
export const XLSX_MAX_COLS = 100;
export const XLSX_MAX_SHARED_STRINGS = 50_000;
export const XLSX_MAX_ENTRY_UNCOMPRESSED_BYTES = 16 * 1024 * 1024; // 16 MiB per XML entry
export const XLSX_PARSER_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_CHARS = 120_000;

// 4 mutually exclusive first-character branches -> strict O(N) linear time (0 ReDoS)
// and stops accurately before self-closing `/>` without swallowing `/`.
const XML_ATTRS = "(?:\"[^\"]*\"|'[^']*'|[^>\"'/]|\\/(?!>))*";
const OPT_NS = "(?:[A-Za-z0-9_]+:)?";

const XML_ATTR_PAIR_RE = /([A-Za-z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const XML_ENTITY_RE = /&(?:#x([0-9a-fA-F]{1,6})|#(\d{1,7})|([a-zA-Z]{2,8}));/g;
const XML_NAMED_ENTITIES = new Map<string, string>([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
]);

const RPH_TAG_RE = new RegExp(
  `<${OPT_NS}rPh\\b${XML_ATTRS}(?:\\/>|>[\\s\\S]*?<\\/${OPT_NS}rPh\\s*>)`,
  "g"
);
const T_TAG_RE = new RegExp(
  `<${OPT_NS}t\\b${XML_ATTRS}(?:\\/>|>([\\s\\S]*?)<\\/${OPT_NS}t\\s*>)`,
  "g"
);
const SI_TAG_RE = new RegExp(
  `<${OPT_NS}si\\b${XML_ATTRS}(?:\\/>|>([\\s\\S]*?)<\\/${OPT_NS}si\\s*>)`,
  "g"
);
const SHEET_TAG_RE = new RegExp(`<${OPT_NS}sheet\\b(${XML_ATTRS})(?:\\/>|>)`, "g");
const REL_TAG_RE = new RegExp(`<${OPT_NS}Relationship\\b(${XML_ATTRS})(?:\\/>|>)`, "g");
const ROW_TAG_RE = new RegExp(
  `<${OPT_NS}row\\b${XML_ATTRS}(?:\\/>|>([\\s\\S]*?)<\\/${OPT_NS}row\\s*>)`,
  "g"
);
const CELL_TAG_RE = new RegExp(
  `<${OPT_NS}c\\b(${XML_ATTRS})(?:\\/>|>([\\s\\S]*?)<\\/${OPT_NS}c\\s*>)`,
  "g"
);
const VALUE_TAG_RE = new RegExp(
  `<${OPT_NS}v\\b${XML_ATTRS}(?:\\/>|>([\\s\\S]*?)<\\/${OPT_NS}v\\s*>)`
);
const INLINE_STR_TAG_RE = new RegExp(
  `<${OPT_NS}is\\b${XML_ATTRS}(?:\\/>|>([\\s\\S]*?)<\\/${OPT_NS}is\\s*>)`
);

const utf8Decoder = new TextDecoder("utf-8");

export interface ParseXlsxOptions {
  maxChars?: number;
  maxEntryBytes?: number;
  timeoutMs?: number;
}

function stripNul(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\u0000/g, "").trim();
}

function escapeMarkdownCell(text: string): string {
  return stripNul(text).replace(/\r?\n/g, " ").replace(/\|/g, "\\|");
}

export function decodeXmlEntities(raw: string): string {
  if (!raw.includes("&")) return raw;
  return raw.replace(XML_ENTITY_RE, (full, hex, dec, named) => {
    if (typeof hex === "string") {
      const cp = Number.parseInt(hex, 16);
      if (cp > 0 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff)) {
        return String.fromCodePoint(cp);
      }
      return "";
    }
    if (typeof dec === "string") {
      const cp = Number.parseInt(dec, 10);
      if (cp > 0 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff)) {
        return String.fromCodePoint(cp);
      }
      return "";
    }
    if (typeof named === "string") {
      return XML_NAMED_ENTITIES.get(named) ?? full;
    }
    return full;
  });
}

function getXmlAttr(attrs: string, name: string): string | undefined {
  XML_ATTR_PAIR_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = XML_ATTR_PAIR_RE.exec(attrs)) !== null) {
    if (match[1] === name) {
      const val = match[2] ?? match[3] ?? "";
      return decodeXmlEntities(val);
    }
  }
  return undefined;
}

function extractTextRuns(xml: string): string {
  const withoutPhonetic = xml.replace(RPH_TAG_RE, "");
  T_TAG_RE.lastIndex = 0;
  let out = "";
  let match: RegExpExecArray | null;
  while ((match = T_TAG_RE.exec(withoutPhonetic)) !== null) {
    if (typeof match[1] === "string") {
      out += decodeXmlEntities(match[1]);
    }
  }
  return out;
}

/**
 * Resolves all 3 valid OOXML worksheet Target forms (`worksheets/sheet1.xml`,
 * `xl/worksheets/sheet1.xml`, `/xl/worksheets/sheet1.xml`) to `"xl/worksheets/..."`
 * while rejecting path traversal (`..`) and paths outside `xl/worksheets/*.xml`.
 */
export function resolveWorksheetRelTarget(rawTarget: string): string | null {
  const trimmed = rawTarget.trim();
  if (!trimmed || /(?:^|[\\/])\.\.(?:[\\/]|$)/.test(trimmed)) {
    return null;
  }
  const slashed = trimmed.replace(/\\/g, "/");
  if (slashed.includes(":")) {
    return null;
  }
  const normalized =
    slashed.startsWith("/") || slashed.startsWith("xl/")
      ? normalizeZipEntryPath(slashed)
      : normalizeZipEntryPath(`xl/${slashed}`);
  if (!normalized.startsWith("xl/worksheets/") || !normalized.toLowerCase().endsWith(".xml")) {
    return null;
  }
  return normalized;
}

function parseColumnIndexFromCellRef(ref: string): number | null {
  const match = /^([A-Za-z]{1,3})\d+$/.exec(ref.trim());
  if (!match) return null;
  const letters = match[1].toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return col > 0 ? col : null;
}

async function withXlsxTimeout<T>(task: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      task,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error("XLSX parse timed out")), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

interface JSZipInternalStreamHelper {
  on(event: "data", handler: (chunk: Uint8Array) => void): this;
  on(event: "error", handler: (err: unknown) => void): this;
  on(event: "end", handler: () => void): this;
  pause(): this;
  resume(): this;
}

interface JSZipObjectWithInternals {
  _data?: { uncompressedSize?: number };
  internalStream(type: "uint8array"): JSZipInternalStreamHelper;
}

async function readBoundedZipEntryXml(
  zip: JSZip,
  entryPath: string,
  maxEntryBytes: number
): Promise<string | null> {
  const entry = zip.file(entryPath);
  if (!entry || entry.dir) return null;

  const entryInternals = entry as unknown as JSZipObjectWithInternals;
  const entryData = entryInternals._data;
  if (
    entryData &&
    typeof entryData.uncompressedSize === "number" &&
    entryData.uncompressedSize > maxEntryBytes
  ) {
    throw new Error(`XLSX entry "${entryPath}" exceeds uncompressed byte limit`);
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  const merged = await new Promise<Uint8Array>((resolve, reject) => {
    let settled = false;
    const helper = entryInternals.internalStream("uint8array");
    helper
      .on("data", (chunk: Uint8Array) => {
        if (settled) return;
        totalBytes += chunk.byteLength;
        if (totalBytes > maxEntryBytes) {
          settled = true;
          helper.pause();
          reject(new Error(`XLSX entry "${entryPath}" stream exceeded byte limit`));
          return;
        }
        chunks.push(chunk);
      })
      .on("error", (err: unknown) => {
        if (settled) return;
        settled = true;
        reject(err instanceof Error ? err : new Error(String(err)));
      })
      .on("end", () => {
        if (settled) return;
        settled = true;
        const out = new Uint8Array(totalBytes);
        let offset = 0;
        for (const chunk of chunks) {
          out.set(chunk, offset);
          offset += chunk.byteLength;
        }
        resolve(out);
      })
      .resume();
  });

  return utf8Decoder.decode(merged);
}

function parseWorkbookRelationships(relsXml: string): Map<string, string> {
  const rels = new Map<string, string>();
  REL_TAG_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = REL_TAG_RE.exec(relsXml)) !== null) {
    const attrs = match[1] ?? "";
    const targetMode = getXmlAttr(attrs, "TargetMode");
    if (targetMode && targetMode.toLowerCase() === "external") continue;
    const id = getXmlAttr(attrs, "Id");
    const target = getXmlAttr(attrs, "Target");
    if (!id || !target) continue;
    const resolved = resolveWorksheetRelTarget(target);
    if (resolved) {
      rels.set(id, resolved);
    }
  }
  return rels;
}

function parseWorkbookSheets(
  workbookXml: string,
  rels: Map<string, string>
): Array<{ name: string; path: string }> {
  const sheets: Array<{ name: string; path: string }> = [];
  SHEET_TAG_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = SHEET_TAG_RE.exec(workbookXml)) !== null) {
    if (sheets.length >= XLSX_MAX_SHEETS) break;
    const attrs = match[1] ?? "";
    const name = getXmlAttr(attrs, "name") ?? `Sheet${sheets.length + 1}`;
    const relId = getXmlAttr(attrs, "r:id") ?? getXmlAttr(attrs, "id");
    if (!relId) continue;
    const path = rels.get(relId);
    if (!path) continue;
    sheets.push({ name, path });
  }
  return sheets;
}

function parseSharedStrings(sharedStringsXml: string): string[] {
  const strings: string[] = [];
  SI_TAG_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = SI_TAG_RE.exec(sharedStringsXml)) !== null) {
    if (strings.length >= XLSX_MAX_SHARED_STRINGS) break;
    const body = match[1];
    if (body === undefined) {
      strings.push("");
    } else {
      strings.push(extractTextRuns(body));
    }
  }
  return strings;
}

function extractCellValue(
  cellAttrs: string,
  cellBody: string,
  sharedStrings: readonly string[]
): string {
  const cellType = getXmlAttr(cellAttrs, "t") ?? "";

  if (cellType === "inlineStr") {
    const inlineMatch = INLINE_STR_TAG_RE.exec(cellBody);
    return inlineMatch && typeof inlineMatch[1] === "string" ? extractTextRuns(inlineMatch[1]) : "";
  }

  const valueMatch = VALUE_TAG_RE.exec(cellBody);
  const rawVal = valueMatch && typeof valueMatch[1] === "string" ? valueMatch[1] : undefined;
  if (rawVal === undefined) {
    return "";
  }

  if (cellType === "s") {
    const idx = Number.parseInt(rawVal.trim(), 10);
    if (!Number.isFinite(idx) || idx < 0 || idx >= sharedStrings.length) {
      return "";
    }
    return sharedStrings[idx] ?? "";
  }

  if (cellType === "b") {
    const lowered = rawVal.trim().toLowerCase();
    if (lowered === "1" || lowered === "true") return "true";
    if (lowered === "0" || lowered === "false") return "false";
    return "";
  }

  return decodeXmlEntities(rawVal);
}

function parseWorksheetRows(
  sheetXml: string,
  sharedStrings: readonly string[],
  sheetBudget: number
): string[][] {
  const rows: string[][] = [];
  let sheetCharEstimate = 0;

  ROW_TAG_RE.lastIndex = 0;
  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = ROW_TAG_RE.exec(sheetXml)) !== null) {
    if (rows.length >= XLSX_MAX_ROWS_PER_SHEET || sheetCharEstimate >= sheetBudget) {
      break;
    }
    const rowBody = rowMatch[1];
    if (rowBody === undefined) continue; // Self-closing empty <row .../>

    const rowMap = new Map<number, string>();
    let maxCol = 0;
    let sequentialCol = 1;

    CELL_TAG_RE.lastIndex = 0;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = CELL_TAG_RE.exec(rowBody)) !== null) {
      const cellAttrs = cellMatch[1] ?? "";
      const cellBody = cellMatch[2];
      const refAttr = getXmlAttr(cellAttrs, "r");
      const col = refAttr ? parseColumnIndexFromCellRef(refAttr) : sequentialCol;
      sequentialCol = (col ?? sequentialCol) + 1;

      if (cellBody === undefined) continue; // Self-closing empty <c r="B1" s="2"/>
      if (col === null || col > XLSX_MAX_COLS || sheetCharEstimate >= sheetBudget) continue;

      const rawValue = extractCellValue(cellAttrs, cellBody, sharedStrings);
      const cleaned = escapeMarkdownCell(rawValue);
      if (cleaned.length > 0) {
        rowMap.set(col, cleaned);
        if (col > maxCol) maxCol = col;
        sheetCharEstimate += cleaned.length + 3;
      }
    }

    if (maxCol > 0) {
      const values: string[] = [];
      for (let col = 1; col <= maxCol; col++) {
        values.push(rowMap.get(col) ?? "");
      }
      rows.push(values);
    }
  }

  return rows;
}

/**
 * Extracts clean Markdown tables per sheet from an `.xlsx` buffer with strict memory,
 * entry-size, sheet/row/col, and time ceilings.
 */
export async function parseXlsxToMarkdown(
  bytes: Uint8Array,
  options?: ParseXlsxOptions
): Promise<string | null> {
  const maxChars = options?.maxChars ?? DEFAULT_MAX_CHARS;
  const maxEntryBytes = options?.maxEntryBytes ?? XLSX_MAX_ENTRY_UNCOMPRESSED_BYTES;
  const timeoutMs = options?.timeoutMs ?? XLSX_PARSER_TIMEOUT_MS;

  try {
    const safety = validateZipArchiveSafety(bytes);
    if (!safety.safe) {
      xlsxLogger.warn(`Rejected unsafe XLSX archive: ${safety.reason}`);
      return null;
    }

    return await withXlsxTimeout(
      (async () => {
        const zip = await JSZip.loadAsync(bytes);

        const workbookXml = await readBoundedZipEntryXml(zip, "xl/workbook.xml", maxEntryBytes);
        const relsXml = await readBoundedZipEntryXml(
          zip,
          "xl/_rels/workbook.xml.rels",
          maxEntryBytes
        );
        if (!workbookXml || !relsXml) return null;

        const rels = parseWorkbookRelationships(relsXml);
        const sheets = parseWorkbookSheets(workbookXml, rels);
        if (sheets.length === 0) return null;

        const sharedStringsXml = await readBoundedZipEntryXml(
          zip,
          "xl/sharedStrings.xml",
          maxEntryBytes
        );
        const sharedStrings = sharedStringsXml ? parseSharedStrings(sharedStringsXml) : [];

        const sheetTables: string[] = [];
        let accumulatedChars = 0;

        for (const sheet of sheets) {
          if (accumulatedChars >= maxChars) break;
          const sheetXml = await readBoundedZipEntryXml(zip, sheet.path, maxEntryBytes);
          if (!sheetXml) continue;

          const sheetBudget = maxChars - accumulatedChars;
          const rows = parseWorksheetRows(sheetXml, sharedStrings, sheetBudget);
          if (rows.length === 0) continue;

          const colWidth = Math.min(
            XLSX_MAX_COLS,
            rows.reduce((max, r) => Math.max(max, r.length), 0)
          );
          const safeSheetName = stripNul(sheet.name).replace(/\r?\n/g, " ");
          const tableLines: string[] = [`### Sheet: ${safeSheetName}`];
          const headers = Array.from({ length: colWidth }, (_, idx) => rows[0]?.[idx] ?? "");
          tableLines.push(`| ${headers.join(" | ")} |`);
          tableLines.push(`| ${headers.map(() => "---").join(" | ")} |`);

          for (let i = 1; i < rows.length; i++) {
            const rowData = rows[i] ?? [];
            const padded = headers.map((_, idx) => rowData[idx] ?? "");
            tableLines.push(`| ${padded.join(" | ")} |`);
          }

          const tableText = tableLines.join("\n");
          sheetTables.push(tableText);
          accumulatedChars += tableText.length + 2;
        }

        const fullText = sheetTables.join("\n\n");
        if (!fullText) return null;
        return fullText.length > maxChars ? fullText.slice(0, maxChars) : fullText;
      })(),
      timeoutMs
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unknown";
    xlsxLogger.warn(`parseXlsxToMarkdown failed: ${msg}`);
    return null;
  }
}
